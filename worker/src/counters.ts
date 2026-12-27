import { ErrorCoercer, ErrorPropertiesBuilder } from '@posthog/core/error-tracking';
import { LOCALE_LIST, type Locale } from '../../src/lib/i18n/messages';
import { counterSchema, type BrowserCounter } from '../../src/lib/counter-schema';
import { campaignTags, referralFor } from '../../src/lib/attribution';
import type { ClientIssue, Referral } from '../../src/lib/metrics';
import { POSTER_PATH, SITE_ORIGIN } from '../../src/lib/season';
import { linkChannels } from '../../src/lib/short-links';
import { audience, forwardedSite } from './audience';
import { sendEvents, type CaptureEvent } from './posthog';
import { clickProperties, vitalProperties, webProperties } from './web-properties';

type Counter = BrowserCounter | {
  event: 'poster_visit'; ref: Referral; locale: Locale; identity?: never; ipad?: never;
};
type Diagnostics = Pick<Extract<BrowserCounter, { event: 'client_error' }>, 'frames' | 'error_kind' | 'error_origin'>;

export interface CounterEnv {
  POSTHOG_PROJECT_TOKEN?: string;
  POSTHOG_REGION?: string;
}

export interface WorkerContext {
  waitUntil(task: Promise<unknown>): void;
}

function included<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && list.some(item => item === value);
}

const locales = LOCALE_LIST.map(item => item.value);
const issues = {
  'musickit-init': 'MusicKit initialization failed',
  'module-load': 'App module failed to load',
  'poster-render': 'Poster rendering failed',
  'poster-download': 'Poster download failed',
  'poster-share': 'System sharing failed',
  'uncaught': 'Uncaught application error',
  'unhandled-rejection': 'Unhandled promise rejection',
} satisfies Record<ClientIssue, string>;

function requestLocale(request: Request): Locale {
  const language = request.headers.get('Accept-Language')?.split(/[,;]/)[0].trim().toLowerCase() ?? '';
  if (/^zh-(tw|hk|hant)/.test(language)) return 'zh-TW';
  const base = language.split('-')[0];
  return included(locales, base) ? base : 'en';
}

function exceptionProperties(issue: ClientIssue, { frames, error_kind: kind, error_origin: origin }: Diagnostics) {
  const unhandled = issue === 'uncaught' || issue === 'unhandled-rejection';
  const error = new Error(issues[issue]);
  error.name = unhandled && kind && kind !== 'Unknown' ? kind : 'ReplayError';
  error.stack = frames?.length ? issue : undefined;
  const builder = new ErrorPropertiesBuilder([new ErrorCoercer()], () =>
    (frames ?? []).map(([file, lineno, colno]) => ({
      filename: file + '.js', lineno, colno, in_app: true, platform: 'web:javascript' as const,
    })).reverse(),
  );
  return {
    ...builder.buildFromUnknown(error, { mechanism: { synthetic: true, handled: !unhandled } }),
    $exception_fingerprint: unhandled
      ? ['replay', issue, error.name, ...(frames?.[0] ?? (origin ? [origin] : []))].join('-')
      : `replay-${issue}`,
    $issue_name: issues[issue],
    issue,
  };
}

function buildBatch(counter: Counter, request: Request, requestId: string, sent: number) {
  const now = Date.now();
  const time = Math.abs(now - sent) <= 300000 ? sent : now;
  const { identity, ipad, ...payload } = counter;
  const visitor_scope = identity?.scope ?? (payload.event === 'poster_visit' ? 'redirect' : 'legacy');
  const device = audience(request, visitor_scope, ipad);
  const web = counter.event !== 'poster_visit' && identity ? webProperties(counter, device.country) : undefined;
  const modern = counter.event !== 'poster_visit' && !!counter.page_id && !!identity;
  const context = {
    ...device, ...(modern && web),
    link_channel: 'link_code' in payload && payload.link_code ? linkChannels[payload.link_code] : undefined,
    $geoip_disable: true,
    $session_id: identity?.session,
    visitor_scope,
  };
  const events: CaptureEvent[] = [];
  const millis = sent.toString(16).padStart(12, '0');
  const prefix = millis.slice(0, 8) + '-' + millis.slice(8) + '-7' + requestId.slice(15, -2);
  function item(event: string, fields: object, at = time) {
    events.push({
      event, uuid: prefix + events.length.toString(16).padStart(2, '0'),
      distinct_id: identity?.visitor ?? crypto.randomUUID(), timestamp: new Date(at).toISOString(),
      options: { process_person_profile: false },
      properties: { ...fields, ...context },
    });
  }
  if (payload.event === 'interaction_batch') {
    const { event: _, items, sent_ms, first_touch, last_touch, ...common } = payload;
    for (const action of items) {
      const { event, ...fields } = action;
      const at = time - Math.min(10000, sent_ms - fields.elapsed_ms);
      item(event, { ...common, ...fields }, at);
      const click = modern && clickProperties(action);
      if (click) item('$autocapture', { ...common, screen: action.screen, view_no: action.view_no, ...click }, at);
    }
    return events;
  }
  if (payload.event === 'poster_visit') {
    const { event, ...fields } = payload;
    item(event, fields);
    return events;
  }
  const { first_touch, last_touch, ...data } = payload;
  if (data.event === 'client_error') {
    const { issue, frames, event, ...fields } = data;
    item('$exception', { ...fields, ...exceptionProperties(issue, data) });
  } else if (data.event === 'poster_export_error') {
    const { event, stage, source, frames, ...fields } = data;
    item(event, { ...fields, source, stage });
    item('$exception', { ...fields, ...exceptionProperties(`poster-${stage}`, data) });
  } else if (data.event === 'web_vitals') {
    const { event, vitals, ...fields } = data;
    item('$web_vitals', { ...fields, ...vitalProperties(vitals) });
  } else if (data.event === 'page_leave') {
    const { event, ...fields } = data;
    item('$pageleave', {
      ...fields, $prev_pageview_id: data.page_id, $prev_pageview_duration: data.duration_ms / 1000,
      $prev_pageview_pathname: '/',
    });
  } else {
    const { event, ...fields } = data;
    item(event, fields);
    if (event === 'page_view' && identity) item('$pageview', { ...fields, ...web });
  }
  return events;
}

export async function handleCounter(request: Request, env: CounterEnv, ctx?: WorkerContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname, search } = url;
  const origin = forwardedSite(request) ? SITE_ORIGIN : url.origin;
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const empty = (status: number) => new Response(null, { status, headers });
  const region = env.POSTHOG_REGION;
  const token = env.POSTHOG_PROJECT_TOKEN?.trim();
  const enabled = origin === SITE_ORIGIN && (region === 'us' || region === 'eu') && token?.startsWith('phc_')
    && request.headers.get('DNT') !== '1' && request.headers.get('Sec-GPC') !== '1';

  function record(counter: Counter, requestId: string = crypto.randomUUID(), time = Date.now()) {
    if (!enabled || !token || !ctx) return;
    const batch = buildBatch(counter, request, requestId, time);
    ctx.waitUntil(sendEvents(region, token, requestId, batch).catch(() => console.warn('PostHog unavailable')));
  }

  if (pathname === POSTER_PATH || pathname === POSTER_PATH + '/') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return empty(405);
    if (request.method === 'GET' && !/prefetch/i.test(request.headers.get('Sec-Purpose') ?? request.headers.get('Purpose') ?? '')) {
      record({ event: 'poster_visit', ref: referralFor(request.headers.get('Referer') ?? ''), locale: requestLocale(request) });
    }
    const tags = new URLSearchParams();
    for (const [key, value] of Object.entries(campaignTags(search))) {
      if (value && key !== 'utm_source') tags.set(key, value);
    }
    const query = tags.size ? '?' + tags.toString() : '';
    headers.set('Location', enabled ? '/' + query + '#26' : '/');
    return empty(302);
  }

  if (request.method !== 'POST') return empty(405);
  if (request.headers.get('Origin') !== origin) return empty(403);
  if (!enabled) return empty(204);
  if (search || request.headers.get('Content-Type') !== 'application/json') return empty(400);
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isInteger(length) || length < 1 || length > 8192) return empty(413);
  const body = await request.json().catch(() => null);
  if (length > (body?.page_id ? 2048 : 1024) && body?.event !== 'interaction_batch') return empty(413);
  const counter = counterSchema.safeParse(body);
  if (!counter.success) return empty(400);
  const id = request.headers.get('X-Replay-Delivery');
  const time = request.headers.get('X-Replay-Time');
  if (id !== null || time !== null) {
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return empty(400);
    if (!time || !/^[1-9][0-9]{12}$/.test(time)) return empty(400);
    record(counter.data, id, Number(time));
  } else record(counter.data);
  return empty(204);
}

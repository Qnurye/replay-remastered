import { ErrorCoercer, ErrorPropertiesBuilder } from '@posthog/core/error-tracking';
import { LOCALE_LIST, type Locale } from '../../src/lib/i18n/messages';
import { counterSchema, type BrowserCounter } from '../../src/lib/counter-schema';
import { referralFor, type ClientIssue, type Referral } from '../../src/lib/metrics';
import { POSTER_PATH, SITE_ORIGIN } from '../../src/lib/season';
import { audience } from './audience';

type Counter = BrowserCounter | {
  event: 'poster_visit'; ref: Referral; locale: Locale; identity?: never; ipad?: never;
};
type Frames = Extract<BrowserCounter, { event: 'client_error' }>['frames'];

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
} satisfies Record<ClientIssue, string>;

function requestLocale(request: Request): Locale {
  const language = request.headers.get('Accept-Language')?.split(/[,;]/)[0].trim().toLowerCase() ?? '';
  if (/^zh-(tw|hk|hant)/.test(language)) return 'zh-TW';
  const base = language.split('-')[0];
  return included(locales, base) ? base : 'en';
}

function exceptionProperties(issue: ClientIssue, frames?: Frames) {
  const error = new Error(issues[issue]);
  error.name = 'ReplayError';
  error.stack = frames?.length ? issue : undefined;
  const builder = new ErrorPropertiesBuilder([new ErrorCoercer()], () =>
    (frames ?? []).map(([file, lineno, colno]) => ({
      filename: file + '.js', lineno, colno, in_app: true, platform: 'web:javascript' as const,
    })).reverse(),
  );
  return {
    ...builder.buildFromUnknown(error, { mechanism: { synthetic: true, handled: true } }),
    $exception_fingerprint: `replay-${issue}`,
    $issue_name: issues[issue],
    issue,
  };
}

function buildBatch(counter: Counter, request: Request, timestamp: string) {
  const { identity, ipad, ...payload } = counter;
  const visitor_scope = identity?.scope ?? (payload.event === 'poster_visit' ? 'redirect' : 'legacy');
  const context = {
    ...audience(request, visitor_scope, ipad),
    $geoip_disable: true,
    $session_id: identity?.session,
    visitor_scope,
  };
  function item(event: string, fields: object, at = timestamp) {
    return {
      event, uuid: crypto.randomUUID(), distinct_id: identity?.visitor ?? crypto.randomUUID(), timestamp: at,
      options: { process_person_profile: false },
      properties: { ...fields, ...context },
    };
  }
  if (payload.event === 'interaction_batch') {
    const { event: _, items, sent_ms, ...common } = payload;
    const received = Date.parse(timestamp);
    return items.map(({ event, ...fields }) => {
      const age = Math.min(10000, sent_ms - fields.elapsed_ms);
      return item(event, { ...common, ...fields }, new Date(received - age).toISOString());
    });
  }
  if (payload.event === 'client_error') {
    const { event, issue, frames, ...fields } = payload;
    return [item('$exception', { ...fields, ...exceptionProperties(issue, frames) })];
  }
  if (payload.event === 'poster_export_error') {
    const { event, stage, source, frames, ...fields } = payload;
    return [
      item(event, { ...fields, source, stage }),
      item('$exception', { ...fields, ...exceptionProperties(`poster-${stage}`, frames) }),
    ];
  }
  const { event, ...fields } = payload;
  return [item(event, fields)];
}

async function capture(region: 'us' | 'eu', token: string, counter: Counter, request: Request) {
  const now = new Date().toISOString();
  const client = 'replay-worker/1.0.0';
  const batch = buildBatch(counter, request, now);
  const response = await fetch(`https://${region}.i.posthog.com/i/v1/analytics/events`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'User-Agent': client,
      'PostHog-Sdk-Info': client,
      'PostHog-Request-Id': crypto.randomUUID(),
      'PostHog-Attempt': '1',
      'PostHog-Request-Timestamp': now,
    },
    body: JSON.stringify({ created_at: now, batch }),
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) {
    console.warn('PostHog request failed', response.status);
    await response.body?.cancel();
    return;
  }
  const body = await response.json() as { results?: Record<string, { result: string }> };
  for (const { uuid } of batch) {
    const result = body.results?.[uuid]?.result;
    if (result !== 'ok' && result !== 'warning') console.warn('PostHog event unconfirmed');
  }
}

export async function handleCounter(request: Request, env: CounterEnv, ctx?: WorkerContext): Promise<Response> {
  const { pathname, origin, search } = new URL(request.url);
  const headers = new Headers({ 'Cache-Control': 'no-store' });
  const empty = (status: number) => new Response(null, { status, headers });
  const region = env.POSTHOG_REGION;
  const token = env.POSTHOG_PROJECT_TOKEN?.trim();
  const enabled = origin === SITE_ORIGIN && (region === 'us' || region === 'eu') && token?.startsWith('phc_')
    && request.headers.get('DNT') !== '1' && request.headers.get('Sec-GPC') !== '1';

  function record(counter: Counter) {
    if (!enabled || !token || !ctx) return;
    ctx.waitUntil(capture(region, token, counter, request).catch(() => console.warn('PostHog unavailable')));
  }

  if (pathname === POSTER_PATH || pathname === POSTER_PATH + '/') {
    if (request.method !== 'GET' && request.method !== 'HEAD') return empty(405);
    if (request.method === 'GET' && !/prefetch/i.test(request.headers.get('Sec-Purpose') ?? request.headers.get('Purpose') ?? '')) {
      record({ event: 'poster_visit', ref: referralFor(request.headers.get('Referer') ?? ''), locale: requestLocale(request) });
    }
    headers.set('Location', enabled ? '/#26' : '/');
    return empty(302);
  }

  if (request.method !== 'POST') return empty(405);
  if (request.headers.get('Origin') !== origin) return empty(403);
  if (!enabled) return empty(204);
  if (search || request.headers.get('Content-Type') !== 'application/json') return empty(400);
  const length = Number(request.headers.get('Content-Length'));
  if (!Number.isInteger(length) || length < 1 || length > 8192) return empty(413);
  const body = await request.json().catch(() => null);
  if (length > 1024 && body?.event !== 'interaction_batch') return empty(413);
  const counter = counterSchema.safeParse(body);
  if (!counter.success) return empty(400);
  record(counter.data);
  return empty(204);
}

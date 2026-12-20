import { LOCALE_LIST, type Locale } from '../../src/lib/i18n/messages';
import { apiFailures, entryActions, referralFor, referrals, reportActions, type Counter, type Metric, type Visit } from '../../src/lib/metrics';
import { POSTER_PATH, SITE_ORIGIN } from '../../src/lib/season';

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

function requestLocale(request: Request): Locale {
  const language = request.headers.get('Accept-Language')?.split(/[,;]/)[0].trim().toLowerCase() ?? '';
  if (/^zh-(tw|hk|hant)/.test(language)) return 'zh-TW';
  const base = language.split('-')[0];
  return included(locales, base) ? base : 'en';
}

function parseCounter(value: unknown): (Metric & Visit) | undefined {
  if (!value || typeof value !== 'object') return;
  const { event, ref, locale, source, status } = value as Record<string, unknown>;
  if (!included(referrals, ref) || !included(locales, locale)) return;
  const length = Object.keys(value).length;
  if (length === 3 && included(entryActions, event)) return { event, ref, locale };
  if (length !== 4) return;
  if (event === 'api_error' && included(apiFailures, status)) return { event, ref, locale, status };
  if (included(reportActions, event) && (source === 'local' || source === 'apple-music')) {
    return { event, ref, locale, source };
  }
}

async function capture(region: 'us' | 'eu', token: string, { event, ...fields }: Counter, country: string) {
  const now = new Date().toISOString();
  const client = 'replay-worker/1.0.0';
  const uuid = crypto.randomUUID();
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
    body: JSON.stringify({
      created_at: now,
      batch: [{
        event,
        uuid,
        distinct_id: crypto.randomUUID(),
        timestamp: now,
        options: { process_person_profile: false },
        properties: { ...fields, country, $geoip_disable: true },
      }],
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) {
    console.warn('PostHog request failed', response.status);
    await response.body?.cancel();
    return;
  }
  const body = await response.json() as { results?: Record<string, { result: string }> };
  const result = body.results?.[uuid]?.result;
  if (result !== 'ok' && result !== 'warning') console.warn('PostHog event unconfirmed');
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
    const cf = (request as Request & { cf?: { country?: string } }).cf;
    const country = cf?.country && /^[A-Z]{2}$/.test(cf.country) ? cf.country : 'XX';
    ctx.waitUntil(capture(region, token, counter, country).catch(() => console.warn('PostHog unavailable')));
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
  if (!Number.isInteger(length) || length < 1 || length > 256) return empty(413);
  const counter = parseCounter(await request.json().catch(() => null));
  if (!counter) return empty(400);
  record(counter);
  return empty(204);
}

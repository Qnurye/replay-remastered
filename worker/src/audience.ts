import { embeddedBrowser } from '../../src/lib/embedded-browser';
import { SITE_ORIGIN } from '../../src/lib/season';

interface LocationFields {
  country?: string;
  region?: string | null;
  city?: string | null;
  timezone?: string | null;
}

export function forwardedSite(request: Request) {
  return new URL(request.url).origin === 'https://am-rereplayed.qnurye.workers.dev'
    && request.headers.get('X-Replay-Site') === SITE_ORIGIN
    && request.headers.get('Origin') === SITE_ORIGIN;
}

function edgeLocation(request: Request): LocationFields {
  const raw = request.headers.get('X-Replay-Geo');
  if (!raw || raw.length > 2048) return {};
  try {
    const fields: unknown = JSON.parse(decodeURIComponent(raw));
    if (!Array.isArray(fields) || fields.length !== 3 || fields.some(field => field !== null && typeof field !== 'string')) return {};
    const [country, region, city] = fields;
    return { country, region, city };
  } catch {
    return {};
  }
}

function place(value: string | null | undefined) {
  return value && /\p{L}/u.test(value) && /^[\p{L}\p{M}\p{N} .,'’()\-]{1,80}$/u.test(value) ? value.trim() || undefined : undefined;
}

function geography(cf?: LocationFields) {
  return {
    region: place(cf?.region),
    city: place(cf?.city),
    timezone: cf?.timezone && /^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+\-]+){1,2})$/.test(cf.timezone)
      && cf.timezone.length <= 64 ? cf.timezone : undefined,
  };
}

function platform(ua: string, ipad: boolean) {
  if (/iPad/i.test(ua) || (ipad && /Macintosh/i.test(ua))) return ['Tablet', 'iPadOS'];
  if (/iPhone|iPod/i.test(ua)) return ['Mobile', 'iOS'];
  if (/Windows Phone/i.test(ua)) return ['Mobile', 'Windows Phone'];
  if (/Android/i.test(ua)) return [/Mobile/i.test(ua) ? 'Mobile' : 'Tablet', 'Android'];
  if (/Windows NT/i.test(ua)) return ['Desktop', 'Windows'];
  if (/Macintosh/i.test(ua)) return ['Desktop', 'Mac OS X'];
  if (/CrOS/i.test(ua)) return ['Desktop', 'Chrome OS'];
  if (/X11|Linux/i.test(ua)) return ['Desktop', 'Linux'];
  return ['Unknown', 'Unknown'];
}

const browsers: [RegExp, string][] = [
  [/MQQBrowser\//i, 'QQ Browser'],
  [/UCBrowser\//i, 'UC Browser'],
  [/HuaweiBrowser\//i, 'Huawei Browser'],
  [/Edg(?:e|A|iOS)?\//i, 'Microsoft Edge'],
  [/OPR\/|Opera/i, 'Opera'],
  [/SamsungBrowser\//i, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//i, 'Firefox'],
  [/Chrome\/|CriOS\//i, 'Chrome'],
  [/Version\/.*Safari\//i, 'Safari'],
];

function device(headers: Headers, ipad: boolean) {
  const ua = (headers.get('User-Agent') ?? '').slice(0, 1024);
  if (!ua || /bot|spider|crawler|preview|headless|slurp/i.test(ua)) {
    return { $device_type: 'Unknown', $os: 'Unknown', $browser: 'Unknown' };
  }
  const [$device_type, $os] = platform(ua, ipad);
  const embedded = embeddedBrowser(ua);
  const $browser = embedded?.name ?? browsers.find(([pattern]) => pattern.test(ua))?.[1] ?? 'Unknown';
  return {
    $device_type, $os, $browser,
    in_app_browser: $browser === 'Unknown' ? undefined : Boolean(embedded),
  };
}

export function audience(request: Request & { cf?: LocationFields }, scope: string, ipad = false) {
  const cf = forwardedSite(request) ? edgeLocation(request) : request.cf;
  const country = cf?.country && /^[A-Z]{2}$/.test(cf.country) ? cf.country : 'XX';
  if (scope === 'legacy') return { country };
  return { country, ...geography(cf), ...device(request.headers, ipad) };
}

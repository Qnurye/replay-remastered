interface LocationFields {
  country?: string;
  region?: string | null;
  city?: string | null;
  timezone?: string | null;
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

const embeddedBrowsers: [RegExp, string][] = [
  [/MicroMessenger/i, 'WeChat'],
  [/XiaoHongShu|RedApp/i, 'Xiaohongshu'],
  [/Weibo/i, 'Weibo'],
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV/i, 'Facebook'],
  [/; wv\)|\bWebView\b/i, 'WebView'],
];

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
  const embedded = embeddedBrowsers.find(([pattern]) => pattern.test(ua));
  const match = embedded ?? browsers.find(([pattern]) => pattern.test(ua));
  const webView = !match && /iPhone|iPad|iPod/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua);
  const $browser = match?.[1] ?? (webView ? 'WebView' : 'Unknown');
  return {
    $device_type, $os, $browser,
    in_app_browser: $browser === 'Unknown' ? undefined : Boolean(embedded || webView),
  };
}

export function audience(request: Request & { cf?: LocationFields }, scope: string, ipad = false) {
  const cf = request.cf;
  const country = cf?.country && /^[A-Z]{2}$/.test(cf.country) ? cf.country : 'XX';
  if (scope === 'legacy') return { country };
  return { country, ...geography(cf), ...device(request.headers, ipad) };
}

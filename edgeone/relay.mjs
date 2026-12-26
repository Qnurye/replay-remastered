const production = 'https://replay.qnury.es';
const staging = 'https://replay-eo.qnury.es';
const backend = 'https://am-rereplayed.qnurye.workers.dev';
const preview = backend;
const responseFields = [
  'Content-Type', 'Cache-Control', 'Vary', 'X-Content-Type-Options',
  'Access-Control-Allow-Origin', 'Access-Control-Allow-Methods',
];
const counterFields = [
  'Accept-Language', 'User-Agent', 'Sec-Purpose', 'Purpose', 'Sec-GPC', 'DNT',
  'Content-Type', 'X-Replay-Delivery', 'X-Replay-Time',
];

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function sameSite(headers, origin) {
  if (headers.has('Origin')) return headers.get('Origin') === origin;
  if (headers.has('Referer')) return originOf(headers.get('Referer')) === origin;
  return headers.get('Sec-Fetch-Site') === 'same-origin';
}

function pick(headers, names) {
  const result = new Headers();
  for (const name of names) {
    const value = headers.get(name);
    if (value !== null) result.set(name, value);
  }
  return result;
}

function empty(status) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function repeatable(target, init, limits) {
  const first = await fetch(target, { ...init, ...limits }).catch(() => null);
  if (first && first.status !== 504) return first;
  console.warn('Repeating upstream request', new URL(target).pathname);
  return fetch(target, init);
}

export default async function onRequest({ request }) {
  const { origin, pathname, search } = new URL(request.url);
  if (origin !== production && origin !== staging) return empty(403);
  const { method } = request;
  const poster = pathname === '/26' || pathname === '/26/';
  const counter = pathname === '/c';
  if (!poster && !counter && pathname !== '/token' && pathname !== '/artwork-proxy') return empty(404);
  const allowed = poster ? ['GET', 'HEAD'] : counter ? ['POST'] : ['GET', 'OPTIONS'];
  if (!allowed.includes(method)) return empty(405);
  if (!poster && !sameSite(request.headers, origin)) return empty(403);
  if (counter && request.headers.get('Origin') !== origin) return empty(403);
  if (counter && origin === staging) return empty(204);

  const headers = poster || counter ? pick(request.headers, counterFields) : new Headers();
  headers.set('Origin', origin);
  const uncounted = headers.get('DNT') === '1' || headers.get('Sec-GPC') === '1';
  if (counter || poster) {
    const ref = originOf(request.headers.get('Referer'));
    if (ref && ref.startsWith('https://')) headers.set('Referer', ref + '/');
    headers.set('X-Replay-Site', origin);
    const geo = request.eo?.geo;
    if (geo && origin === production && !uncounted) {
      const { countryCodeAlpha2, regionName, cityName } = geo;
      headers.set('X-Replay-Geo', encodeURIComponent(JSON.stringify([countryCodeAlpha2, regionName, cityName])));
    }
  }
  let body;
  if (counter) {
    if (search || headers.get('Content-Type') !== 'application/json') return empty(400);
    const size = Number(request.headers.get('Content-Length'));
    if (!Number.isInteger(size) || size < 1 || size > 8192) return empty(413);
    body = await request.arrayBuffer();
    if (body.byteLength !== size) return empty(400);
  }
  const upstream = origin === staging ? preview : backend;
  const target = upstream + pathname + (pathname === '/token' ? '' : search);
  const init = { method, headers, body, redirect: 'manual', credentials: 'omit' };
  const safe = uncounted || method === 'HEAD' || (!poster && !counter);
  const limits = pathname === '/artwork-proxy' ? {} : { eo: { timeoutSetting: { readTimeout: 4000 } } };
  try {
    const result = await (safe ? repeatable(target, init, limits) : fetch(target, init));
    const response = pick(result.headers, responseFields);
    if (result.status === 302 && poster) {
      const location = result.headers.get('Location') ?? '';
      const destination = new URL(location, upstream);
      if (!location || destination.origin !== upstream || destination.pathname !== '/') return empty(502);
      response.set('Location', '/' + destination.search + destination.hash);
    } else if (result.status >= 300 && result.status < 400) {
      return empty(502);
    }
    if (pathname !== '/artwork-proxy' || !result.ok) response.set('Cache-Control', 'no-store');
    return new Response(method === 'HEAD' || result.status === 204 ? null : result.body, { status: result.status, headers: response });
  } catch {
    return empty(502);
  }
}

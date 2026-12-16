interface Env {
  ALLOWED_ORIGINS: string;
  MUSICKIT_PRIVATE_KEY: string;
  MUSICKIT_KEY_ID: string;
  APPLE_TEAM_ID: string;
}

const expiresIn = 12 * 60 * 60;

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function encode(value: object) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

async function signToken(env: Env, origin: string) {
  const pem = env.MUSICKIT_PRIVATE_KEY.replaceAll('\\n', '\n')
    .replace(/-----(?:BEGIN|END) PRIVATE KEY-----|\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(pem), char => char.charCodeAt(0)),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const iat = Math.floor(Date.now() / 1000);
  const header = encode({ alg: 'ES256', kid: env.MUSICKIT_KEY_ID, typ: 'JWT' });
  const payload = encode({ iss: env.APPLE_TEAM_ID, iat, exp: iat + expiresIn, origin: [origin] });
  const message = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(message),
  );
  return `${message}.${base64Url(new Uint8Array(signature))}`;
}

async function artworkProxy(source: string | null, headers: Headers) {
  if (!source || !URL.canParse(source)) return new Response('Invalid artwork URL', { status: 400, headers });
  const url = new URL(source);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.mzstatic.com') ||
    url.port || url.username || url.password) {
    return new Response('Forbidden artwork URL', { status: 403, headers });
  }
  const image = await fetch(url.href, { redirect: 'error', credentials: 'omit' });
  const type = image.headers.get('Content-Type') ?? '';
  if (!image.ok || !/^image\/(?:jpeg|jpg|png|webp|avif|gif)(?:;|$)/i.test(type)) {
    return new Response('Artwork unavailable', { status: 502, headers });
  }
  headers.set('Content-Type', type);
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(image.body, { headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    if (pathname !== '/token' && pathname !== '/artwork-proxy') {
      return new Response('Not found', { status: 404, headers });
    }
    const origin = request.headers.get('Origin');
    const allowed = env.ALLOWED_ORIGINS.split(',').map(value => value.trim());
    if (!origin || !allowed.includes(origin)) return new Response('Forbidden', { status: 403, headers });
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers });
    try {
      if (pathname === '/artwork-proxy') return await artworkProxy(searchParams.get('url'), headers);
      if (!env.APPLE_TEAM_ID || !env.MUSICKIT_KEY_ID || !env.MUSICKIT_PRIVATE_KEY) {
        return new Response('MusicKit unavailable', { status: 503, headers });
      }
      const token = await signToken(env, origin);
      return Response.json({ token, expiresIn }, { headers });
    } catch {
      return new Response('Service unavailable', { status: 502, headers });
    }
  },
};

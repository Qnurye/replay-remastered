import { POSTER_PATH } from '../../src/lib/season';
import { handleCounter, type CounterEnv, type WorkerContext } from './counters';

export interface WorkerEnv extends CounterEnv {
  ALLOWED_ORIGINS: string;
  MUSICKIT_PRIVATE_KEY: string;
  MUSICKIT_KEY_ID: string;
  APPLE_TEAM_ID: string;
  MUSICKIT_MEDIA_ID?: string;
}

const TOKEN_EXPIRES_IN_SECONDS = 12 * 60 * 60;
const keyCache = new Map<string, Promise<CryptoKey>>();
const textEncoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function encodeJson(value: object): string {
  return base64Url(textEncoder.encode(JSON.stringify(value)));
}

function importSigningKey(privateKeyPem: string): Promise<CryptoKey> {
  const cached = keyCache.get(privateKeyPem);
  if (cached) return cached;
  const pem = privateKeyPem
    .replaceAll('\\n', '\n')
    .replace(/-----(?:BEGIN|END) PRIVATE KEY-----|\s/g, '');
  const keyBytes = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
  const pending = crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  ).catch((error) => {
    keyCache.delete(privateKeyPem);
    throw error;
  });
  if (keyCache.size >= 8) keyCache.clear();
  keyCache.set(privateKeyPem, pending);
  return pending;
}

function matchesAllowedOrigin(candidate: string, allowedOrigins: string[]): boolean {
  for (const pattern of allowedOrigins) {
    if (pattern === candidate) return true;
    if (pattern.startsWith('https://*-') && candidate.startsWith('https://')) {
      const suffix = pattern.slice('https://*'.length);
      if (candidate.endsWith(suffix)) {
        const prefix = candidate.slice('https://'.length, candidate.length - suffix.length);
        if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(prefix)) return true;
      }
    }
  }
  return false;
}

function resolveAllowedOrigin(request: Request, allowedOrigins: string[]): string | null {
  const originHeader = request.headers.get('Origin')?.trim();
  if (originHeader) {
    return matchesAllowedOrigin(originHeader, allowedOrigins) ? originHeader : null;
  }
  const refererHeader = request.headers.get('Referer')?.trim();
  if (refererHeader && URL.canParse(refererHeader)) {
    const refererOrigin = new URL(refererHeader).origin;
    return matchesAllowedOrigin(refererOrigin, allowedOrigins) ? refererOrigin : null;
  }
  if (request.headers.get('Sec-Fetch-Site')?.trim() === 'same-origin') {
    const requestOrigin = new URL(request.url).origin;
    return matchesAllowedOrigin(requestOrigin, allowedOrigins) ? requestOrigin : null;
  }
  return null;
}

async function signDeveloperToken(
  params: {
    privateKeyPem: string;
    keyId: string;
    teamId: string;
    origin?: string;
    expiresInSeconds?: number;
  },
): Promise<{ token: string; expiresIn: number }> {
  const expiresIn = params.expiresInSeconds ?? TOKEN_EXPIRES_IN_SECONDS;
  const key = await importSigningKey(params.privateKeyPem);
  const iat = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'ES256', kid: params.keyId, typ: 'JWT' });
  const payloadObject: Record<string, unknown> = {
    iss: params.teamId,
    iat,
    exp: iat + expiresIn,
  };
  if (params.origin) {
    payloadObject.origin = [params.origin];
  }
  const payload = encodeJson(payloadObject);
  const message = `${header}.${payload}`;
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    textEncoder.encode(message),
  );
  return {
    token: `${message}.${base64Url(new Uint8Array(signature))}`,
    expiresIn,
  };
}

async function artworkProxy(source: string | null, headers: Headers): Promise<Response> {
  if (!source || !URL.canParse(source)) {
    return new Response('Invalid artwork URL', { status: 400, headers });
  }
  const url = new URL(source);
  if (
    url.protocol !== 'https:' ||
    !url.hostname.endsWith('.mzstatic.com') ||
    url.port ||
    url.username ||
    url.password
  ) {
    return new Response('Forbidden artwork URL', { status: 403, headers });
  }
  const image = await fetch(url.href, { redirect: 'manual', credentials: 'omit' });
  const type = image.headers.get('Content-Type') ?? '';
  if (!image.ok || !/^image\/(?:jpeg|jpg|png|webp|avif|gif)(?:;|$)/i.test(type)) {
    await image.body?.cancel();
    return new Response('Artwork unavailable', { status: 502, headers });
  }
  headers.set('Content-Type', type);
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(image.body, { headers });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: WorkerContext): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/c' || pathname === POSTER_PATH || pathname === POSTER_PATH + '/') {
      return handleCounter(request, env, ctx);
    }
    const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    if (pathname !== '/token' && pathname !== '/artwork-proxy') {
      return new Response('Not found', { status: 404, headers });
    }
    const allowed = env.ALLOWED_ORIGINS.split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    const origin = resolveAllowedOrigin(request, allowed);
    if (!origin) {
      return new Response('Forbidden', { status: 403, headers });
    }
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'GET') {
      return new Response('Method not allowed', { status: 405, headers });
    }
    try {
      if (pathname === '/artwork-proxy') {
        return await artworkProxy(searchParams.get('url'), headers);
      }
      if (!env.APPLE_TEAM_ID || !env.MUSICKIT_KEY_ID || !env.MUSICKIT_PRIVATE_KEY) {
        return new Response('MusicKit unavailable', { status: 503, headers });
      }
      const signed = await signDeveloperToken({
        privateKeyPem: env.MUSICKIT_PRIVATE_KEY,
        keyId: env.MUSICKIT_KEY_ID,
        teamId: env.APPLE_TEAM_ID,
        origin,
      });
      return Response.json(signed, { headers });
    } catch {
      return new Response('Service unavailable', { status: 502, headers });
    }
  },
};

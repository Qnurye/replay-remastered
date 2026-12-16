import http from 'node:http';
import fs from 'node:fs';
import { webcrypto } from 'node:crypto';

const subtle = webcrypto.subtle;
const PORT = Number(process.env.TOKEN_SERVER_PORT || 8787);
const TEAM_ID = process.env.APPLE_TEAM_ID || 'H85ZAMH38N';
const KEY_ID = process.env.MUSICKIT_KEY_ID || 'H4YTKRV6SU';
const EXPIRES_IN = 12 * 60 * 60;
const INCLUDE_JWT_ORIGIN = process.env.LOCAL_INCLUDE_JWT_ORIGIN === 'true';
const ALLOW_PREVIEW_ORIGIN = process.env.LOCAL_ALLOW_PREVIEW_ORIGIN === 'true';
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS ||
  'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173'
)
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

function loadPrivateKeyPem() {
  if (process.env.MUSICKIT_PRIVATE_KEY?.trim()) {
    return process.env.MUSICKIT_PRIVATE_KEY;
  }
  if (process.env.MUSICKIT_PRIVATE_KEY_FILE?.trim()) {
    return fs.readFileSync(process.env.MUSICKIT_PRIVATE_KEY_FILE.trim(), 'utf8');
  }
  return '';
}

function base64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function encodeJson(value) {
  return base64Url(Buffer.from(JSON.stringify(value), 'utf8'));
}

async function signToken(privateKeyPem, origin) {
  const cleaned = privateKeyPem
    .replaceAll('\\n', '\n')
    .replace(/-----(?:BEGIN|END) PRIVATE KEY-----|\s/g, '');
  const keyBytes = Buffer.from(cleaned, 'base64');
  const key = await subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'ES256', kid: KEY_ID, typ: 'JWT' });
  const payload = encodeJson({
    iss: TEAM_ID,
    iat,
    exp: iat + EXPIRES_IN,
    ...(INCLUDE_JWT_ORIGIN && origin ? { origin: [origin] } : {}),
  });
  const message = `${header}.${payload}`;
  const signature = await subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    Buffer.from(message, 'utf8'),
  );
  return `${message}.${base64Url(new Uint8Array(signature))}`;
}

function isPrivateLanHost(hostname) {
  return (
    hostname === '127.0.0.1' ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

function isAllowedOrigin(candidate) {
  if (ALLOWED_ORIGINS.includes(candidate)) {
    return true;
  }
  if (!ALLOW_PREVIEW_ORIGIN || !URL.canParse(candidate)) {
    return false;
  }
  const parsed = new URL(candidate);
  return parsed.protocol === 'https:' || isPrivateLanHost(parsed.hostname);
}

function resolveOrigin(req) {
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && isAllowedOrigin(originHeader)) {
    return originHeader;
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string' && URL.canParse(referer)) {
    const refererOrigin = new URL(referer).origin;
    if (isAllowedOrigin(refererOrigin)) {
      return refererOrigin;
    }
  }
  const host = req.headers.host;
  if (typeof host === 'string' && /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host)) {
    return `http://${host}`;
  }
  return null;
}

const privateKeyPem = loadPrivateKeyPem();
if (!privateKeyPem) {
  console.error('Missing MUSICKIT_PRIVATE_KEY or MUSICKIT_PRIVATE_KEY_FILE.');
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const origin = resolveOrigin(req);

  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');

  if (requestUrl.pathname !== '/token' && requestUrl.pathname !== '/artwork-proxy') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  if (!origin) {
    console.log(`[token-server] ${req.method} ${requestUrl.pathname} origin=${req.headers.origin || 'none'} -> 403`);
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    res.writeHead(405);
    res.end('Method not allowed');
    return;
  }

  if (requestUrl.pathname === '/artwork-proxy') {
    const source = requestUrl.searchParams.get('url');
    if (!source || !URL.canParse(source)) {
      res.writeHead(400);
      res.end('Invalid artwork URL');
      return;
    }
    const target = new URL(source);
    if (target.protocol !== 'https:' || !target.hostname.endsWith('.mzstatic.com')) {
      res.writeHead(403);
      res.end('Forbidden artwork URL');
      return;
    }
    try {
      const upstream = await fetch(target.href, { redirect: 'error', credentials: 'omit' });
      const contentType = upstream.headers.get('content-type') || '';
      if (!upstream.ok || !/^image\/(?:jpeg|jpg|png|webp|avif|gif)(?:;|$)/i.test(contentType)) {
        res.writeHead(502);
        res.end('Artwork unavailable');
        return;
      }
      const buffer = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buffer);
    } catch {
      res.writeHead(502);
      res.end('Artwork unavailable');
    }
    return;
  }

  try {
    const token = await signToken(privateKeyPem, origin);
    console.log(`[token-server] GET /token origin=${origin} jwtOriginClaim=${INCLUDE_JWT_ORIGIN} -> 200`);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ token, expiresIn: EXPIRES_IN }));
  } catch (err) {
    console.error('[token-server] GET /token -> 502', err instanceof Error ? err.message : 'signing failed');
    res.writeHead(502);
    res.end('Token signing failed');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Local MusicKit token server listening on http://127.0.0.1:${PORT}/token`);
  console.log(`Team ID: ${TEAM_ID}, Key ID: ${KEY_ID}, jwtOriginClaim: ${INCLUDE_JWT_ORIGIN}`);
});

import { describe, expect, it } from 'vitest';
import worker, { TOKEN_EXPIRES_IN_SECONDS, type WorkerEnv } from '../../../worker/src/index';

function decodeBase64Url(segment: string): Uint8Array<ArrayBuffer> {
  const padded = segment.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (segment.length % 4)) % 4);
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

async function createEphemeralTestKey() {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let binary = '';
  for (const byte of pkcs8) {
    binary += String.fromCharCode(byte);
  }
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(binary)}\n-----END PRIVATE KEY-----`;
  return { pem, publicKey: pair.publicKey };
}

describe('worker /token and /artwork-proxy', () => {
  it('signs verifiable ES256 developer token with configured public IDs and enforces Origin/Referer', async () => {
    const { pem, publicKey } = await createEphemeralTestKey();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'https://replay.qnury.es,http://127.0.0.1:5173',
      APPLE_TEAM_ID: 'H85ZAMH38N',
      MUSICKIT_KEY_ID: 'H4YTKRV6SU',
      MUSICKIT_MEDIA_ID: 'media.com.qnurye.replayweb',
      MUSICKIT_PRIVATE_KEY: pem,
    };

    const forbidden = await worker.fetch(
      new Request('https://replay.qnury.es/token', {
        headers: { Origin: 'https://evil.example' },
      }),
      env,
    );
    expect(forbidden.status).toBe(403);

    const sameOriginReferer = await worker.fetch(
      new Request('http://127.0.0.1:5173/token', {
        headers: { Referer: 'http://127.0.0.1:5173/' },
      }),
      env,
    );
    expect(sameOriginReferer.status).toBe(200);
    expect(sameOriginReferer.headers.get('Access-Control-Allow-Origin')).toBe('http://127.0.0.1:5173');
    expect(sameOriginReferer.headers.get('Cache-Control')).toBe('no-store');

    const body = (await sameOriginReferer.json()) as { token: string; expiresIn: number };
    expect(body.expiresIn).toBe(TOKEN_EXPIRES_IN_SECONDS);

    const [encodedHeader, encodedPayload, encodedSig] = body.token.split('.');
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedHeader)));
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64Url(encodedPayload)));

    expect(header).toEqual({ alg: 'ES256', kid: 'H4YTKRV6SU', typ: 'JWT' });
    expect(payload.iss).toBe('H85ZAMH38N');
    expect(payload.origin).toEqual(['http://127.0.0.1:5173']);
    expect(payload.exp - payload.iat).toBe(TOKEN_EXPIRES_IN_SECONDS);

    const verified = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      decodeBase64Url(encodedSig),
      new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
    );
    expect(verified).toBe(true);

    const sameOriginFetch = await worker.fetch(
      new Request('https://replay.qnury.es/token', {
        headers: { 'Sec-Fetch-Site': 'same-origin' },
      }),
      env,
    );
    expect(sameOriginFetch.status).toBe(200);
    expect(sameOriginFetch.headers.get('Access-Control-Allow-Origin')).toBe('https://replay.qnury.es');
  });

  it('rejects non-mzstatic URLs on /artwork-proxy', async () => {
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'http://127.0.0.1:5173',
      APPLE_TEAM_ID: 'H85ZAMH38N',
      MUSICKIT_KEY_ID: 'H4YTKRV6SU',
      MUSICKIT_PRIVATE_KEY: '',
    };

    const res = await worker.fetch(
      new Request('http://127.0.0.1:5173/artwork-proxy?url=https://example.com/cover.jpg', {
        headers: { Origin: 'http://127.0.0.1:5173' },
      }),
      env,
    );
    expect(res.status).toBe(403);
  });

  it('allows single-label preview origins matching https://*- patterns and rejects spoofs', async () => {
    const { pem } = await createEphemeralTestKey();
    const env: WorkerEnv = {
      ALLOWED_ORIGINS: 'https://replay.qnury.es,https://*-am-rereplayed.qnurye.workers.dev',
      APPLE_TEAM_ID: 'H85ZAMH38N',
      MUSICKIT_KEY_ID: 'H4YTKRV6SU',
      MUSICKIT_MEDIA_ID: 'media.com.qnurye.replayweb',
      MUSICKIT_PRIVATE_KEY: pem,
    };

    const previewRes = await worker.fetch(
      new Request('https://pr-12-am-rereplayed.qnurye.workers.dev/token', {
        headers: { Origin: 'https://pr-12-am-rereplayed.qnurye.workers.dev' },
      }),
      env,
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get('Access-Control-Allow-Origin')).toBe('https://pr-12-am-rereplayed.qnurye.workers.dev');

    for (const badOrigin of [
      'https://evil.pr-12-am-rereplayed.qnurye.workers.dev',
      'http://pr-12-am-rereplayed.qnurye.workers.dev',
      'https://-am-rereplayed.qnurye.workers.dev',
      'https://evil.example',
    ]) {
      const blocked = await worker.fetch(
        new Request('https://pr-12-am-rereplayed.qnurye.workers.dev/token', {
          headers: { Origin: badOrigin },
        }),
        env,
      );
      expect(blocked.status).toBe(403);
    }
  });
});

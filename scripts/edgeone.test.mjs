import config from '../edgeone/config.mjs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import onRequest from '../edgeone/relay.mjs';
import worker from '../worker/src/index';
import { linkPaths } from '../src/lib/short-links.ts';

const production = 'https://replay.qnury.es';
const staging = 'https://replay-eo.qnury.es';
const backend = 'https://am-rereplayed.qnurye.workers.dev';
const foreign = 'https://foreign.example';
const send = vi.fn();
const geo = { countryCodeAlpha2: 'CN', cityName: '杭州', regionName: 'Zhejiang', ip: 'private' };
const env = { POSTHOG_PROJECT_TOKEN: 'phc_test', POSTHOG_REGION: 'us' };
const dispatch = (path, init = {}, site = production) => {
  const request = new Request(site + path, init);
  Object.assign(request, { eo: { geo } });
  return onRequest({ request });
};
const headers = { Origin: production, Authorization: 'private', Cookie: 'private', 'X-Replay-Geo': 'private', 'X-Replay-Site': foreign };
const json = (data, extra = {}) => {
  const body = JSON.stringify(data);
  return {
    body, method: 'POST',
    headers: {
      ...headers, 'Content-Type': 'application/json',
      'Content-Length': String(new TextEncoder().encode(body).length), ...extra,
    },
  };
};

beforeEach(() => {
  send.mockReset().mockImplementation(async () => new Response('ok'));
  vi.stubGlobal('fetch', send);
});
afterEach(() => vi.unstubAllGlobals());

it('passes only the current site to the fixed token issuer and prevents caching', async () => {
  send.mockResolvedValueOnce(new Response('token', {
    headers: { 'Set-Cookie': 'private', 'Cache-Control': 'public', 'Access-Control-Allow-Origin': production },
  }));
  const response = await dispatch('/token?private=secret', { headers });
  expect(await response.text()).toBe('token');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(production);
  expect(response.headers.has('Set-Cookie')).toBe(false);
  const [url, init] = send.mock.calls[0];
  expect(url).toBe(backend + '/token');
  expect(Object.fromEntries(init.headers)).toEqual({ origin: production });
  expect(init.credentials).toBe('omit');
  expect(init.redirect).toBe('manual');
  await dispatch('/token', { headers: { Referer: staging + '/?private' } }, staging);
  expect(send.mock.calls[1][1].headers.get('Origin')).toBe(staging);
  await dispatch('/token', { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  expect(send.mock.calls[2][1].headers.get('Origin')).toBe(production);
});

it('rejects unsupported hosts, paths, methods and mixed origins before forwarding', async () => {
  expect((await dispatch('/token', { headers }, foreign)).status).toBe(403);
  expect((await dispatch('/token', { headers }, staging)).status).toBe(403);
  expect((await dispatch('/token', { headers: { Origin: foreign, Referer: production } })).status).toBe(403);
  expect((await dispatch('/token', { headers: { Referer: foreign, 'Sec-Fetch-Site': 'same-origin' } })).status).toBe(403);
  expect((await dispatch('/token')).status).toBe(403);
  expect((await dispatch('/token', { method: 'POST', headers })).status).toBe(405);
  expect((await dispatch('/c', json({}, { Origin: foreign }))).status).toBe(403);
  expect((await dispatch('/c', json({}, { 'Content-Length': '9000' }))).status).toBe(413);
  expect((await dispatch('/c?bad', json({}))).status).toBe(400);
  expect((await dispatch('/anything')).status).toBe(404);
  expect(send).not.toHaveBeenCalled();
});

it('preserves the artwork query and only returns successful image cache headers', async () => {
  const url = '/artwork-proxy?url=' + encodeURIComponent('https://is1-ssl.mzstatic.com/image/thumb/example.png');
  send.mockResolvedValueOnce(new Response('image', { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } }));
  const image = await dispatch(url, { headers });
  expect(send.mock.calls[0][0]).toBe(backend + url);
  expect(image.headers.get('Content-Type')).toBe('image/png');
  expect(image.headers.get('Cache-Control')).toBe('public, max-age=86400');
  send.mockResolvedValueOnce(Response.redirect(foreign));
  expect((await dispatch(url, { headers })).status).toBe(502);
});

it('keeps poster referrals same-origin and discards private referrer paths', async () => {
  send.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: '/?utm_medium=card#26' } }));
  const result = await dispatch('/26/?utm_medium=card', { headers: { Referer: foreign + '/private?a=1' } });
  expect(result.status).toBe(302);
  expect(result.headers.get('Location')).toBe('/?utm_medium=card#26');
  expect(send.mock.calls[0][1].headers.get('Referer')).toBe(foreign + '/');
  send.mockResolvedValueOnce(Response.redirect(foreign));
  expect((await dispatch('/26')).status).toBe(502);
});

it('delivers real production counters without attributing the edge node to the listener', async () => {
  const tasks = [];
  const ctx = { waitUntil: promise => tasks.push(promise) };
  send.mockImplementationOnce((url, init) => {
    const request = new Request(url, init);
    request.headers.set('Content-Length', String(init.body.byteLength));
    Object.assign(request, { cf: { country: 'US', city: 'Los Angeles' } });
    return worker.fetch(request, env, ctx);
  });
  send.mockImplementationOnce(async (_, init) => {
    const events = JSON.parse(init.body).batch;
    return Response.json({ results: Object.fromEntries(events.map(e => [e.uuid, { result: 'ok' }])) });
  });
  const result = await dispatch('/c', json({ event: 'report_ready', source: 'apple-music', ref: 'direct', locale: 'zh' }));
  expect(result.status).toBe(204);
  await Promise.all(tasks);
  expect(send.mock.calls[0][0]).toBe(backend + '/c');
  expect(JSON.stringify(Object.fromEntries(send.mock.calls[0][1].headers))).not.toContain('private');
  const event = JSON.parse(send.mock.calls[1][1].body).batch[0];
  expect(event.event).toBe('report_ready');
  expect(event.properties.country).toBe('CN');
});

it('carries privacy and prefetch preferences, ignores spoofed geo and never tracks staging', async () => {
  for (const name of ['DNT', 'Sec-GPC']) {
    send.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await dispatch('/c', json({}, { [name]: '1' }));
    const sent = send.mock.calls.at(-1)[1].headers;
    expect(sent.get(name)).toBe('1');
    expect(sent.has('X-Replay-Geo')).toBe(false);
  }
  const ctx = { waitUntil: vi.fn() };
  send.mockImplementationOnce((url, init) => worker.fetch(new Request(url, init), env, ctx));
  const preview = await dispatch('/26', {}, staging);
  expect(preview.headers.get('Location')).toBe('/');
  expect(ctx.waitUntil).not.toHaveBeenCalled();
  send.mockImplementationOnce((url, init) => worker.fetch(new Request(url, init), env, ctx));
  const productionLink = await dispatch('/26', { headers: { 'Sec-Purpose': 'prefetch' } });
  expect(productionLink.headers.get('Location')).toBe('/#26');
  expect(ctx.waitUntil).not.toHaveBeenCalled();
});

const image = '/artwork-proxy?url=' + encodeURIComponent('https://is1-ssl.mzstatic.com/image/thumb/example.png');
const replayable = [
  ['developer token', '/token', { headers }],
  ['artwork', image, { headers }],
  ['poster check', '/26', { method: 'HEAD' }],
  ['private poster visit', '/26', { headers: { 'Sec-GPC': '1' } }],
  ['private counter', '/c', json({}, { DNT: '1' })],
];
const counted = [
  ['counter', '/c', json({ event: 'report_ready' })],
  ['poster visit', '/26', {}],
];
const failures = [
  ['a gateway timeout', async () => new Response('timeout', { status: 504 }), 504],
  ['a connection error', async () => { throw new Error('net_exception_connect_timeout'); }, 502],
];

for (const [failure, fail, status] of failures) {
  it.each(replayable)(`repeats an uncounted %s once after ${failure}`, async (_, path, init) => {
    send.mockImplementationOnce(fail);
    expect((await dispatch(path, init)).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    const [first, second] = send.mock.calls;
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toMatchObject({ method: first[1].method, headers: first[1].headers, body: first[1].body });
  });

  it.each(replayable)(`reports an unresolved %s after ${failure}`, async (_, path, init) => {
    send.mockImplementation(fail);
    const response = await dispatch(path, init);
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each(counted)(`never repeats a %s after ${failure}`, async (_, path, init) => {
    send.mockImplementation(fail);
    expect((await dispatch(path, init)).status).toBe(status);
    expect(send).toHaveBeenCalledTimes(1);
  });
}

it.each([400, 403, 502, 503])('passes a %i answer through without repeating it', async status => {
  send.mockImplementation(async () => new Response(null, { status }));
  expect((await dispatch('/token', { headers })).status).toBe(status);
  expect(send).toHaveBeenCalledTimes(1);
});

it('recovers a stalled token before the browser gives up after ten seconds', async () => {
  vi.useFakeTimers();
  try {
    send.mockImplementationOnce((_, init) => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('net_exception_timeout')), init.eo?.timeoutSetting?.readTimeout ?? 15000);
    }));
    const settled = vi.fn();
    dispatch('/token', { headers }).then(response => settled(response.status));
    await vi.advanceTimersByTimeAsync(9000);
    expect(settled).toHaveBeenCalledWith(200);
  } finally {
    vi.useRealTimers();
  }
});

it('serves only the exact channel paths as the homepage without redirecting', () => {
  const paths = ['am', 'x', 'v', 'j', 'b', 'w', 's', 'a'].flatMap(code => ['/' + code, '/' + code + '/']);
  expect(config.rewrites).toEqual(paths.map(source => ({ source, destination: '/index.html' })));
  expect(config.headers.length).toBeLessThanOrEqual(30);
});

it('scopes caching to static files and keeps entry points revalidating', () => {
  const cache = Object.fromEntries(config.caches.map(({ source, cacheTtl }) => [source, cacheTtl]));
  expect(cache['/assets/*']).toBe(31536000);
  const documents = ['/', '/index.html', '/guides/*', '/tools/*', '/zh-hant/*', '/en/*', '/robots.txt', '/sitemap.xml', ...linkPaths];
  for (const path of [...documents, '/token', '/c', '/26', '/26/']) {
    expect(cache[path]).toBe(0);
  }
  const controls = Object.fromEntries(config.headers.map(rule => {
    expect(Object.keys(rule).sort()).toEqual(['headers', 'source']);
    return [rule.source, rule.headers.find(header => header.key === 'Cache-Control')?.value];
  }));
  expect(controls['/assets/*']).toMatch(/immutable/);
  for (const path of documents) expect(controls[path]).toMatch(/no-cache/);
});

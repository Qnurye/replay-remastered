import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { buffer, text } from 'node:stream/consumers';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import onRequest from '../edgeone/relay.mjs';
import worker from '../worker/src/index';
import { linkPaths } from '../src/lib/short-links.ts';

const production = 'https://replay.qnury.es';
const pages = ['/', '/guides/', '/zh-hant/guides/', '/en/guides/'];
const files = {
  '/robots.txt': ['text/plain', `Sitemap: ${production}/sitemap.xml\n`],
  '/sitemap.xml': ['application/xml', pages.map(page => `<loc>${production}${page}</loc>`).join('')],
  '/assets/index-test.js': ['text/javascript', 'export {};'],
  '/assets/index-test.css': ['text/css', 'body {}'],
  '/og.png': ['image/png', 'image'],
  ...Object.fromEntries(pages.map(page => [page, [
    'text/html', page + '<script src="/assets/index-test.js"></script><link href="/assets/index-test.css">',
  ]])),
};
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const env = {
  ALLOWED_ORIGINS: production,
  APPLE_TEAM_ID: 'team', MUSICKIT_KEY_ID: 'key',
  MUSICKIT_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  POSTHOG_PROJECT_TOKEN: 'phc_test', POSTHOG_REGION: 'us',
};
const script = resolve('scripts/verify-replay.mjs');
const waitUntil = vi.fn();
let directory;
let server;
let requests;
let edge;
let upstream;

const seen = path => requests.filter(item => item === path).length;
const times = (count, answer) => () => count-- > 0 ? answer() : undefined;
const status = code => () => new Response(null, { status: code });

async function respond(request) {
  const path = request.url.slice(production.length);
  requests.push(path);
  const override = edge[path]?.();
  if (override) return override;
  const file = files[linkPaths.includes(path) ? '/' : path];
  if (file) return new Response(file[1], { headers: { 'Content-Type': file[0] } });
  return onRequest({ request });
}

async function verify() {
  const preload = `
    import timers from 'node:timers/promises';
    import { syncBuiltinESMExports } from 'node:module';
    const { fetch } = globalThis;
    const { now } = Date;
    let waited = 0;
    timers.setTimeout = async delay => { waited += delay; };
    syncBuiltinESMExports();
    Date.now = () => now() + waited;
    globalThis.fetch = (url, init) => fetch(url.replace('${production}', 'http://127.0.0.1:${server.address().port}'), init);
  `;
  const child = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(preload), script], {
    cwd: directory,
    env: { ...process.env, FORCE_COLOR: undefined },
  });
  const [output, errors, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'close')]);
  return { code, output, errors };
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'verify-replay-'));
  for (const [path, [, contents]] of Object.entries(files)) {
    const file = join(directory, 'dist', path.endsWith('/') ? path + 'index.html' : path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  server = createServer(async (incoming, outgoing) => {
    const { method, url, headers } = incoming;
    const body = method === 'POST' ? await buffer(incoming) : undefined;
    const response = await respond(new Request(production + url, { method, headers, body }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
});

afterAll(async () => {
  server.close();
  await rm(directory, { recursive: true, force: true });
});

beforeEach(() => {
  requests = [];
  edge = {};
  upstream = {};
  waitUntil.mockReset();
  vi.stubGlobal('fetch', async (url, init) => {
    const { pathname } = new URL(url);
    return upstream[pathname]?.() ?? worker.fetch(new Request(url, init), env, { waitUntil });
  });
});
afterEach(() => vi.unstubAllGlobals());

it('accepts a healthy release without repeating or counting anything', async () => {
  const { code, errors } = await verify();
  expect(errors).toBe('');
  expect(code).toBe(0);
  expect(seen('/')).toBe(1);
  expect(seen('/c')).toBe(2);
  for (const path of linkPaths) expect(seen(path)).toBe(1);
  expect(waitUntil).not.toHaveBeenCalled();
});

it('waits for edge nodes that still serve the previous release', async () => {
  edge['/robots.txt'] = times(3, status(404));
  edge['/'] = times(2, () => new Response('previous release', { headers: { 'Content-Type': 'text/html' } }));
  const { code, errors } = await verify();
  expect(errors).toContain('/robots.txt');
  expect(code).toBe(0);
  expect(seen('/robots.txt')).toBe(4);
  expect(seen('/')).toBe(3);
});

it('rejects a release that never replaces the previous one', async () => {
  edge['/'] = () => new Response('previous release', { headers: { 'Content-Type': 'text/html' } });
  const { code, errors } = await verify();
  expect(code).toBe(1);
  expect(errors).toContain('Unexpected deployed contents for /');
  expect(seen('/token')).toBe(0);
});

it.each([
  ['/robots.txt', status(500), '500 !== 200'],
  ['/', () => new Response(files['/'][1], { headers: { 'Content-Type': 'text/html', 'X-Robots-Tag': 'noindex' } }), 'noindex'],
  ['/og.png', () => new Response(files['/og.png'][1], { headers: { 'Content-Type': 'text/html' } }), '/og.png'],
  ['/am', () => Response.redirect(production), '302 !== 200'],
  ['/token', status(503), '503 !== 200'],
  ['/artwork-proxy', status(502), '502 !== 400'],
  ['/c', status(200), '200 !== 204'],
])('rejects a wrong answer from %s without asking again', async (path, answer, message) => {
  edge[path] = answer;
  const { code, errors } = await verify();
  expect(code).toBe(1);
  expect(errors).toContain(message);
  expect(seen(path)).toBe(1);
});

it.each([['/c'], ['/artwork-proxy']])('recovers when the Worker times out once behind %s', async path => {
  upstream[path] = times(1, status(504));
  const { code, errors } = await verify();
  expect(errors).toBe('');
  expect(code).toBe(0);
  expect(waitUntil).not.toHaveBeenCalled();
});

it.each([['/c'], ['/artwork-proxy']])('recovers and reports when the edge itself times out once on %s', async path => {
  edge[path] = times(1, status(504));
  const { code, errors } = await verify();
  expect(errors).toContain(path);
  expect(errors).toContain('504');
  expect(code).toBe(0);
});

it.each([['/c', '504 !== 204'], ['/artwork-proxy', '504 !== 400']])('rejects a release that keeps timing out on %s', async (path, message) => {
  upstream[path] = status(504);
  const { code, errors } = await verify();
  expect(code).toBe(1);
  expect(errors).toContain(message);
  expect(seen(path)).toBe(3);
});

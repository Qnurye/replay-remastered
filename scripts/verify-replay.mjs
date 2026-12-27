import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { linkPaths } from '../src/lib/short-links.ts';

const production = 'https://replay.qnury.es';
const origin = process.argv[2] ?? production;
assert.ok([production, 'https://replay-eo.qnury.es'].includes(origin));
const foreign = 'https://foreign.invalid';

const pause = 3000;
const releaseDeadline = Date.now() + 90000;

async function request(path, options = {}, repeats = 2) {
  let failure;
  try {
    const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...options });
    if (response.status !== 504 || repeats === 0) return response;
    failure = 'status 504';
  } catch (error) {
    if (repeats === 0) throw error;
    failure = error.cause?.code ?? error.name;
  }
  console.warn(`Repeating ${path} after ${failure}`);
  await sleep(pause);
  return request(path, options, repeats - 1);
}

async function released(path, local) {
  const response = await request(path);
  const current = response.status === 200 && local.equals(Buffer.from(await response.arrayBuffer()));
  if (current || ![200, 404].includes(response.status) || Date.now() >= releaseDeadline) return { response, current };
  console.warn(`Waiting for the new release of ${path} after status ${response.status}`);
  await sleep(pause);
  return released(path, local);
}

async function asset(path, type, file = path) {
  const local = await readFile('dist' + file + (file.endsWith('/') ? 'index.html' : ''));
  const { response, current } = await released(path, local);
  assert.equal(response.status, 200, path);
  assert.ok(current, 'Unexpected deployed contents for ' + path);
  assert.match(response.headers.get('Content-Type') ?? '', type, path);
  if (origin === production && path.endsWith('/')) {
    assert.doesNotMatch(response.headers.get('X-Robots-Tag') ?? '', /\b(noindex|none)\b/i, path);
  }
  return local;
}

const robots = (await asset('/robots.txt', /text\/plain/)).toString();
assert.ok(robots.includes(`Sitemap: ${production}/sitemap.xml`));
const sitemap = (await asset('/sitemap.xml', /(?:application|text)\/xml/)).toString();
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, href]) => {
  const { pathname } = new URL(href);
  assert.equal(href, production + pathname);
  assert.ok(pathname.endsWith('/'), href);
  return pathname;
});
for (const page of ['/', '/guides/', '/zh-hant/guides/', '/en/guides/']) assert.ok(pages.includes(page), page);
const documents = await Promise.all(pages.map(path => asset(path, /text\/html/)));
await Promise.all(linkPaths.map(path => asset(path, /text\/html/, '/')));
const html = documents.join('\n');
const files = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:css|js))"/g)].map(match => match[1]));
assert.ok([...files].some(file => file.endsWith('.js')) && [...files].some(file => file.endsWith('.css')));
await Promise.all([...files].map(path => asset(path, path.endsWith('.js') ? /javascript/ : /text\/css/)));
await asset('/og.png', /image\/png/);
const token = await request('/token', { headers: { Origin: origin } });
assert.equal(token.status, 200);
assert.match(token.headers.get('Cache-Control') ?? '', /no-store/);
assert.equal(token.headers.get('Access-Control-Allow-Origin'), origin);
const { token: jwt, expiresIn } = await token.json();
assert.equal(typeof jwt, 'string');
const parts = jwt.split('.');
assert.equal(parts.length, 3);
const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
assert.ok(claims.exp * 1000 > Date.now() && expiresIn > 0);
assert.deepEqual(claims.origin, [origin]);
assert.equal((await request('/token', { headers: { Origin: foreign } })).status, 403);
assert.equal((await request('/artwork-proxy', { headers: { Origin: origin } })).status, 400);
const privacy = { method: 'POST', headers: { Origin: origin, DNT: '1', 'Content-Type': 'application/json' }, body: '{}' };
assert.equal((await request('/c', privacy)).status, 204);
assert.equal((await request('/c', { ...privacy, headers: { ...privacy.headers, Origin: foreign } })).status, 403);
for (const path of ['/26', '/26/']) {
  const poster = await request(path, { method: 'HEAD' });
  assert.equal(poster.status, 302);
  const target = new URL(poster.headers.get('Location') ?? '', origin + path);
  assert.equal(target.origin, origin);
  assert.equal(target.pathname, '/');
}
console.log('Verified deployed entry files, channel links, robots.txt, sitemap pages, poster, origin-bound token, artwork validation and private counter requests.');

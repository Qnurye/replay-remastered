import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { Miniflare, Response } from 'miniflare';
import { unstable_readConfig } from 'wrangler';

const config = unstable_readConfig({ config: 'wrangler.toml' });
const bundle = await readFile('.wrangler/test-worker/index.js', 'utf8');
const origin = `https://${config.routes.find(route => route.custom_domain).pattern}`;
const artwork = 'https://is1-ssl.mzstatic.com/image/thumb/test/1200x1200bb.jpg';
const redirect = 'https://is1-ssl.mzstatic.com/image/redirect.jpg';
const ingest = 'https://eu.i.posthog.com/i/v1/analytics/events';
const requests = [];
const deliveries = new Map();

async function upstream(request) {
  requests.push(request.url);
  if (request.url === artwork) return new Response('cover', { headers: { 'Content-Type': 'image/jpeg' } });
  if (request.url === redirect) return Response.redirect('https://redirect.example/', 302);
  if (request.url === ingest) {
    const { batch } = await request.json();
    deliveries.get(batch[0].event)?.resolve({ method: request.method, auth: request.headers.get('Authorization'), batch });
    return Response.json({ results: Object.fromEntries(batch.map(({ uuid }) => [uuid, { result: 'ok' }])) });
  }
  return new Response(null, { status: 403 });
}

const runtime = new Miniflare({
  cf: false,
  workers: [{
    config: {
      name: config.name,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      manifest: { mainModule: 'index.js', modules: { 'index.js': { type: 'esm', contents: bundle } } },
      env: {
        ALLOWED_ORIGINS: { type: 'text', value: config.vars.ALLOWED_ORIGINS },
        POSTHOG_REGION: { type: 'text', value: 'eu' },
        POSTHOG_PROJECT_TOKEN: { type: 'text', value: 'phc_test' },
      },
    },
    dev: { outboundService: { type: 'fetcher', handler: upstream } },
  }],
});

function proxy(url) {
  return runtime.dispatchFetch(`${origin}/artwork-proxy?url=${encodeURIComponent(url)}`, { headers: { Origin: origin } });
}

async function capture(metric) {
  const delivery = Promise.withResolvers();
  deliveries.set(metric.event, delivery);
  const response = await runtime.dispatchFetch(`${origin}/c`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...metric, ref: 'direct', locale: 'zh' }),
  });
  assert.equal(response.status, 204);
  const sent = await Promise.race([delivery.promise, delay(5000, null, { ref: false })]);
  assert.ok(sent, 'Worker did not deliver ' + metric.event);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.auth, 'Bearer phc_test');
  return sent.batch;
}

try {
  const image = await proxy(artwork);
  assert.equal(image.status, 200);
  assert.equal(image.headers.get('Content-Type'), 'image/jpeg');
  assert.equal(await image.text(), 'cover');

  const blocked = await proxy(redirect);
  assert.equal(blocked.status, 502);
  assert.equal(blocked.headers.get('Location'), null);
  await blocked.body?.cancel();

  const [demo] = await capture({ event: 'demo_start', demo_variant: 'crate' });
  assert.equal(demo.properties.demo_variant, 'crate');
  const [metric, exception] = await capture({ event: 'poster_export_error', stage: 'share', source: 'local' });
  assert.equal(metric.properties.stage, 'share');
  assert.equal(exception.event, '$exception');
  assert.equal(exception.properties.$exception_fingerprint, 'replay-poster-share');
  assert.equal(exception.properties.$exception_list[0].stacktrace, undefined);
  assert.equal(exception.options.process_person_profile, false);
  assert.notEqual(metric.distinct_id, exception.distinct_id);
  assert.deepEqual(requests, [artwork, redirect, ingest, ingest]);
  console.log('Worker verified artwork, redirect refusal and PostHog delivery against local fixtures.');
} finally {
  await runtime.dispose();
}

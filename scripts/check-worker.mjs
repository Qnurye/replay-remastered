import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { Miniflare, Response } from 'miniflare';
import { unstable_readConfig } from 'wrangler';

const config = unstable_readConfig({ config: 'wrangler.toml' });
const bundle = await readFile('.wrangler/test-worker/index.js', 'utf8');
const origin = 'https://replay.qnury.es';
assert.ok(config.vars.ALLOWED_ORIGINS.split(',').includes(origin));
assert.ok(config.vars.ALLOWED_ORIGINS.split(',').includes('https://replay-eo.qnury.es'));
assert.ok(!config.routes?.some(route => route.custom_domain));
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

const identity = {
  visitor: crypto.randomUUID(), session: '01a29340-562e-7b6b-84cd-0b549ab1fbca', scope: 'browser',
};

async function capture(metric) {
  const delivery = Promise.withResolvers();
  const native = { web_vitals: '$web_vitals', page_leave: '$pageleave', client_error: '$exception' };
  deliveries.set(metric.items?.[0].event ?? native[metric.event] ?? metric.event, delivery);
  const response = await runtime.dispatchFetch(`${origin}/c`, {
    method: 'POST',
    headers: {
      Origin: origin, 'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13; private) Chrome/121.0 Mobile Safari/537.36 MicroMessenger/8.0',
    },
    cf: { country: 'CN', region: 'Zhejiang', city: 'Hangzhou', timezone: 'Asia/Shanghai', asOrganization: 'private' },
    body: JSON.stringify({ ...metric, identity, ref: 'wechat', link_code: 'am', locale: 'zh' }),
  });
  assert.equal(response.status, 204);
  const sent = await Promise.race([delivery.promise, delay(5000, null, { ref: false })]);
  assert.ok(sent, 'Worker did not deliver ' + metric.event);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.auth, 'Bearer phc_test');
  for (const { distinct_id, properties } of sent.batch) {
    assert.equal(distinct_id, identity.visitor);
    assert.equal(properties.$session_id, identity.session);
    assert.equal(properties.ref, 'wechat');
    assert.equal(properties.link_code, 'am');
    assert.equal(properties.link_channel, 'threads');
    assert.equal(properties.$device_type, 'Mobile');
    assert.equal(properties.$os, 'Android');
    assert.equal(properties.$browser, 'WeChat');
    assert.equal(properties.in_app_browser, true);
    assert.equal(properties.city, 'Hangzhou');
    assert.equal(properties.timezone, 'Asia/Shanghai');
    assert.doesNotMatch(JSON.stringify(properties), /private|MicroMessenger|Mozilla|Chrome|asOrganization/);
  }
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
  assert.notEqual(metric.uuid, exception.uuid);
  const page_instance = crypto.randomUUID();
  const actions = await capture({
    event: 'interaction_batch', page_instance, sent_ms: 380,
    items: [
      { event: 'screen_view', screen: 'landing', seq: 1, view_no: 1, elapsed_ms: 0 },
      { event: 'ui_action', control: 'connect', input_method: 'pointer', screen: 'landing', seq: 2, view_no: 1, elapsed_ms: 380 },
    ],
  });
  assert.deepEqual(actions.map(action => action.event), ['screen_view', 'ui_action']);
  assert.equal(actions[1].properties.page_instance, page_instance);
  assert.equal(Date.parse(actions[1].timestamp) - Date.parse(actions[0].timestamp), 380);
  const page = {
    page_id: page_instance, page_kind: 'home', ref_method: 'in-app',
    first_touch: { ref: 'xhs', utm_medium: 'social' }, last_touch: { ref: 'wechat' },
  };
  const views = await capture({ ...page, event: 'page_view', entry: 'home' });
  assert.deepEqual(views.map(view => view.event), ['page_view', '$pageview']);
  assert.equal(views[1].properties.$current_url, origin + '/');
  assert.equal(views[1].properties.$geoip_country_code, 'CN');
  assert.equal(views[1].properties.first_ref, 'xhs');
  assert.equal(views[1].properties.last_ref, 'wechat');
  const clicks = await capture({
    ...page, event: 'interaction_batch', page_instance, sent_ms: 500,
    items: [{
      event: 'ui_action', screen: 'landing', seq: 3, view_no: 1, elapsed_ms: 500,
      control: 'unmarked', input_method: 'keyboard', element_kind: 'button', position: 2,
    }],
  });
  assert.deepEqual(clicks.map(click => click.event), ['ui_action', '$autocapture']);
  assert.equal(clicks[1].properties.$elements_chain, 'button:attr__data-attr="unmarked"nth-child="2"nth-of-type="0"');
  const [vital] = await capture({ ...page, event: 'web_vitals', vitals: { CLS: 0, LCP: 1229 } });
  assert.equal(vital.properties.$web_vitals_CLS_value, 0);
  const [failure] = await capture({ ...page, event: 'client_error', issue: 'unhandled-rejection', error_kind: 'TypeError' });
  assert.equal(failure.properties.$exception_list[0].mechanism.handled, false);
  const [leave] = await capture({ ...page, event: 'page_leave', duration_ms: 3000, visible_ms: 2000, reason: 'pagehide' });
  assert.equal(leave.properties.$prev_pageview_duration, 3);
  for (const item of [...views, ...clicks, vital, failure, leave]) assert.equal(item.properties.$pageview_id, page_instance);
  assert.deepEqual(requests, [artwork, redirect, ...Array(8).fill(ingest)]);
  console.log('Worker verified artwork, redirect refusal and PostHog delivery against local fixtures.');
} finally {
  await runtime.dispose();
}

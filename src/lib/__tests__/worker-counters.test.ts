import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type WorkerEnv } from '../../../worker/src/index';
import { sampleVariants, SITE_ORIGIN } from '../season';
import { connectionFailures, entryActions, exportStages, reportActions, reportDurations } from '../metrics';
import { LOCALE_LIST } from '../i18n';

const env: WorkerEnv = {
  ALLOWED_ORIGINS: SITE_ORIGIN,
  APPLE_TEAM_ID: '', MUSICKIT_KEY_ID: '', MUSICKIT_PRIVATE_KEY: '',
  POSTHOG_PROJECT_TOKEN: 'phc_test',
  POSTHOG_REGION: 'us',
};

const send = vi.fn<typeof fetch>();
const ctx = { waitUntil: vi.fn() };
const valid = { event: 'report_ready', source: 'apple-music', ref: 'poster', locale: 'zh' };

function post(value: unknown = valid, headers: Record<string, string> = {}, origin = SITE_ORIGIN) {
  const body = JSON.stringify(value);
  return new Request(origin + '/c', {
    method: 'POST', body, headers: {
      'Content-Length': String(new TextEncoder().encode(body).length),
      'Content-Type': 'application/json',
      Origin: origin,
      ...headers,
    },
  });
}

function payload(index = 0, position = 0) {
  return JSON.parse(String(send.mock.calls[index][1]?.body)).batch[position];
}

beforeEach(() => {
  send.mockReset().mockImplementation(async (_, init) => {
    const { batch } = JSON.parse(String(init?.body));
    const results = Object.fromEntries(batch.map(({ uuid }: { uuid: string }) => [uuid, { result: 'ok' }]));
    return Response.json({ results });
  });
  ctx.waitUntil.mockClear();
  vi.stubGlobal('fetch', send);
});

afterEach(() => vi.unstubAllGlobals());

describe('production counters', () => {
  it('anonymizes each event independently and never forwards browser headers', async () => {
    const request = post(valid, {
      Cookie: 'private', Authorization: 'Bearer private', Referer: 'https://example.com/private',
      'CF-Connecting-IP': '192.0.2.1', 'User-Agent': 'private browser',
    });
    Object.assign(request, { cf: { country: 'CN', city: 'private' } });
    const response = await worker.fetch(request, env, ctx);
    expect(response.status).toBe(204);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(ctx.waitUntil).toHaveBeenCalledOnce();
    const [endpoint, init] = send.mock.calls[0];
    expect(endpoint).toBe('https://us.i.posthog.com/i/v1/analytics/events');
    expect(init).toMatchObject({
      method: 'POST', redirect: 'manual',
      headers: {
        Authorization: 'Bearer phc_test', 'User-Agent': 'replay-worker/1.0.0', 'PostHog-Sdk-Info': 'replay-worker/1.0.0',
        'PostHog-Request-Id': expect.any(String), 'PostHog-Request-Timestamp': expect.any(String), 'PostHog-Attempt': '1',
      },
    });
    expect(JSON.stringify(init)).not.toMatch(/private|192\.0\.2\.1|cookie|referer/i);
    expect(payload()).toEqual({
      event: 'report_ready', uuid: expect.any(String), distinct_id: expect.any(String), timestamp: expect.any(String),
      options: { process_person_profile: false },
      properties: { country: 'CN', ref: 'poster', locale: 'zh', source: 'apple-music', $geoip_disable: true },
    });
    await worker.fetch(post(), { ...env, POSTHOG_REGION: 'eu' }, ctx);
    expect(send.mock.calls[1][0]).toBe('https://eu.i.posthog.com/i/v1/analytics/events');
    expect(payload(1).distinct_id).not.toBe(payload().distinct_id);
    expect(payload(1).uuid).not.toBe(payload().uuid);
  });

  it('allows only the defined event and field combinations', async () => {
    const visit = { ref: 'direct', locale: 'en' };
    for (const { value: locale } of LOCALE_LIST) {
      for (const event of entryActions) await worker.fetch(post({ ...visit, locale, event }), env, ctx);
      for (const event of reportActions) await worker.fetch(post({ ...visit, locale, event, source: 'local' }), env, ctx);
      await worker.fetch(post({ ...visit, locale, event: 'api_error', status: '5xx' }), env, ctx);
    }
    expect(send).toHaveBeenCalledTimes(LOCALE_LIST.length * (entryActions.length + reportActions.length + 1));
    send.mockClear();
    for (const invalid of [
      null, [], {}, 'secret', { ...valid, profile: 'secret' }, { ...valid, ref: 'https://github.com/path' },
      { ...valid, locale: 'personal' }, { ...valid, event: '$identify' }, { ...valid, source: 'demo' },
      { ...visit, event: 'poster_visit' }, { ...visit, event: 'report_end' }, { ...valid, event: 'remind', source: 'local' }, { ...visit, event: 'api_error' },
      { ...visit, event: 'api_error', status: 'private' }, { ...visit, event: 'connect_click', user: 'abc' },
    ]) expect((await worker.fetch(post(invalid), env, ctx)).status).toBe(400);
    expect((await worker.fetch(post({ ...valid, extra: 'a'.repeat(500) }), env, ctx)).status).toBe(413);
    expect((await worker.fetch(post(valid, { Origin: 'https://evil.example' }), env, ctx)).status).toBe(403);
    expect((await worker.fetch(post(valid, { 'Content-Type': 'text/plain' }), env, ctx)).status).toBe(400);
    expect((await worker.fetch(new Request(SITE_ORIGIN + '/c'), env, ctx)).status).toBe(405);
    expect(send).not.toHaveBeenCalled();
  });

  it('accepts only public samples, final results and bucketed success durations', async () => {
    const visit = { ref: 'poster', locale: 'ja' };
    const result = { ...visit, event: 'connect_result' };
    const success = { ...result, result: 'success', report_duration: 'under-2s' };
    for (const demo_variant of Object.values(sampleVariants)) {
      for (const event of ['connect_click', 'demo_start']) {
        expect((await worker.fetch(post({ ...visit, event, demo_variant }), env, ctx)).status).toBe(204);
      }
      for (const report_duration of reportDurations) {
        await worker.fetch(post({ ...success, demo_variant, report_duration }), env, ctx);
        expect(payload(send.mock.calls.length - 1).properties).toEqual({
          ...visit, demo_variant, result: 'success', report_duration, country: 'XX', $geoip_disable: true,
        });
      }
    }
    for (const value of connectionFailures) {
      for (const context of [{}, { demo_variant: 'crate' }]) {
        expect((await worker.fetch(post({ ...result, ...context, result: value }), env, ctx)).status).toBe(204);
      }
    }
    expect((await worker.fetch(post(success), env, ctx)).status).toBe(204);
    send.mockClear();
    for (const invalid of [
      { ...visit, event: 'demo_start', demo_variant: 'curator-2026' },
      { ...visit, event: 'connect_click', demo_variant: ['crate'] },
      { ...visit, event: 'landing_view', demo_variant: 'crate' },
      { ...result, result: 'success' }, { ...result, result: 'sensitive' },
      { ...success, result: 'network' }, { ...success, report_duration: 1893 },
      { ...success, demo_variant: 'private' }, { ...success, raw: 'private' },
      { ...valid, event: 'poster_export_error' }, { ...valid, event: 'poster_export_error', stage: 'other' },
      { ...valid, event: 'poster_flip', rank: 7 }, { ...visit, event: 'client_error', issue: 'constructor' },
      { ...visit, event: 'client_error', issue: 'module-load', message: 'private' },
      { ...visit, event: '$exception', $exception_list: [] },
    ]) expect((await worker.fetch(post(invalid), env, ctx)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it.each(['module-load', 'musickit-init', 'poster-render', 'poster-share', 'poster-download'])(
    'turns %s into a fixed, stackless issue without forwarding request metadata', async issue => {
      const input = { event: 'client_error', issue, locale: 'fr', ref: 'direct' };
      await worker.fetch(post(input, { Referer: 'https://private/', Cookie: 'private', Authorization: 'private' }), env, ctx);
      const { properties } = payload();
      expect(payload().event).toBe('$exception');
      expect(properties).toEqual({
        issue, ref: 'direct', locale: 'fr', country: 'XX', $geoip_disable: true,
        $exception_fingerprint: `replay-${issue}`, $issue_name: expect.any(String), $exception_level: 'error',
        $exception_list: [{
          type: 'ReplayError', value: properties.$issue_name,
          mechanism: { handled: true, type: 'generic', synthetic: true, exception_id: 0 },
        }],
      });
      expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|stacktrace|\.svelte|\.ts:/);
      expect(payload(0, 1)).toBeUndefined();
    },
  );

  it.each(exportStages)('batches a %s failure with an independently anonymous exception', async stage => {
    await worker.fetch(post({ ...valid, event: 'poster_export_error', stage }), env, ctx);
    await ctx.waitUntil.mock.calls[0][0];
    expect(send).toHaveBeenCalledOnce();
    expect(payload()).toMatchObject({
      event: 'poster_export_error', properties: { source: 'apple-music', stage },
    });
    const issue = payload(0, 1);
    expect(issue).toMatchObject({
      event: '$exception', options: { process_person_profile: false },
      properties: { $exception_fingerprint: `replay-poster-${stage}`, $geoip_disable: true },
    });
    expect(issue.properties).not.toHaveProperty('source');
    expect(issue.uuid).not.toBe(payload().uuid);
    expect(issue.distinct_id).not.toBe(payload().distinct_id);
  });

  it('does not forward when disabled, in preview, or with DNT/GPC, and never blocks the visitor', async () => {
    for (const override of [
      { POSTHOG_PROJECT_TOKEN: '' }, { POSTHOG_PROJECT_TOKEN: 'phx_private' }, { POSTHOG_REGION: 'off' },
      { POSTHOG_REGION: 'us.example.org' }, { POSTHOG_REGION: undefined },
    ]) {
      expect((await worker.fetch(post(), { ...env, ...override }, ctx)).status).toBe(204);
    }
    await worker.fetch(post(valid, {}, 'https://pr-3-am-rereplayed.qnurye.workers.dev'), env, ctx);
    await worker.fetch(post(valid, { DNT: '1' }), env, ctx);
    await worker.fetch(post(valid, { 'Sec-GPC': '1' }), env, ctx);
    expect(send).not.toHaveBeenCalled();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      send.mockRejectedValueOnce(new Error('private network message'))
        .mockResolvedValueOnce(new Response('private details', { status: 401 }))
        .mockResolvedValueOnce(new Response(null, { status: 307, headers: { Location: 'https://redirect.example/' } }))
        .mockImplementationOnce(async (_, init) => {
          const [{ uuid }] = JSON.parse(String(init?.body)).batch;
          return Response.json({ results: { [uuid]: { result: 'drop', details: 'private' } } });
        });
      for (let i = 0; i < 4; i++) {
        expect((await worker.fetch(post(), env, ctx)).status).toBe(204);
        await expect(ctx.waitUntil.mock.calls[i][0]).resolves.toBeUndefined();
      }
      expect(send).toHaveBeenCalledTimes(4);
      expect(warn.mock.calls).toEqual([
        ['PostHog unavailable'], ['PostHog request failed', 401],
        ['PostHog request failed', 307], ['PostHog event unconfirmed'],
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});

it('redirects only to the home page, blocks spoofed visits and ignores prefetch/HEAD', async () => {
  const url = SITE_ORIGIN + '/26?next=https://evil.example&private=something';
  const visit = new Request(url, { headers: { Referer: 'https://t.co/private', 'Accept-Language': 'zh-Hant-TW, en;q=0.9' } });
  const response = await worker.fetch(visit, env, ctx);
  expect(response.status).toBe(302);
  expect(response.headers.get('Location')).toBe('/#26');
  expect(payload().event).toBe('poster_visit');
  expect(payload().properties).toEqual({ locale: 'zh-TW', ref: 'x', country: 'XX', $geoip_disable: true });
  expect(JSON.stringify(send.mock.calls)).not.toContain('private');
  const ignored: RequestInit[] = [{ method: 'HEAD' }, { headers: { 'Sec-Purpose': 'prefetch' } }, { headers: { DNT: '1' } }];
  for (const options of ignored) {
    expect((await worker.fetch(new Request(url, options), env, ctx)).status).toBe(302);
  }
  const noToken = await worker.fetch(new Request(SITE_ORIGIN + '/26/'), { ...env, POSTHOG_PROJECT_TOKEN: '' }, ctx);
  expect(noToken.headers.get('Location')).toBe('/');
  expect((await worker.fetch(new Request(url, { method: 'POST' }), env, ctx)).status).toBe(405);
  expect(send).toHaveBeenCalledOnce();
});

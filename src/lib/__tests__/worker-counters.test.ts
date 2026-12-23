import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { type WorkerEnv } from '../../../worker/src/index';
import { sampleVariants, SITE_ORIGIN } from '../season';
import { connectionFailures, entryActions, exportStages, reportActions, reportDurations } from '../metrics';
import { LOCALE_LIST } from '../i18n';
import { reportScreens } from '../interaction-fields';

const env: WorkerEnv = {
  ALLOWED_ORIGINS: SITE_ORIGIN,
  APPLE_TEAM_ID: '', MUSICKIT_KEY_ID: '', MUSICKIT_PRIVATE_KEY: '',
  POSTHOG_PROJECT_TOKEN: 'phc_test',
  POSTHOG_REGION: 'us',
};

const send = vi.fn<typeof fetch>();
const ctx = { waitUntil: vi.fn() };
const unknownPlatform = { $device_type: 'Unknown', $browser: 'Unknown', $os: 'Unknown' };
const legacy = { visitor_scope: 'legacy', $geoip_disable: true };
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
  const page_instance = '9fd93166-7f7b-4eca-98da-233c6f26c704';
  const batch = {
    event: 'interaction_batch', ref: 'direct', locale: 'en', sent_ms: 20100, page_instance,
    identity: { visitor: crypto.randomUUID(), session: '01a29340-562e-7b6b-84cd-0b549ab1fbca', scope: 'browser' },
  };
  const view = { screen: 'release-era', view_no: 2, seq: 5, elapsed_ms: 19950, source: 'local', listener_type: 'album-pop' };
  const gesture = {
    ...view, event: 'gesture', control: 'tab-bar', gesture_kind: 'drag', pointer: 'touch',
    duration_ms: 150, distance_cells: 6, direction_changes: 1, rapid_repeat: false, disabled: false,
    path_grid: [[3, 8, 0], [7, 8, 100], [5, 8, 150]],
  };
  const tab = {
    ...view, seq: 6, elapsed_ms: 19951, event: 'tab_interaction', tab_bar: 'release-era',
    from_tab: 'a', to_tab: 'b', input_method: 'drag', outcome: 'switch', switch_no: 1, backtrack: false,
  };

  it('forwards feature discovery without accepting song metadata', async () => {
    const reveal = { ...view, event: 'feature_reveal', feature: 'year-preview' };
    expect((await worker.fetch(post({ ...batch, items: [reveal] }), env, ctx)).status).toBe(204);
    const delivered = JSON.parse(String(send.mock.calls[0][1]?.body)).batch;
    expect(delivered).toMatchObject([{
      event: 'feature_reveal', properties: { feature: 'year-preview', screen: 'release-era' },
    }]);
  });

  it('rejects retired contents and play-count controls, overlays and navigation', async () => {
    const retired = [
      ...['chapter-select', 'chapters-open', 'analysis-tracks', 'analysis-more'].map(control => ({
        ...view, event: 'ui_action', control, input_method: 'pointer',
      })),
      ...['chapters', 'analysis-tracks'].map(screen => ({ ...view, event: 'screen_view', screen })),
      { ...view, event: 'screen_navigation', destination: 'top-song', method: 'chapters' },
    ];
    for (const item of retired) {
      expect((await worker.fetch(post({ ...batch, items: [item] }), env, ctx)).status).toBe(400);
    }
  });

  it('delivers one PostHog event per action, preserving relative order and anonymous context', async () => {
    const items = [gesture, tab, { ...view, event: 'screen_dwell', seq: 7, elapsed_ms: 20100, active_ms: 140, visible_ms: 220, end_reason: 'hidden' }];
    expect((await worker.fetch(post({ ...batch, items }), env, ctx)).status).toBe(204);
    expect(send).toHaveBeenCalledOnce();
    const delivered = JSON.parse(String(send.mock.calls[0][1]?.body)).batch;
    expect(delivered).toHaveLength(3);
    for (const [index, { event, ...fields }] of items.entries()) {
      const sent = delivered[index];
      expect(sent).toMatchObject({
        event, distinct_id: batch.identity.visitor, options: { process_person_profile: false },
        properties: { ...fields, page_instance, ref: 'direct', $session_id: batch.identity.session, $geoip_disable: true },
      });
      expect(sent.properties).not.toHaveProperty('items');
      expect(sent.properties).not.toHaveProperty('identity');
      expect(Date.parse(delivered[2].timestamp) - Date.parse(sent.timestamp)).toBe(20100 - fields.elapsed_ms);
    }
    expect(new Set(delivered.map((item: { uuid: string }) => item.uuid)).size).toBe(3);
  });

  it('rejects arbitrary text, malformed paths, impossible timings and inconsistent tab attempts atomically', async () => {
    for (const items of [
      [], [gesture, gesture], [gesture, { ...tab, elapsed_ms: 1200 }], [{ ...gesture, elapsed_ms: 30000 }],
      [gesture, { ...tab, label: 'a song' }], [{ ...gesture, control: 'a filename' }],
      [{ ...gesture, listener_type: 'private label' }], [{ ...gesture, screen: 'https://private' }],
      [{ ...gesture, path_grid: [[16, 0, 0], [0, 0, 150]] }], [{ ...gesture, path_grid: [[3, 24, 0], [4, 0, 150]] }],
      [{ ...gesture, path_grid: [[0, 0, 0], [0, 1, 36], [2, 3, 150]] }],
      [{ ...gesture, path_grid: [[0, 0, 0], [0, 1, 200], [2, 3, 150]] }],
      [{ ...gesture, path_grid: Array(21).fill([0, 0, 0]), duration_ms: 0 }],
      [{ ...view, event: 'screen_dwell', active_ms: 100, visible_ms: 90, end_reason: 'idle' }],
      [{ ...tab, from_tab: 'performers' }], [{ ...tab, to_tab: 'a' }], [{ ...tab, outcome: 'reselect' }],
      [{ ...tab, tab_bar: 'composers' }], [{ ...tab, outcome: 'blocked', backtrack: true }],
      [{ ...tab, backtrack: true }], [{ ...tab, switch_no: 0 }],
      [{ ...view, event: 'feature_reveal', feature: 'year-preview', song: 'Private title' }],
      [{ ...view, event: 'feature_reveal', feature: 'Private title' }],
      [{ ...view, event: 'feature_reveal', feature: 'year-preview', parent_screen: 'top-song' }],
      [{ ...view, event: 'feature_reveal', feature: 'swipe-hint' }],
      [{ ...view, event: 'report_exposure', available_screens: ['identity'] }],
      [{ ...view, event: 'report_exposure', available_screens: ['release-era', 'release-era'] }],
      Array.from({ length: 9 }, (_, i) => ({ ...gesture, seq: i + 1 })),
    ]) expect((await worker.fetch(post({ ...batch, items }), env, ctx)).status).toBe(400);
    expect((await worker.fetch(post({ ...batch, identity: undefined, items: [gesture] }), env, ctx)).status).toBe(400);
    expect((await worker.fetch(post({ ...batch, items: [gesture], text: 'x'.repeat(8192) }), env, ctx)).status).toBe(413);
    expect(send).not.toHaveBeenCalled();
  });

  it('allows eight long paths inside the interaction limit and honors both privacy signals', async () => {
    const path_grid = Array.from({ length: 20 }, (_, i) => [15, 23, i * 3000]);
    const items = Array.from({ length: 8 }, (_, i) => ({ ...gesture, path_grid, duration_ms: 57000, seq: i + 1 }));
    const body = { ...batch, items };
    expect(JSON.stringify(body).length).toBeGreaterThan(1024);
    for (const signal of ['DNT', 'Sec-GPC']) {
      expect((await worker.fetch(post(body, { [signal]: '1' }), env, ctx)).status).toBe(204);
    }
    expect(send).not.toHaveBeenCalled();
    expect((await worker.fetch(post(body), env, ctx)).status).toBe(204);
    expect(payload(0, 7).properties.path_grid).toEqual(path_grid);
  });

  it('keeps old tabs anonymous and never forwards raw browser headers', async () => {
    const request = post(valid, {
      Cookie: 'private', Authorization: 'Bearer private', Referer: 'https://example.com/private',
      'CF-Connecting-IP': '192.0.2.1', 'User-Agent': 'private browser',
    });
    Object.assign(request, { cf: { country: 'CN', city: 'private', latitude: 'private', longitude: 'private' } });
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
      properties: { ...legacy, country: 'CN', ref: 'poster', locale: 'zh', source: 'apple-music' },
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
    expect((await worker.fetch(post({ ...valid, extra: 'a'.repeat(1024) }), env, ctx)).status).toBe(413);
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
          ...visit, demo_variant, result: 'success', report_duration, country: 'XX', ...legacy,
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

  it('passes only bounded authorization diagnostics and keeps older clients working', async () => {
    const context = { locale: 'zh', ref: 'poster' };
    const connection = {
      ...context, event: 'connect_result', result: 'auth-unavailable', auth_method: 'interactive',
      auth_stage: 'authorize', auth_reason: 'authorization-error', auth_activation: false, auth_page: 'hidden',
    };
    const init = { ...context, event: 'client_error', issue: 'musickit-init', auth_stage: 'developer-token', auth_reason: 'timeout' };
    for (const input of [connection, init]) {
      expect((await worker.fetch(post(input), env, ctx)).status).toBe(204);
    }
    expect(payload()).toMatchObject({
      event: 'connect_result', properties: { auth_stage: 'authorize', auth_reason: 'authorization-error', auth_activation: false, auth_page: 'hidden' },
    });
    expect(payload(1)).toMatchObject({
      event: '$exception', properties: { auth_stage: 'developer-token', auth_reason: 'timeout' },
    });
    send.mockClear();
    for (const invalid of [
      { ...connection, auth_stage: 'https://private' }, { ...connection, auth_reason: 'raw message' },
      { ...connection, auth_stage: undefined }, { ...connection, auth_activation: 'unknown' }, { ...connection, auth_page: 'private' },
      { ...connection, result: 'success', report_duration: 'under-2s' }, { ...connection, message: 'private' },
      { ...init, auth_reason: 'secret' }, { ...init, issue: 'module-load' }, { ...init, token: 'private' },
    ]) expect((await worker.fetch(post(invalid), env, ctx)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it('limits MusicKit status to known values and credential comparisons to reauthorization', async () => {
    const context = { locale: 'en', ref: 'direct', event: 'connect_result' };
    const failure = {
      ...context, result: 'auth-unavailable', auth_method: 'interactive', auth_stage: 'authorize',
      auth_reason: 'unavailable', auth_status: 'unavailable',
    };
    const success = {
      ...context, result: 'success', report_duration: 'under-2s', auth_method: 'reauth', auth_status: 'authorized',
    };
    for (const input of [
      failure, { ...failure, auth_reason: 'denied', auth_status: 'denied' },
      { ...failure, auth_reason: 'not-allowed', auth_status: 'restricted' },
      { ...failure, auth_reason: 'unknown', auth_status: 'undetermined' },
      { ...success, auth_credential: 'same' }, { ...success, auth_credential: 'different' },
      { ...success, auth_method: 'restored', asset_resume: true },
    ]) {
      expect((await worker.fetch(post(input), env, ctx)).status).toBe(204);
      const { event, ...properties } = input;
      expect(payload(send.mock.calls.length - 1)).toMatchObject({ event, properties });
    }
    send.mockClear();
    for (const invalid of [
      { ...failure, auth_status: 1 }, { ...failure, auth_status: 'cancelled' }, { ...success, auth_status: 'private' },
      { ...failure, auth_credential: 'same' }, { ...success, auth_credential: 'private' },
      { ...success, asset_resume: 'private' },
      { ...success, auth_method: 'restored', auth_credential: 'different' },
      { ...success, auth_method: undefined, auth_credential: 'same' }, { ...success, musicUserToken: 'private' },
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
        issue, ref: 'direct', locale: 'fr', country: 'XX', ...legacy,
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
  expect(payload().properties).toEqual({
    ...unknownPlatform, locale: 'zh-TW', ref: 'x', country: 'XX', $geoip_disable: true, visitor_scope: 'redirect',
  });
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

describe('anonymous browser dimensions', () => {
  const identity = {
    visitor: 'cde175cc-aba8-42a7-9963-033d90d94185',
    session: '01a29340-562e-7b6b-84cd-0b549ab1fbca',
    scope: 'browser',
  };
  const campaign = {
    identity, ref: 'xhs', utm_source: 'xhs', utm_campaign: 'launch26', utm_medium: 'social',
    utm_content: 'post', locale: 'zh', build: 'f0123abcd123',
  };

  it.each([
    ['iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari/604.1', 'Mobile', 'iOS', 'Safari', false],
    ['iPhone; CPU iPhone OS 17_2 like Mac OS X) CriOS/130.0 Mobile Safari/604.1', 'Mobile', 'iOS', 'Chrome', false],
    ['iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', 'Mobile', 'iOS', 'WebView', true],
    ['iPad; CPU OS 16_2 like Mac OS X) Version/16.2 Mobile Safari/604.1', 'Tablet', 'iPadOS', 'Safari', false],
    ['Linux; Android 13; K) Chrome/121.0 Mobile Safari/537.36', 'Mobile', 'Android', 'Chrome', false],
    ['Linux; Android 13; K) Chrome/121.0 Safari/537.36', 'Tablet', 'Android', 'Chrome', false],
    ['Linux; Android 13; K; wv) Chrome/121 Mobile Safari/537 MicroMessenger/8', 'Mobile', 'Android', 'WeChat', true],
    ['Linux; Android 13; K; wv) Chrome/121 Mobile Safari/537', 'Mobile', 'Android', 'WebView', true],
    ['iPhone) AppleWebKit/605 Mobile/12 XiaoHongShu/8.0', 'Mobile', 'iOS', 'Xiaohongshu', true],
    ['Windows NT 10.0) Chrome/120.0 Safari/537.36 Edg/120.0', 'Desktop', 'Windows', 'Microsoft Edge', false],
    ['Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', 'Desktop', 'Mac OS X', 'Safari', false],
    ['X11; Linux x86_64) Firefox/133.0', 'Desktop', 'Linux', 'Firefox', false],
  ] as const)('classifies %s without sending a version or model', async (agent, device, os, browser, embedded) => {
    await worker.fetch(post({ ...campaign, event: 'page_view', entry: 'home' }, {
      'User-Agent': 'Mozilla/5.0 (' + agent,
    }), env, ctx);
    expect(payload().properties).toMatchObject({
      $device_type: device, $os: os, $browser: browser, in_app_browser: embedded,
    });
    expect(JSON.stringify(send.mock.calls)).not.toMatch(/Mozilla|Chrome\/|Safari\/|Firefox\/|Intel Mac|XiaoHongShu\/|MicroMessenger\//);
  });

  it('attaches only the permitted Cloudflare location fields and recognizes desktop-mode iPadOS', async () => {
    const request = post({ ...campaign, event: 'page_view', entry: 'home', ipad: true }, {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/17.3 Safari/605.1.15',
      'CF-IPCity': 'private', 'CF-Timezone': 'private', 'CF-Connecting-IP': '192.0.2.6',
    });
    Object.assign(request, { cf: {
      country: 'CA', region: 'Québec', city: 'Montréal', timezone: 'America/Toronto',
      latitude: 12.345, longitude: 67.891, postalCode: 'private', asOrganization: 'private',
    } });
    await worker.fetch(request, env, ctx);
    const event = payload();
    expect(event.distinct_id).toBe(identity.visitor);
    expect(event.properties).toEqual({
      country: 'CA', region: 'Québec', city: 'Montréal', timezone: 'America/Toronto',
      $os: 'iPadOS', $device_type: 'Tablet', $browser: 'Safari', in_app_browser: false,
      ref: 'xhs', locale: 'zh', entry: 'home', utm_source: 'xhs', utm_campaign: 'launch26',
      utm_content: 'post', utm_medium: 'social', $session_id: identity.session,
      visitor_scope: 'browser', $geoip_disable: true, build: campaign.build,
    });
    expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|latitude|longitude|192\.0\.2\.6|postalCode|Macintosh/);
  });

  it('keeps malformed location data and bots out of the device totals', async () => {
    const request = post({ ...valid, identity }, { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13) Chrome/121 Mobile Googlebot' });
    Object.assign(request, { cf: { country: 'USA', region: null, city: 'url@private.com', timezone: 'http://private/' } });
    await worker.fetch(request, env, ctx);
    expect(payload().properties).toEqual({
      ...unknownPlatform, country: 'XX', source: 'apple-music', ref: 'poster', locale: 'zh',
      visitor_scope: 'browser', $session_id: identity.session, $geoip_disable: true,
    });
  });

  it('uses a single browser and session across actions and paired exceptions, with separate event UUIDs', async () => {
    await worker.fetch(post({ ...campaign, event: 'page_view', entry: 'demo', demo_variant: 'crate' }), env, ctx);
    await worker.fetch(post({
      ...campaign, event: 'poster_export_error', source: 'local', stage: 'render',
      component: 'poster', error_kind: 'TypeError', frames: [['Slide10SharePoster', 1, 600], ['index', 2, 900]],
    }), env, ctx);
    const events = [payload(), payload(1), payload(1, 1)];
    expect(new Set(events.map(e => e.uuid)).size).toBe(3);
    for (const event of events) {
      expect(event.distinct_id).toBe(identity.visitor);
      expect(event.properties.$session_id).toBe(identity.session);
      expect(event.properties).not.toHaveProperty('identity');
      expect(event.properties).not.toHaveProperty('frames');
      expect(event.properties.utm_source).toBe('xhs');
      expect(event.options.process_person_profile).toBe(false);
    }
    expect(events[1].properties).not.toHaveProperty('$exception_list');
    expect(events[2].properties.$exception_list[0].stacktrace.frames).toEqual([
      { platform: 'web:javascript', filename: 'index.js', lineno: 2, colno: 900, in_app: true },
      { platform: 'web:javascript', filename: 'Slide10SharePoster.js', lineno: 1, colno: 600, in_app: true },
    ]);
  });

  it('accepts complete modern events while refusing raw data, spoofed dimensions and invalid numbers', async () => {
    const failure = { event: 'client_error', issue: 'module-load', component: 'report', error_kind: 'TypeError' };
    const connection = {
      event: 'connect_result', result: 'success', authorized: true, auth_method: 'reauth', retry_result: 'succeeded',
      report_duration: '2-5s', report_ms: 2500, auth_ms: 500, fetch_ms: 1950, render_ms: 50,
    };
    const imported = { event: 'import_error', import_mode: 'enrich', file_type: 'zip', reason: 'zip-extract' };
    const api = { event: 'api_error', api_group: 'annual', impact: 'blocking', status: '429' };
    for (const metric of [
      { event: 'chapter_view', chapter: reportScreens.length, source: 'demo', demo_variant: 'singles' },
      { event: 'chapter_view', chapter: 1, source: 'local' }, { event: 'demo_end', demo_variant: 'crate' },
      { event: 'import_success', import_mode: 'standalone', file_type: 'csv' }, connection, imported, api,
      { ...failure, frames: Array(5).fill(['Slide10SharePoster', 9999999, 9999999]) },
    ]) expect((await worker.fetch(post({ ...campaign, ...metric }), env, ctx)).status).toBe(204);
    send.mockClear();
    for (const metric of [
      { identity: { ...identity, visitor: 'private' } }, { identity: { ...identity, scope: 'user' } },
      { identity: { ...identity, session: identity.visitor } }, { identity: { ...identity, user: 'private' } },
      { country: 'CA' }, { city: 'private' }, { timezone: 'Europe/Berlin' }, { $browser: 'Safari' },
      { ipad: 'yes' }, { utm_source: 'example.org' }, { utm_campaign: 'private' }, { utm_content: 'private' },
      { build: 'private' }, { $session_id: 'private' }, { ...failure, frames: [['private.js', 1, 2]] },
      { ...failure, frames: Array(6).fill(['index', 10, 100]) }, { ...failure, frames: [['index', 1, -1]] },
      { ...failure, error_kind: 'private' }, { ...failure, component: 'private' }, { ...failure, stack: 'private' },
      { ...connection, auth_ms: 111 }, { ...connection, render_ms: -50 }, { ...connection, report_ms: 3600050 },
      { ...connection, retry_result: 'private' }, { ...connection, auth_method: 'private' },
      { ...api, api_group: '/v1/me/private' }, { ...api, impact: 'private' }, { ...imported, reason: 'private' },
      { ...imported, file_type: 'private.csv' }, { event: 'chapter_view', source: 'apple-music', chapter: reportScreens.length + 1 },
      { event: 'chapter_view', source: 'local', chapter: 1, demo_variant: 'crate' },
    ]) expect((await worker.fetch(post({ ...campaign, event: 'landing_view', ...metric }), env, ctx)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
});

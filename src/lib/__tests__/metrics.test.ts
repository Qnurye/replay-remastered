import { afterEach, describe, expect, it, vi } from 'vitest';
import { count, startVisit } from '../count';
import { fetchMusicSummaries } from '../api/apple-music';
import { authorizeAppleMusic, clearInMemoryMusicTokens, musicKitFailure, prepareMusicKit } from '../api/musickit';
import { loadDemoScenario } from '../demo/datasets';
import { apiFailure, beginConnection, connectionFailures, referralFor, reportCounter, reportResult, type Metric } from '../metrics';
import { linkedSample, SITE_ORIGIN } from '../season';

afterEach(() => {
  clearInMemoryMusicTokens();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ['?demo=crate', 'curator-2026'],
  ['?demo=classical', 'classical-archivist'],
  ['?demo=singles', 'singles-chaser'],
  ['?demo=oldies', 'catalog-favorites'],
  ['?demo=crate&demo=classical', undefined],
  ['?demo=edge-auth-error', undefined],
  ['?demo=constructor', undefined],
  ['?demo=', undefined],
  ['', undefined],
])('recognizes only explicit public samples in %s', (query, scenario) => {
  expect(linkedSample(query!)).toBe(scenario);
});

it.each([
  ['', 'direct'], ['https://t.co/private', 'x'], ['https://mobile.twitter.com/', 'x'],
  ['https://news.ycombinator.com/item?id=13', 'hn'], ['https://web.okjike.com/a', 'jike'],
  ['https://bonjour.bio/private', 'bonjour'], ['https://x.appinn.com/', 'appinn'], ['https://meta.appinn.net/t/123', 'appinn'],
  ['https://www.v2ex.com/t/123', 'v2ex'], ['https://x.com.example.org/', 'other'],
  ['https://notgithub.com', 'other'], ['https://example.com/github.com', 'other'], ['invalid', 'other'],
])('reduces %s to a source category', (value, expected) => {
  expect(referralFor(value)).toBe(expected);
});

it.each([
  [0, 'under-2s'], [1999, 'under-2s'], [2000, '2-5s'], [5000, '5-10s'], [10000, '10-30s'], [30000, '30s-plus'],
] as const)('keeps demo context and sends both the existing duration bucket and rounded milliseconds at %i ms', (elapsed, bucket) => {
  const send = vi.fn();
  vi.spyOn(performance, 'now').mockReturnValueOnce(80).mockReturnValueOnce(80 + elapsed);
  const { finish } = beginConnection(send, 'classical');
  finish('success');
  finish('network');
  expect(send.mock.calls).toEqual([
    [{ event: 'connect_click', demo_variant: 'classical' }],
    [{ event: 'connect_result', result: 'success', demo_variant: 'classical', report_duration: bucket, report_ms: Math.round(elapsed / 50) * 50, authorized: false }],
  ]);
});

it.each(connectionFailures)('finishes %s once, without a success bucket or a stale sample', result => {
  const send = vi.fn();
  const { finish } = beginConnection(send);
  finish(result);
  finish('success');
  expect(send.mock.calls).toEqual([[{ event: 'connect_click' }], [{ event: 'connect_result', result, report_ms: expect.any(Number), authorized: false }]]);
});

it.each([
  ['no-developer-token: HTTP 503', 'no-developer-token'],
  ['auth-unavailable: user denied permission', 'auth-unavailable'],
  ['auth-cancelled: user closed window', 'auth-cancelled'],
  ['Popup blocked', 'popup-blocked'],
  ['MusicKit configuration failed', 'auth-unavailable'],
  ['Failed to fetch', 'network'],
])('reduces %s to the same connection result used by the UI', (message, expected) => {
  expect(musicKitFailure(new Error(message))).toBe(expected);
});

it('counts first views and B-side switches only once per current, nonempty personal report', () => {
  const sample = loadDemoScenario('curator-2026');
  if (sample.kind !== 'dataset') throw new Error('Missing fixture');
  const send = vi.fn();
  const live = { ...sample.dataset, source: 'apple-music' } as const;
  expect(reportResult({ ...live, songs: [] })).toBe('empty');
  expect(reportResult({ ...live, year: 2024 })).toBe('outdated-year');
  expect(reportResult({ ...live, songs: live.songs.slice(0, 1) })).toBe('success');
  for (const dataset of [sample.dataset, { ...live, year: 2024 }, { ...live, songs: [] }]) {
    const record = reportCounter(dataset, send);
    record('report_ready');
    record('report_end');
    record('poster_flip');
    record('poster_save');
    record('poster_share');
  }
  expect(send).not.toHaveBeenCalled();
  for (const source of ['apple-music', 'local'] as const) {
    const record = reportCounter({ ...live, source }, send);
    record('report_ready');
    record('report_ready');
    record('report_end');
    record('poster_flip');
    record('report_end');
    record('poster_flip');
    record('poster_save');
    record('poster_save');
    record('poster_share');
    record({ event: 'poster_export_error', stage: 'share' });
    expect(send.mock.calls.map(([metric]) => metric)).toEqual(
      [
        ...['report_ready', 'report_end', 'poster_flip', 'poster_save', 'poster_save', 'poster_share'].map(event => ({ event, source })),
        { event: 'poster_export_error', stage: 'share', source },
      ],
    );
    send.mockClear();
  }
  const demo = reportCounter(sample.dataset, send, 'crate');
  const exportFields = { intent: 'save', export_id: crypto.randomUUID(), screen: 'color-ribbon', surface: 'chapter' } as const;
  demo({ event: 'poster_intent', ...exportFields });
  demo({ event: 'poster_result', ...exportFields, outcome: 'web-share' });
  demo({ event: 'poster_export_error', stage: 'render', error_origin: 'site-chunk' });
  expect(send.mock.calls).toEqual([[{ event: 'client_error', issue: 'poster-render', error_origin: 'site-chunk' }]]);
});

function browser(origin = SITE_ORIGIN, hash = '') {
  vi.stubGlobal('window', { location: { origin, hash } });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('document', { referrer: 'https://github.com/private/album?key=private' });
  vi.stubGlobal('location', { pathname: '/', search: '' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  startVisit();
}

const pageContext = {
  locale: 'zh', ref: 'github', ref_method: 'referrer', referrer_domain: 'github.com', page_id: expect.any(String),
  identity: { visitor: expect.any(String), session: expect.any(String), scope: 'page' },
  build: process.env.GITHUB_SHA?.match(/^[a-f0-9]{12}/)?.[0],
};

describe('browser counters', () => {
  it('reports each startup issue once per page across preloads and retries, preserving separate export failures', () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    browser();
    for (const issue of ['module-load', 'musickit-init', 'poster-share'] as const) {
      count({ event: 'client_error', issue });
      count({ event: 'client_error', issue });
    }
    startVisit();
    count({ event: 'client_error', issue: 'module-load' });
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(init.body).issue)).toEqual([
      'module-load', 'musickit-init', 'poster-share', 'poster-share', 'module-load',
    ]);
  });

  it('stays silent without opt-in, on previews, or with privacy signals', () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetch);
    const event: Metric = { event: 'connect_click' };
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'false');
    browser();
    count(event);
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    browser('https://preview.workers.dev');
    count(event);
    browser();
    vi.stubGlobal('navigator', { doNotTrack: '1' });
    count(event);
    vi.stubGlobal('navigator', { globalPrivacyControl: true });
    count(event);
    count({ event: 'client_error', issue: 'module-load' });
    beginConnection(count, 'crate').finish('success');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('counts a shared MusicKit initialization failure once without treating denied access as a fault', async () => {
    const requests: object[] = [];
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    browser();
    const configure = vi.fn()
      .mockRejectedValueOnce(new Error('private path and credentials'))
      .mockResolvedValue({ authorize: async () => { throw new Error('access denied'); } });
    Object.assign(window, { MusicKit: { configure } });
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url === '/token') return Response.json({ token: 'private-developer-token' });
      requests.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    });
    const attempts = await Promise.allSettled([prepareMusicKit('/token'), authorizeAppleMusic('/token')]);
    expect(attempts.map(item => item.status)).toEqual(['rejected', 'rejected']);
    expect(configure).toHaveBeenCalledOnce();
    await expect(authorizeAppleMusic('/token')).rejects.toThrow('denied');
    expect(requests).toEqual([{
      event: 'client_error', issue: 'musickit-init', ...pageContext,
      auth_stage: 'sdk-configure', auth_reason: 'unknown',
      component: 'musickit', error_kind: 'Error', error_origin: 'external-script',
    }]);
  });

  it('keeps only the coarse referral, omits credentials and survives a blocked endpoint', () => {
    const fetch = vi.fn().mockRejectedValue(new Error('blocked'));
    vi.stubGlobal('fetch', fetch);
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    browser();
    count({ event: 'demo_start' });
    expect(fetch).toHaveBeenCalledWith('/c', expect.objectContaining({
      method: 'POST', credentials: 'omit', mode: 'same-origin', referrerPolicy: 'origin', redirect: 'error', keepalive: true,
    }));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ event: 'demo_start', ...pageContext });
    browser(SITE_ORIGIN, '#26');
    count({ event: 'connect_click' });
    expect(history.replaceState).toHaveBeenCalledWith(undefined, '', '/');
    expect(JSON.parse(fetch.mock.calls[1][1].body).ref).toBe('poster');
  });

  it('never includes API error text or MusicKit credentials', async () => {
    const requests: object[] = [];
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    browser();
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url === '/c') {
        requests.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      }
      return Response.json({ errors: [{ detail: 'sensitive detail' }] }, { status: 429 });
    });
    await expect(fetchMusicSummaries({ developerToken: 'dev', musicUserToken: 'user', storefront: 'us' }))
      .rejects.toMatchObject({ status: 429 });
    expect(requests).toEqual([{
      event: 'api_error', status: '429', api_group: 'annual', impact: 'blocking', ...pageContext,
    }]);
    expect([400, 401, 403, 404, 429, 500, 504, 600].map(apiFailure))
      .toEqual([undefined, '401', '403', undefined, '429', '5xx', '5xx', undefined]);
  });
});

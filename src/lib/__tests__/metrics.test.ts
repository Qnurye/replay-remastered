import { afterEach, describe, expect, it, vi } from 'vitest';
import { count, startVisit } from '../count';
import { fetchMusicSummaries } from '../api/apple-music';
import { loadDemoScenario } from '../demo/datasets';
import { apiFailure, referralFor, reportCounter, type Metric } from '../metrics';
import { linkedSample, SITE_ORIGIN } from '../season';
import { calendarReminder } from '../reminder';
import { LOCALE_LIST } from '../i18n';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ['?demo=crate', 'curator-2026'],
  ['?demo=classical', 'classical-archivist'],
  ['?demo=singles', 'singles-chaser'],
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
  ['https://www.v2ex.com/t/123', 'v2ex'], ['https://x.com.example.org/', 'other'],
  ['https://notgithub.com', 'other'], ['https://example.com/github.com', 'other'], ['invalid', 'other'],
])('reduces %s to a source category', (value, expected) => {
  expect(referralFor(value)).toBe(expected);
});

it('counts arrival at the poster once per current, nonempty personal report', () => {
  const sample = loadDemoScenario('curator-2026');
  if (sample.kind !== 'dataset') throw new Error('Missing fixture');
  const send = vi.fn();
  const live = { ...sample.dataset, source: 'apple-music' } as const;
  for (const dataset of [sample.dataset, { ...live, year: 2024 }, { ...live, songs: [] }]) {
    const record = reportCounter(dataset, send);
    record('report_ready');
    record('report_end');
    record('poster_save');
    record('poster_share');
  }
  expect(send).not.toHaveBeenCalled();
  for (const source of ['apple-music', 'local'] as const) {
    const record = reportCounter({ ...live, source }, send);
    record('report_ready');
    record('report_end');
    record('report_end');
    record('poster_save');
    record('poster_share');
    record('remind');
    expect(send.mock.calls.map(([metric]) => metric)).toEqual(
      ['report_ready', 'report_end', 'poster_save', 'poster_share', 'remind'].map(event => ({ event, source })),
    );
    send.mockClear();
  }
});

function browser(origin = SITE_ORIGIN, hash = '') {
  vi.stubGlobal('window', { location: { origin, hash } });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('document', { referrer: 'https://github.com/private/album?key=private' });
  vi.stubGlobal('location', { pathname: '/', search: '' });
  vi.stubGlobal('history', { replaceState: vi.fn() });
  startVisit();
}

describe('browser counters', () => {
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
    expect(fetch).not.toHaveBeenCalled();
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
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ event: 'demo_start', locale: 'zh', ref: 'github' });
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
    expect(requests).toEqual([{ event: 'api_error', status: '429', locale: 'zh', ref: 'github' }]);
    expect([400, 401, 403, 404, 429, 500, 504, 600].map(apiFailure))
      .toEqual([undefined, '401', '403', undefined, '429', '5xx', '5xx', undefined]);
  });
});

it('writes a local 09:00 calendar event with CRLF folding, no personal data, and one stable event UID', () => {
  for (const { value } of LOCALE_LIST) {
    const text = calendarReminder(value, new Date('2026-12-19T16:00:00Z'));
    expect(text).toContain('DTSTAMP:20261219T160000Z\r\n');
    expect(text).toContain('DTSTART:20271201T090000\r\nDTEND:20271201T091500\r\n');
    expect(text).toContain('UID:replay-2027@replay.qnury.es');
    expect(text).toContain('DESCRIPTION:https://replay.qnury.es/\r\n');
    expect(text).toContain('BEGIN:VALARM\r\nTRIGGER:PT0S');
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(text.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
    if (value === 'en') expect(text).toContain('Replay\\, Rewritten');
  }
});

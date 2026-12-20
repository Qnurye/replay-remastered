import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { count, countPage, startVisit } from '../count';
import { counterSchema } from '../counter-schema';
import { attribution } from '../metrics';
import { interactions, startInteractions } from '../interactions';
import { SITE_ORIGIN } from '../season';
import { forgetVisitor, visitIdentity } from '../visitor';

const minute = 60000;
const day = 1440 * minute;
const key = 'replay-rewritten:visitor:v1';
const start = Date.UTC(2026, 11, 20, 10);
const stored = new Map<string, string>();
const storage = {
  getItem: (id: string) => stored.get(id) ?? null,
  setItem: (id: string, value: string) => stored.set(id, value),
  removeItem: (id: string) => stored.delete(id),
};
const send = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  vi.stubGlobal('window', { localStorage: storage, location: { origin: SITE_ORIGIN, hash: '' } });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('location', { pathname: '/', search: '' });
  vi.stubGlobal('document', { referrer: 'https://github.com/private' });
  vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
  vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
  send.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  startVisit();
});

afterEach(() => {
  forgetVisitor();
  stored.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function sent(index: number) {
  return counterSchema.parse(JSON.parse(String(send.mock.calls[index][1]?.body)));
}

describe('browser interaction lifecycle', () => {
  it('ignores focus changes between elements and sends the remaining events on window blur', () => {
    const win = Object.assign(new EventTarget(), { location: window.location, localStorage: storage });
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    const listen = vi.spyOn(win, 'addEventListener');
    const stop = startInteractions();
    try {
      const timeline = interactions()!;
      timeline.screen({ screen: 'release-era' });
      timeline.tab('release-era', 'a', 'b', 'tap', 'switch');
      vi.advanceTimersByTime(80);
      expect(listen.mock.calls.find(([name]) => name === 'blur')?.[2]).not.toHaveProperty('capture', true);
      win.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(800);
      win.dispatchEvent(new Event('focus'));
      timeline.tab('release-era', 'b', 'a', 'tap', 'switch');
      win.dispatchEvent(new Event('pagehide'));
      expect(sent(0)).toMatchObject({ event: 'interaction_batch', items: [
        { event: 'screen_view' }, { event: 'tab_exposure' }, { event: 'tab_interaction' },
        { event: 'screen_dwell', active_ms: 80, visible_ms: 80, end_reason: 'hidden' },
      ] });
      expect(sent(1)).toMatchObject({ items: [{ event: 'tab_interaction', backtrack: false, view_no: 1 }] });
    } finally {
      stop?.();
    }
    expect(interactions()).toBeUndefined();
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('skips the collector for %o', preferences => {
    vi.stubGlobal('navigator', preferences);
    stored.set(key, 'old');
    expect(startInteractions()).toBeUndefined();
    expect(interactions()).toBeUndefined();
    expect(stored.has(key)).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('visitor and session lifetime', () => {
  it('counts entries once and reuses only the analytics identity on reload', () => {
    stored.set('replay-rewritten:apple-music-session:v1', 'private-account');
    countPage();
    count({ event: 'connect_click' });
    startVisit();
    countPage('singles');
    expect(sent(0)).toMatchObject({ event: 'page_view', entry: 'home', ref: 'github' });
    expect(sent(1).identity).toEqual(sent(0).identity);
    expect(sent(2)).toMatchObject({ event: 'page_view', entry: 'demo', demo_variant: 'singles', identity: sent(0).identity });
    expect(sent(0).identity?.scope).toBe('browser');
    expect(Number.parseInt(sent(0).identity!.session.slice(0, 13).replace('-', ''), 16)).toBe(start);
    expect(JSON.stringify(send.mock.calls)).not.toContain('private');
    expect(stored.get(key)).not.toContain('private');
    stored.delete(key);
    expect(visitIdentity().visitor).not.toBe(sent(0).identity?.visitor);
  });

  it('rotates a session at 30 minutes of inactivity and the visitor after a fixed 30 days', () => {
    const original = visitIdentity();
    vi.setSystemTime(start + 29 * minute);
    expect(visitIdentity()).toEqual(original);
    vi.setSystemTime(start + 59 * minute);
    const returning = visitIdentity();
    expect(returning.visitor).toBe(original.visitor);
    expect(returning.session).not.toBe(original.session);
    vi.setSystemTime(start + 30 * day - 1);
    const before = visitIdentity();
    expect(before.visitor).toBe(original.visitor);
    vi.setSystemTime(start + 30 * day);
    const after = visitIdentity();
    expect(after.visitor).not.toBe(before.visitor);
    expect(after.session).not.toBe(before.session);
  });

  it('starts a new session after 24 hours even if the browser stays active', () => {
    const first = visitIdentity();
    for (let elapsed = 20 * minute; elapsed < day; elapsed += 20 * minute) {
      vi.setSystemTime(start + elapsed);
      expect(visitIdentity()).toEqual(first);
    }
    vi.setSystemTime(start + day);
    expect(visitIdentity().session).not.toBe(first.session);
  });

  it.each(['{', 'null', '["private"]', '{"visitor":"private","created":0}'])('replaces invalid storage %s', raw => {
    stored.set(key, raw);
    countPage();
    expect(sent(0).identity?.scope).toBe('browser');
    expect(JSON.stringify(sent(0))).not.toContain('private');
  });

  it('keeps a page-scoped identity if storage access is blocked', () => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
    countPage();
    count({ event: 'landing_view' });
    expect(sent(0).identity?.scope).toBe('page');
    expect(sent(1).identity).toEqual(sent(0).identity);
    expect(stored.size).toBe(0);
  });

  it('uses one fallback identity even when storage contains an expired entry and is read-only', () => {
    const expired = visitIdentity();
    vi.setSystemTime(start + 31 * day);
    const write = vi.spyOn(storage, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const fallback = visitIdentity();
    expect(fallback.visitor).not.toBe(expired.visitor);
    expect(fallback.scope).toBe('page');
    expect(visitIdentity()).toEqual(fallback);
    expect(write).toHaveBeenCalledOnce();
  });

  it.each([{ doNotTrack: '1' }, { globalPrivacyControl: true }])('clears the visitor on opt-out %o', signal => {
    countPage();
    expect(stored.has(key)).toBe(true);
    vi.stubGlobal('navigator', signal);
    count({ event: 'connect_click' });
    expect(stored.has(key)).toBe(false);
    expect(send).toHaveBeenCalledOnce();
    vi.stubGlobal('navigator', {});
    countPage();
    expect(sent(1).identity?.visitor).not.toBe(sent(0).identity?.visitor);
  });

  it('never creates an identity on previews or when disabled', () => {
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'false');
    countPage();
    vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
    vi.stubGlobal('window', { localStorage: storage, location: { origin: 'https://preview.example' } });
    countPage();
    expect(send).not.toHaveBeenCalled();
    expect(stored.size).toBe(0);
  });

  it('treats analytics failures as non-blocking', () => {
    vi.stubGlobal('crypto', {});
    expect(() => countPage()).not.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('campaign attribution', () => {
  it('keeps only approved campaign tags and a coarse iPad hint', () => {
    location.search = '?utm_source=XHS&utm_campaign=launch26&utm_content=post&utm_medium=social&other=private';
    vi.stubGlobal('navigator', { userAgent: 'Macintosh private', maxTouchPoints: 5 });
    startVisit();
    countPage();
    count({ event: 'import_start', file_type: 'zip', import_mode: 'standalone' });
    for (const item of [sent(0), sent(1)]) {
      expect(item).toMatchObject({
        ref: 'xhs', utm_source: 'xhs', utm_medium: 'social', utm_campaign: 'launch26', utm_content: 'post', ipad: true,
      });
      expect(JSON.stringify(item)).not.toMatch(/private|Macintosh|maxTouchPoints/);
    }
  });

  it('ignores duplicate or unapproved values and gives the poster entry priority', () => {
    expect(JSON.stringify(attribution('?utm_source=hn&utm_source=x&utm_campaign=private&utm_content=ab%40cd.com', 'https://v2ex.com/t/123', false)))
      .toBe('{"ref":"v2ex"}');
    window.location.hash = '#26';
    location.search = '?utm_source=x';
    startVisit();
    countPage();
    expect(sent(0)).toMatchObject({ event: 'page_view', ref: 'poster', entry: 'poster' });
    expect(sent(0)).not.toHaveProperty('utm_source');
    expect(history.replaceState).toHaveBeenCalledOnce();
  });
});

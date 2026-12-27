import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canCount, count, countPage, startVisit } from '../count';
import { discardDeliveries, startDelivery } from '../counter-delivery';
import { counterSchema } from '../counter-schema';
import { beginConnection } from '../metrics';
import { SITE_ORIGIN } from '../season';
import { forgetVisitor } from '../visitor';
import { collectVitals, startErrorTracking, startWebSignals } from '../web-signals';

function store() {
  const values = new Map<string, string>();
  return {
    values, getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const send = vi.fn<typeof fetch>();
const local = store();
const session = store();
const browser = { onLine: true, doNotTrack: '0', globalPrivacyControl: false, userAgent: '' };
const pending = 'replay-rewritten:pending:v1';
const visitor = 'replay-rewritten:visitor:v1';
let doc: EventTarget & { hidden: boolean; referrer: string };

function bodies() {
  return send.mock.calls.map(([, options]) => counterSchema.parse(JSON.parse(String(options?.body))));
}

beforeEach(() => {
  vi.useFakeTimers();
  doc = Object.assign(new EventTarget(), { hidden: false, referrer: '' });
  Object.assign(browser, { onLine: true, doNotTrack: '0', globalPrivacyControl: false, userAgent: '' });
  const location = { origin: SITE_ORIGIN, hash: '', pathname: '/', search: '' };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location, localStorage: local, sessionStorage: session }));
  vi.stubGlobal('location', location);
  vi.stubGlobal('navigator', browser);
  vi.stubGlobal('fetch', send);
  vi.stubEnv('VITE_ENABLE_COUNTERS', 'true');
  send.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  startVisit();
});

afterEach(() => {
  discardDeliveries();
  forgetVisitor();
  local.values.clear();
  session.values.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('attribution', () => {
  it('keeps the channel of a shared link separate from the current source for this page only', () => {
    location.pathname = '/am/';
    browser.userAgent = 'MicroMessenger/8';
    startVisit();
    countPage();
    count({ event: 'report_ready', source: 'apple-music' });
    browser.userAgent = '';
    location.pathname = '/am';
    startVisit();
    countPage();
    location.pathname = '/';
    startVisit();
    countPage();
    const [visit, report, reopened, home] = bodies();
    for (const event of [visit, report]) {
      expect(event).toMatchObject({ ref: 'wechat', ref_method: 'in-app', link_code: 'am' });
    }
    expect(reopened).toMatchObject({ ref: 'direct', link_code: 'am', last_touch: { ref: 'wechat' } });
    expect(home).not.toHaveProperty('link_code');
    expect(local.getItem(visitor)).not.toContain('link_code');
  });

  it.each(['/AM', '/am/private', '/%61m', '/26', '/constructor', '/__proto__'])('does not tag %s or allow query overrides', path => {
    location.pathname = path;
    location.search = '?link_code=am&link_channel=threads';
    startVisit();
    countPage();
    expect(bodies()[0]).not.toHaveProperty('link_code');
  });

  it('retains only allowlisted first and latest known touches over a direct visit and expires both with the visitor', () => {
    doc.referrer = 'https://sub.github.com/private?secret';
    startVisit();
    countPage();
    doc.referrer = '';
    location.search = '?utm_source=rednote&utm_medium=social&utm_campaign=launch26&utm_content=private';
    startVisit();
    countPage();
    location.search = '';
    startVisit();
    countPage();
    expect(bodies()[0]).toMatchObject({ ref: 'github', referrer_domain: 'github.com', ref_method: 'referrer' });
    expect(bodies()[1]).toMatchObject({ ref_method: 'utm', utm_source: 'xhs' });
    expect(bodies()[2]).toMatchObject({
      ref: 'direct', first_touch: { ref: 'github' },
      last_touch: { ref: 'xhs', utm_source: 'xhs', utm_medium: 'social', utm_campaign: 'launch26' },
    });
    expect(JSON.stringify([...local.values, ...bodies()])).not.toMatch(/private|secret|sub\.github/);
    vi.setSystemTime(Date.now() + 30 * 86400000);
    startVisit();
    countPage();
    expect(bodies()[3].first_touch).toEqual({ ref: 'direct' });
    expect(bodies()[3].last_touch).toBeUndefined();
  });

  it('distinguishes an in-app hint from explicit link attribution and refuses spoofed referrer domains', () => {
    browser.userAgent = 'secret MicroMessenger/8';
    startVisit();
    countPage();
    location.search = '?ref=v2ex';
    doc.referrer = 'https://github.com.example.com/secret';
    startVisit();
    countPage();
    expect(bodies()[0]).toMatchObject({ ref: 'wechat', ref_method: 'in-app' });
    expect(bodies()[1]).toMatchObject({ ref: 'v2ex', ref_method: 'link' });
    expect(bodies()[1].referrer_domain).toBeUndefined();
    const saved = JSON.parse(local.getItem(visitor)!);
    saved.first = { ref: 'wechat', url: 'secret', utm_source: 'private' };
    saved.last = { ref: 'secret' };
    local.setItem(visitor, JSON.stringify(saved));
    count({ event: 'landing_view' });
    expect(JSON.stringify(bodies())).not.toMatch(/secret|private|MicroMessenger/);
  });
});

describe('browser delivery', () => {
  it('preserves the timestamp and id across a transient failure but never retries a validation rejection', async () => {
    send.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '2' } }))
      .mockResolvedValueOnce(new Response(null, { status: 400 }));
    countPage();
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).toHaveBeenCalledTimes(2);
    expect(session.getItem(pending)).toBeTruthy();
    await vi.advanceTimersByTimeAsync(1400);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10000);
    expect(send).toHaveBeenCalledTimes(3);
    for (const [, options] of send.mock.calls) {
      expect(options?.headers).toEqual(send.mock.calls[0][1]?.headers);
      expect(options?.body).toEqual(send.mock.calls[0][1]?.body);
    }
    expect(session.getItem(pending)).toBeNull();
  });

  it('resumes only recent valid deliveries for the current browser after reload', async () => {
    countPage();
    await vi.advanceTimersByTimeAsync(0);
    const body = bodies()[0];
    const record = { id: crypto.randomUUID(), time: Date.now(), body, attempt: 1 };
    const invalid = [
      { ...record, id: crypto.randomUUID(), time: Date.now() - 300000 },
      { ...record, id: crypto.randomUUID(), body: { ...body, raw: 'private' } },
      { ...record, id: crypto.randomUUID(), body: { ...body, identity: { ...body.identity, visitor: crypto.randomUUID() } } },
      { ...record, id: crypto.randomUUID(), body: { ...body, identity: { ...body.identity, scope: 'page' } } },
      { ...record, id: 'private' },
    ];
    session.setItem(pending, JSON.stringify([...invalid, record]));
    const stop = startDelivery(canCount);
    await vi.dynamicImportSettled();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][1]?.headers).toMatchObject({ 'X-Replay-Delivery': record.id });
    expect(session.getItem(pending)).toBeNull();
    stop?.();
  });

  it('preserves queued data when a new page starts offline and honors the restored backoff', async () => {
    countPage();
    await vi.advanceTimersByTimeAsync(0);
    const record = { id: crypto.randomUUID(), time: Date.now(), body: bodies()[0], attempt: 1, retryAt: Date.now() + 3000 };
    session.setItem(pending, JSON.stringify([record]));
    browser.onLine = false;
    startVisit();
    const stop = startWebSignals();
    countPage();
    await vi.dynamicImportSettled();
    expect(JSON.parse(session.getItem(pending)!)).toHaveLength(2);
    browser.onLine = true;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(2999);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(send.mock.calls[2][1]?.headers).toMatchObject({ 'X-Replay-Delivery': record.id });
    expect(bodies()[2].page_id).toBe(record.body.page_id);
    expect(bodies()[1].page_id).not.toBe(record.body.page_id);
    expect(session.getItem(pending)).toBeNull();
    stop?.();
  });

  it('limits repeated failures and never persists a visitor restricted to one page', async () => {
    vi.spyOn(local, 'setItem').mockImplementation(() => { throw Error('blocked'); });
    send.mockRejectedValue(new TypeError('offline'));
    countPage();
    await vi.advanceTimersByTimeAsync(1);
    expect(bodies()[0].identity?.scope).toBe('page');
    expect(session.getItem(pending)).toBeNull();
    await vi.advanceTimersByTimeAsync(300000);
    expect(send).toHaveBeenCalledTimes(4);
    expect(session.getItem(pending)).toBeNull();
  });

  it('bounds offline storage, resumes on network recovery and expires stale requests', async () => {
    const stop = startDelivery(canCount);
    browser.onLine = false;
    for (let i = 0; i < 40; i++) countPage();
    expect(JSON.parse(session.getItem(pending)!)).toHaveLength(32);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300000);
    expect(session.getItem(pending)).toBeNull();
    countPage();
    browser.onLine = true;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledOnce();
    expect(session.getItem(pending)).toBeNull();
    stop?.();
  });

  it.each(['doNotTrack', 'globalPrivacyControl'])('drops pending and stored data when %s becomes active', async signal => {
    const stop = startDelivery(canCount);
    browser.onLine = false;
    countPage();
    expect(session.getItem(pending)).toBeTruthy();
    if (signal === 'doNotTrack') browser.doNotTrack = '1';
    else browser.globalPrivacyControl = true;
    browser.onLine = true;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(20000);
    expect(send).not.toHaveBeenCalled();
    expect(session.getItem(pending)).toBeNull();
    expect(local.getItem(visitor)).toBeNull();
    stop?.();
  });
});

it('tracks connection phases, focus and stalls without fabricating an outcome or another click', async () => {
  countPage();
  const connection = beginConnection(count, 'crate');
  connection.onAuthMethod('interactive');
  await connection.measure('auth_ms', async () => {
    window.dispatchEvent(new Event('blur'));
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(15001);
    expect(bodies().some(item => item.event === 'connect_result')).toBe(false);
    doc.hidden = false;
    doc.dispatchEvent(new Event('visibilitychange'));
  });
  await connection.measure('fetch_ms', async () => true);
  await connection.measure('render_ms', async () => true);
  connection.finish('success');
  window.dispatchEvent(new Event('blur'));
  await vi.advanceTimersByTimeAsync(20000);
  const sequence = bodies().slice(1);
  expect(sequence.map(item => item.event === 'connect_progress' ? item.phase + '-' + item.step : item.event)).toEqual([
    'connect_click', 'opening-start', 'auth-phase', 'auth-blur', 'auth-hidden', 'auth-pending', 'auth-visible',
    'fetch-phase', 'render-phase', 'connect_result',
  ]);
  expect(new Set(sequence.map(item => 'attempt_id' in item && item.attempt_id)).size).toBe(1);
  const resumed = beginConnection(count, undefined, 'resume');
  resumed.finish('network');
  expect(bodies().filter(item => item.event === 'connect_click')).toHaveLength(1);
  expect(bodies().at(-1)).toMatchObject({ asset_resume: true });
  const interrupted = beginConnection(count, undefined, 'render-resume');
  interrupted.onAuthMethod('restored');
  interrupted.finish('success');
  expect(bodies().at(-2)).toMatchObject({ event: 'connect_progress', trigger: 'render-resume', step: 'start' });
  expect(bodies().at(-1)).toMatchObject({ event: 'connect_result', auth_method: 'restored', render_resume: true });
  expect(bodies().at(-1)).not.toHaveProperty('asset_resume');
  expect(bodies().filter(item => item.event === 'connect_click')).toHaveLength(1);
});

it('measures foreground time and sends only one pageleave even on multiple hide events', () => {
  countPage();
  const stop = startWebSignals();
  vi.advanceTimersByTime(1200);
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(3000);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(300);
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('pagehide'));
  stop?.();
  expect(bodies()).toHaveLength(2);
  expect(bodies()[1]).toMatchObject({ page_id: bodies()[0].page_id, event: 'page_leave', duration_ms: 4500, visible_ms: 1500 });
});

it('collects only bounded metric values, including zero CLS, without entries or selectors', () => {
  const report = vi.fn();
  const vitals = collectVitals(report);
  const metric = { name: 'INP' as const, value: 210.7, entries: [{ url: 'private' }] };
  vitals.add(metric);
  vitals.add({ name: 'CLS', value: 0 });
  vitals.add({ name: 'TTFB', value: -1 });
  vitals.add({ name: 'LCP', value: Infinity });
  vi.advanceTimersByTime(5000);
  vitals.flush();
  expect(report.mock.calls).toEqual([[{ INP: 211, CLS: 0 }]]);
});

it('keeps failures with different missing locations apart after a resize loop', () => {
  const stop = startErrorTracking();
  const chunk = SITE_ORIGIN + '/assets/ribbon.worker-ABCD1234.js';
  for (const caught of [
    { message: 'ResizeObserver loop completed with undelivered notifications.', filename: SITE_ORIGIN + '/', lineno: 0, colno: 0 },
    { message: 'ResizeObserver loop completed with undelivered notifications.', filename: SITE_ORIGIN + '/', lineno: 0, colno: 0 },
    { message: 'Script error.', filename: '', lineno: 0, colno: 0 },
    { message: 'TypeError: private', filename: chunk, lineno: 132, colno: 50 },
  ]) window.dispatchEvent(Object.assign(new Event('error'), { error: null, ...caught }));
  stop?.();
  expect(bodies()).toMatchObject([
    { issue: 'uncaught', error_kind: 'Unknown', error_origin: 'resize-observer' },
    { issue: 'uncaught', error_kind: 'Unknown', error_origin: 'masked-script' },
    { issue: 'uncaught', error_kind: 'TypeError', frames: [['ribbon.worker', 132, 50]] },
  ]);
  expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|undelivered|Script error/);
});

it('sanitizes uncaught exceptions and promise rejections and bounds duplicates', () => {
  const stop = startErrorTracking();
  const error = new TypeError('private credentials');
  error.stack = 'name@' + SITE_ORIGIN + '/assets/index-ABCD1234.js:1:75';
  for (let i = 0; i < 14; i++) window.dispatchEvent(Object.assign(new Event('error'), { error }));
  window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'private' }));
  stop?.();
  window.dispatchEvent(Object.assign(new Event('error'), { error: new Error('private') }));
  expect(bodies()).toMatchObject([
    { event: 'client_error', issue: 'uncaught', error_kind: 'TypeError', frames: [['index', 1, 75]] },
    { event: 'client_error', issue: 'unhandled-rejection', error_kind: 'Unknown' },
  ]);
  expect(JSON.stringify(send.mock.calls)).not.toContain('private');
});

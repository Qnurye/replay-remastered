import { getEventListeners } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModuleLoader, prepareLiveReport } from '../preload';

describe('prepareLiveReport', () => {
  it('bounds a stuck report import only after the user finishes signing in', async () => {
    vi.useFakeTimers();
    try {
      let allow!: () => void;
      const authorization = new Promise<void>(resolve => { allow = resolve; });
      const failed = vi.fn();
      const ready = prepareLiveReport(authorization, Promise.resolve({}), new Promise<void>(() => {})).catch(failed);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(failed).not.toHaveBeenCalled();
      allow();
      await vi.advanceTimersByTimeAsync(14_999);
      expect(failed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await ready;
      expect(failed).toHaveBeenCalledWith(expect.objectContaining({
        component: 'report', cause: expect.objectContaining({ name: 'TimeoutError' }),
      }));
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for authorization before reporting a failed module', async () => {
    let allow!: () => void;
    const authorization = new Promise<void>(resolve => { allow = resolve; });
    const cause = new TypeError('Importing a module script failed.');
    const failed = vi.fn();
    const ready = prepareLiveReport(authorization, Promise.reject(cause), Promise.resolve()).catch(failed);
    await new Promise(resolve => setImmediate(resolve));
    expect(failed).not.toHaveBeenCalled();
    allow();
    await ready;
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ cause, component: 'apple-api' }));
  });

  it('preserves a rejected authorization even if an import also failed', async () => {
    const denied = new Error('Unauthorized');
    await expect(prepareLiveReport(Promise.reject(denied), Promise.resolve({}), Promise.reject(new TypeError())))
      .rejects.toBe(denied);
  });

  it('distinguishes the report module from the API client and the authorization', async () => {
    const cause = new SyntaxError('Unexpected token');
    await expect(prepareLiveReport(Promise.resolve('session'), Promise.resolve('api'), Promise.reject(cause)))
      .rejects.toMatchObject({ component: 'report', cause });
    await expect(prepareLiveReport(Promise.resolve('session'), Promise.resolve('api'), Promise.resolve()))
      .resolves.toEqual({ session: 'session', api: 'api' });
  });
});

describe('prepareLiveReport page visibility', () => {
  function stubPage(hidden: boolean) {
    vi.useFakeTimers();
    const page = Object.assign(new EventTarget(), { hidden, defaultView: new EventTarget() });
    vi.stubGlobal('document', page);
    return (hidden: boolean) => {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    { visible: 7_000, remaining: 8_000 },
    { visible: 0, remaining: 15_000 },
  ])('keeps $remaining ms when hidden after $visible ms of foreground time', async ({ visible, remaining }) => {
    const setHidden = stubPage(visible === 0);
    const failed = vi.fn();
    const report = new Promise<void>(() => {});
    prepareLiveReport(Promise.resolve('saved'), Promise.resolve('api'), report).catch(failed);
    if (visible) {
      await vi.advanceTimersByTimeAsync(visible);
      setHidden(true);
    }
    await vi.advanceTimersByTimeAsync(60_000);
    expect(failed).not.toHaveBeenCalled();
    setHidden(false);
    await vi.advanceTimersByTimeAsync(remaining - 1);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({
      component: 'report', cause: expect.objectContaining({ name: 'TimeoutError' }),
    }));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('finishes while hidden and leaves no deadline to resume', async () => {
    const setHidden = stubPage(false);
    const report = new Promise<void>(resolve => setTimeout(resolve, 30_000));
    const loaded = vi.fn();
    const failed = vi.fn();
    prepareLiveReport(Promise.resolve('saved'), Promise.resolve('api'), report).then(loaded, failed);
    await vi.advanceTimersByTimeAsync(7_000);
    setHidden(true);
    await vi.advanceTimersByTimeAsync(23_000);
    expect(failed).not.toHaveBeenCalled();
    expect(loaded).toHaveBeenCalledWith({ session: 'saved', api: 'api' });
    expect(getEventListeners(document, 'visibilitychange')).toHaveLength(0);
    setHidden(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves the login screen on sign-out even if a shared authorization request is suspended', async () => {
    const setHidden = stubPage(false);
    const controller = new AbortController();
    let complete!: (value: string) => void;
    const authorization = new Promise<string>(resolve => { complete = resolve; });
    const failed = vi.fn();
    const ready = prepareLiveReport(authorization, Promise.resolve('api'), Promise.resolve(), controller.signal).catch(failed);
    setHidden(true);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(failed).toHaveBeenCalledWith(controller.signal.reason);
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
    complete('late');
    await ready;
    await expect(authorization).resolves.toBe('late');
    expect(failed).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('releases a suspended module wait immediately on sign-out', async () => {
    const setHidden = stubPage(false);
    const controller = new AbortController();
    const ready = prepareLiveReport(Promise.resolve('saved'), Promise.resolve('api'), new Promise<void>(() => {}), controller.signal);
    await vi.advanceTimersByTimeAsync(3_000);
    setHidden(true);
    controller.abort();
    await expect(ready).rejects.toBe(controller.signal.reason);
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
    expect(getEventListeners(document, 'visibilitychange')).toHaveLength(0);
    expect(getEventListeners(document.defaultView!, 'pageshow')).toHaveLength(0);
    setHidden(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves the remaining deadline across page suspension and duplicate resume events', async () => {
    const setHidden = stubPage(false);
    const failed = vi.fn();
    prepareLiveReport(Promise.resolve('saved'), Promise.resolve('api'), new Promise<void>(() => {})).catch(failed);
    await vi.advanceTimersByTimeAsync(6_000);
    document.defaultView!.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(60_000);
    document.defaultView!.dispatchEvent(new Event('pageshow'));
    await vi.advanceTimersByTimeAsync(1_000);
    setHidden(false);
    await vi.advanceTimersByTimeAsync(7_999);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('slow report downloads', () => {
  const resource = (path: string, responseEnd: number, status = 200) => ({
    name: new URL(path, 'https://replay.test').href,
    responseEnd, responseStatus: status,
  });
  const resources = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('location', { origin: 'https://replay.test' });
    vi.stubGlobal('performance', { now: () => 15_000, getEntriesByType: resources });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resources.mockReset();
  });

  it('finishes the same report when slow scripts are still arriving', async () => {
    resources.mockReturnValue([resource('/assets/analytics-12345678.js', 13_500)]);
    let finish!: () => void;
    const report = new Promise<void>(resolve => { finish = resolve; });
    const api = {};
    const failure = vi.fn();
    const ready = prepareLiveReport(Promise.resolve('saved'), Promise.resolve(api), report).catch(failure);
    await vi.advanceTimersByTimeAsync(17_000);
    expect(failure).not.toHaveBeenCalled();
    finish();
    await expect(ready).resolves.toEqual({ session: 'saved', api });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('only extends the deadline once even if more assets arrive', async () => {
    resources.mockReturnValue([resource('/assets/report-12345678.css', 14_000)]);
    const failure = vi.fn();
    const ready = prepareLiveReport(Promise.resolve('saved'), Promise.resolve({}), new Promise<void>(() => {})).catch(failure);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(failure).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await ready;
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({
      component: 'report', cause: expect.objectContaining({ name: 'TimeoutError' }),
    }));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores unrelated, failed, external or stale transfers', async () => {
    resources.mockReturnValue([
      resource('/assets/fonts/display.woff2', 12_500),
      resource('/assets/stale-12345678.js', 800),
      resource('/assets/failed-12345678.js', 13_000, 503),
      resource('https://example.org/assets/external.js', 14_000),
      resource('/unrelated.js', 14_500),
    ]);
    const failure = vi.fn();
    const ready = prepareLiveReport(Promise.resolve('saved'), Promise.resolve({}), new Promise<void>(() => {})).catch(failure);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(failure).toHaveBeenCalledOnce();
    await ready;
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createModuleLoader', () => {
  it('shares the in-flight promise across concurrent requests', async () => {
    const importer = vi.fn(async () => ({ default: 'sheet' }));
    const load = createModuleLoader(importer);
    const first = load();
    expect(load()).toBe(first);
    expect(importer).toHaveBeenCalledTimes(1);
    await first;
  });

  it('reuses the resolved module', async () => {
    const importer = vi.fn(async () => ({ default: 'sheet' }));
    const load = createModuleLoader(importer);
    const module = await load();
    expect(await load()).toBe(module);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed preload', async () => {
    const importer = vi.fn(async () => 'ready').mockRejectedValueOnce(new Error('offline'));
    const load = createModuleLoader(importer);
    await expect(load()).rejects.toThrow('offline');
    await expect(load()).resolves.toBe('ready');
    expect(importer).toHaveBeenCalledTimes(2);
  });
});

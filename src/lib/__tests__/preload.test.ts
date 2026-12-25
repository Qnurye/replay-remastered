import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModuleLoader, prepareLiveReport, scheduleWarm } from '../preload';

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

describe('scheduleWarm', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    vi.stubGlobal('requestIdleCallback', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('cancels before the first frame', () => {
    const task = vi.fn();
    const cancel = scheduleWarm(task);
    cancel();
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });

  it('cancels the idle callback after the first frame', () => {
    const idle = vi.fn((callback: () => void) => setTimeout(callback, 40));
    vi.stubGlobal('requestIdleCallback', idle);
    vi.stubGlobal('cancelIdleCallback', clearTimeout);
    const task = vi.fn();
    const cancel = scheduleWarm(task);
    vi.advanceTimersByTime(16);
    expect(idle).toHaveBeenCalledWith(task, { timeout: 120 });
    cancel();
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });

  it('cancels the fallback timer after the first frame', () => {
    const task = vi.fn();
    const cancel = scheduleWarm(task);
    vi.advanceTimersByTime(16);
    cancel();
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });

  it('runs once after the frame when idle callbacks are unavailable', () => {
    const task = vi.fn();
    scheduleWarm(task);
    vi.advanceTimersByTime(16);
    expect(task).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it.each([{ saveData: true }, { effectiveType: 'slow-2g' }, { effectiveType: '2g' }, { effectiveType: '3g' }])(
    'reserves the connection for the landing page on %o', connection => {
      vi.stubGlobal('navigator', { connection });
      const task = vi.fn();
      const cancel = scheduleWarm(task);
      vi.runAllTimers();
      cancel();
      expect(task).not.toHaveBeenCalled();
    },
  );

  it('skips background downloads after a slow startup even without network hints', () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('navigator', {});
    vi.advanceTimersByTime(2000);
    const task = vi.fn();
    scheduleWarm(task);
    vi.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });
});

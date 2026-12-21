import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createModuleLoader, scheduleWarm } from '../preload';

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
});

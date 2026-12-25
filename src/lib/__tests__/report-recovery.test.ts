import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { consumeInterruptedMount, watchReportMount } from '../report-recovery';

const marker = 'replay-remastered:report-mount:v1';
const values = new Map<string, string>();

beforeEach(() => {
  vi.useFakeTimers();
  values.clear();
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('sessionStorage', {
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(callback, 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('resumes an interrupted mount once, storing only a timestamp', () => {
  expect(consumeInterruptedMount()).toBe(false);
  watchReportMount();
  expect([...values]).toEqual([[marker, String(Date.now())]]);
  vi.setSystemTime(Date.now() + 15_000);
  expect(consumeInterruptedMount()).toBe(true);
  expect(consumeInterruptedMount()).toBe(false);
  expect(values.size).toBe(0);
});

it('keeps the marker through the first paint only', () => {
  watchReportMount()!.mounted();
  vi.advanceTimersByTime(16);
  expect(values.has(marker)).toBe(true);
  vi.advanceTimersByTime(16);
  expect(consumeInterruptedMount()).toBe(false);
});

it('forgets a normal navigation, an explicit failure and a stalled frame', () => {
  watchReportMount()!.mounted();
  window.dispatchEvent(new Event('pagehide'));
  expect(consumeInterruptedMount()).toBe(false);
  watchReportMount()!.clear();
  expect(consumeInterruptedMount()).toBe(false);
  watchReportMount();
  vi.advanceTimersByTime(5000);
  expect(consumeInterruptedMount()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('discards old, invalid, future and copied markers', () => {
  for (const value of [Date.now() - 90_000, Date.now() + 1, 'invalid', '']) {
    values.set(marker, String(value));
    expect(consumeInterruptedMount()).toBe(false);
    expect(values.has(marker)).toBe(false);
  }
  watchReportMount();
  Object.assign(window, { opener: {} });
  expect(consumeInterruptedMount()).toBe(false);
  expect(values.has(marker)).toBe(false);
});

it('keeps working if storage is blocked and never retries an undeletable marker', () => {
  watchReportMount();
  sessionStorage.removeItem = () => {};
  expect(consumeInterruptedMount()).toBe(false);
  sessionStorage.removeItem = () => { throw new Error('blocked'); };
  expect(consumeInterruptedMount()).toBe(false);
  vi.stubGlobal('sessionStorage', undefined);
  expect(watchReportMount()).toBeUndefined();
  expect(consumeInterruptedMount()).toBe(false);
});

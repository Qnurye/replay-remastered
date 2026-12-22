import { afterEach, expect, it, vi } from 'vitest';
import { springValue } from '../spring-value.svelte';

const cleanup = vi.hoisted(() => new Set<() => void>());
vi.mock('svelte', () => ({ onDestroy: (remove: () => void) => cleanup.add(remove) }));

afterEach(() => {
  for (const remove of cleanup) remove();
  cleanup.clear();
  vi.unstubAllGlobals();
});

function drive() {
  let next: FrameRequestCallback | undefined;
  let clock = performance.now();
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    next = fn;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => next = undefined);
  return {
    tick(ms = 1000 / 120) {
      const frame = next;
      next = undefined;
      clock += ms;
      frame?.(clock);
    },
    pending: () => Boolean(next),
  };
}

it.each([60, 120])('closes through intermediate heights at %i Hz, keeps the current height on reversal and goes idle', hz => {
  const frames = drive();
  const height = springValue(240, 'px');
  height.to(0);
  for (let i = 0; i < hz / 10; i++) frames.tick(1000 / hz);
  const middle = height.current;
  expect(middle).toBeGreaterThan(1);
  expect(middle).toBeLessThan(120);
  height.to(240);
  expect(height.current).toBe(middle);
  for (let i = 0; i < hz; i++) frames.tick(1000 / hz);
  expect(height.current).toBe(240);
  expect(frames.pending()).toBe(false);
});

it('bounds progress after a missed deadline and cancels a queued frame on unmount', () => {
  const frames = drive();
  const wipe = springValue();
  wipe.to(1);
  frames.tick(470);
  expect(wipe.current).toBeGreaterThan(0);
  expect(wipe.current).toBeLessThan(0.3);
  wipe.set(0);
  expect(wipe.current).toBe(0);
  expect(frames.pending()).toBe(false);
  wipe.to(1);
  for (const remove of cleanup) remove();
  expect(frames.pending()).toBe(false);
});

it('keeps the list on a continuous path through irregular and delayed paints', () => {
  const frames = drive();
  const height = springValue(180, 'px');
  height.to(0);
  for (const delta of [781, 2184, 243, 100, 60, 22, 11, 15, ...Array(40).fill(16)]) {
    const before = height.current;
    frames.tick(delta);
    const change = (before - height.current) / 180;
    expect(change).toBeGreaterThanOrEqual(0);
    expect(change).toBeLessThan(0.2);
  }
  expect(height.current).toBe(0);
  expect(frames.pending()).toBe(false);
});

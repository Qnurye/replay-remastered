import { afterEach, expect, it, vi } from 'vitest';
import { measuredHeight } from '../measured-height';

const cleanup = vi.hoisted(() => new Set<() => void>());
vi.mock('svelte', () => ({ onDestroy: (remove: () => void) => cleanup.add(remove) }));

afterEach(() => {
  for (const remove of cleanup) remove();
  cleanup.clear();
  vi.unstubAllGlobals();
});

function frames() {
  const callbacks = new Map<number, FrameRequestCallback>();
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    callbacks.set(++id, run);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => callbacks.delete(key));
  return callbacks;
}

const rect = (height: number) => ({ height } as DOMRectReadOnly);

it('commits the last size for each component together after the resize observer finishes', () => {
  const callbacks = frames();
  const list = vi.fn();
  const player = vi.fn();
  const resize = measuredHeight(list);
  const wrap = measuredHeight(player);
  resize(rect(210));
  wrap(rect(66));
  resize(rect(260));
  expect(list).not.toHaveBeenCalled();
  expect(player).not.toHaveBeenCalled();
  expect(callbacks.size).toBe(1);
  callbacks.get(1)!(0);
  callbacks.clear();
  expect(list).toHaveBeenCalledExactlyOnceWith(260);
  expect(player).toHaveBeenCalledExactlyOnceWith(66);
  resize(rect(260));
  expect(callbacks.size).toBe(0);
});

it('removes unmounted heights and cancels the last scheduled write', () => {
  const callbacks = frames();
  measuredHeight(vi.fn())(rect(280));
  measuredHeight(vi.fn())(rect(330));
  const [first, last] = [...cleanup];
  first();
  expect(callbacks.size).toBe(1);
  last();
  expect(callbacks.size).toBe(0);
});

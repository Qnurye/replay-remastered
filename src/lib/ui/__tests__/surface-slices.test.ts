import { afterEach, expect, it, vi } from 'vitest';
import { normalizeCrystalConfig } from '../glass-surface';
import { surfaceRenderer } from '../surface-renderer';

vi.mock('../glass-shader', () => ({ createGlassProgram: () => () => null }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  { height: 65, radius: 18, dpr: 2, cap: 68 },
  { height: 334.28125, radius: 18, dpr: 2, cap: 68 },
  { height: 90, radius: 8, dpr: 1.5, cap: 49 },
  { height: 24, radius: 999, dpr: 1, cap: 27 },
])('presents one continuous glass frame across three slices at height $height', ({ height, radius, dpr, cap }) => {
  vi.useFakeTimers();
  const gl = {
    isContextLost: () => false,
    drawArrays: vi.fn(), viewport: vi.fn(), texSubImage2D: vi.fn(),
    uniform1f: vi.fn(), uniform2f: vi.fn(), uniform3f: vi.fn(),
  };
  const close = vi.fn();
  vi.stubGlobal('OffscreenCanvas', class extends EventTarget {
    width = 1;
    height = 1;
    getContext = () => gl;
    transferToImageBitmap() {
      return { width: this.width, height: this.height, close };
    }
  });
  const drawImage = vi.fn();
  const target = () => ({ getContext: () => ({ drawImage }) } as unknown as OffscreenCanvas);
  const send = surfaceRenderer({ postMessage: vi.fn(), setTimeout } as unknown as DedicatedWorkerGlobalScope);
  const config = normalizeCrystalConfig({ width: 350, height, radius, dpr });
  send({ type: 'surface', id: 1, canvas: [target(), target(), target()], config });
  vi.runOnlyPendingTimers();

  const [frame] = drawImage.mock.calls[0];
  const { width: w, height: h } = frame;
  expect(h - 2 * cap).toBeGreaterThan(0);
  expect(drawImage.mock.calls).toEqual([
    [frame, 0, 0, w, cap, 0, 0, w, cap],
    [frame, 0, cap, w, h - 2 * cap, 0, 0, w, h - 2 * cap],
    [frame, 0, h - cap, w, cap, 0, 0, w, cap],
  ]);
  expect(gl.drawArrays).toHaveBeenCalledTimes(1);
  expect(close).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

import { afterEach, expect, it, vi } from 'vitest';
import { glassPalette, onGlassPaint } from '../glass-surface-client';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function mockRetryClock() {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
}

function presentation(present = onGlassPaint) {
  const pending: FrameRequestCallback[] = [];
  const show = vi.fn();
  const close = vi.fn();
  const bitmap = vi.fn(async () => ({ close }));
  const canvas = { width: 432, height: 180, isConnected: true, dataset: { glassRenderer: 'segmented' } };
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => pending.push(callback));
  vi.stubGlobal('createImageBitmap', bitmap);
  const reveal = present(canvas as unknown as HTMLCanvasElement, show);
  const flush = async () => {
    for (const callback of pending.splice(0)) await callback(0);
  };
  return { canvas, show, reveal, flush, bitmap, close, pending };
}

it('uses the page colors for glass and respects an explicit light button on a dark scene', () => {
  const tokens: Record<string, string> = {
    '--bg': '#11100f', '--text-primary': '#f4efe8', '--accent': '#d9a066',
    '--lg-base': '#ffffff', '--lg-ink': '#101013',
  };
  const style = { getPropertyValue: (name: string) => tokens[name] ?? '' } as CSSStyleDeclaration;
  const owner = { dataset: {}, closest: () => ({ dataset: { surface: 'dark' } }) } as unknown as HTMLElement;
  expect(glassPalette(owner, style)).toEqual({
    isDark: true, bgColor: '#11100f', inkColor: '#f4efe8', accentColor: '#d9a066',
  });
  owner.dataset.glassTone = 'light';
  expect(glassPalette(owner, style)).toEqual({
    isDark: false, bgColor: '#ffffff', inkColor: '#101013', accentColor: '#d9a066',
  });
});

it.each(['segmented', 'surface'])('waits for actual %s pixels before replacing the fallback', async mode => {
  vi.resetModules();
  const firstFrame = presentation((await import('../glass-surface-client')).onGlassPaint);
  firstFrame.canvas.dataset.glassRenderer = mode;
  const alpha = vi.fn().mockReturnValueOnce(0).mockReturnValue(255);
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ drawImage: vi.fn(), getImageData: () => ({ data: [0, 0, 0, alpha()] }) }),
    }),
  });
  const { show, reveal, flush, bitmap, close, pending, canvas } = firstFrame;
  reveal(true);
  await flush();
  expect(show).not.toHaveBeenCalled();
  await flush();
  expect(bitmap).toHaveBeenCalledTimes(2);
  expect(bitmap).toHaveBeenCalledWith(canvas, 216, 90, 1, 1);
  expect(close).toHaveBeenCalledTimes(2);
  await flush();
  expect(show.mock.calls).toEqual([[true]]);
  expect(pending).toHaveLength(0);
});

async function slicedPanel(missing: string) {
  vi.resetModules();
  const renderer = await import('../glass-surface-client');
  const fixture = presentation(renderer.onGlassPaint);
  const { bitmap, canvas } = fixture;
  const layers = ['top', 'middle', 'bottom'].map(glassSlice => ({
    ...canvas, dataset: { glassSlice, glassRenderer: 'surface' },
  }));
  Object.assign(canvas, layers[0], { parentElement: { querySelectorAll: () => layers } });
  let alpha = 0;
  const drawImage = (bitmap: { alpha: number }) => { alpha = bitmap.alpha; };
  const getImageData = () => ({ data: [0, 0, 0, 0, 0, 0, 0, alpha] });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage, getImageData }) }) });
  let ready = false;
  vi.stubGlobal('createImageBitmap', vi.fn(async (layer: typeof layers[number], ...args: number[]) => {
    const pixel = await bitmap();
    expect(args[2] * args[3]).toBeLessThanOrEqual(64);
    return { ...pixel, alpha: ready || layer.dataset.glassSlice !== missing ? 128 : 0 };
  }));
  return { ...fixture, paint: () => { ready = true; } };
}

it.each(['top', 'middle', 'bottom'])('waits for the %s strip before revealing a sliced panel', async missing => {
  const { show, reveal, flush, close, pending, paint } = await slicedPanel(missing);
  reveal(true);
  await flush();
  expect(show).not.toHaveBeenCalled();
  paint();
  await flush();
  expect(show).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(4);
  await flush();
  expect(show.mock.calls).toEqual([[true]]);
  expect(pending).toHaveLength(0);
});

it('reveals a slow strip after the first six frames without polling on every refresh', async () => {
  const { show, reveal, flush, paint, pending, close } = await slicedPanel('bottom');
  mockRetryClock();
  reveal(true);
  for (let frame = 0; frame < 100; frame++) {
    if (frame === 60) paint();
    vi.advanceTimersByTime(8);
    await flush();
    if (frame < 60) expect(show).not.toHaveBeenCalled();
  }
  expect(show.mock.calls).toEqual([[true]]);
  expect(close.mock.calls.length).toBeLessThan(16);
  expect(vi.getTimerCount()).toBe(0);
  expect(pending).toHaveLength(0);
});

it('stops sampling a permanently blank strip and keeps the CSS rim', async () => {
  const { show, reveal, flush, pending, close } = await slicedPanel('middle');
  mockRetryClock();
  reveal(true);
  for (let frame = 0; frame < 120; frame++) {
    vi.advanceTimersByTime(16);
    await flush();
  }
  expect(show.mock.calls).toEqual([[false]]);
  expect(close.mock.calls.length).toBeLessThan(20);
  expect(vi.getTimerCount()).toBe(0);
  expect(pending).toHaveLength(0);
});

it('cancels the pending strip retry when the renderer is disabled', async () => {
  const { show, reveal, flush, paint, pending, close } = await slicedPanel('top');
  mockRetryClock();
  reveal(true);
  for (let frame = 0; frame < 3; frame++) await flush();
  expect(close).toHaveBeenCalledTimes(5);
  expect(vi.getTimerCount()).toBe(1);
  reveal(false);
  paint();
  expect(vi.getTimerCount()).toBe(0);
  expect(show.mock.calls).toEqual([[false]]);
  expect(pending).toHaveLength(0);
});

it('a late paint cannot re-enable a disconnected or disabled renderer', async () => {
  const { canvas, show, reveal, flush, bitmap } = presentation();
  reveal(true);
  reveal(false);
  await flush();
  expect(bitmap).not.toHaveBeenCalled();
  reveal(true);
  canvas.isConnected = false;
  await flush();
  expect(bitmap).not.toHaveBeenCalled();
  expect(show.mock.calls).toEqual([[false]]);
});

it('keeps the handle fallback while the first worker frame is waiting for presentation', async () => {
  const { canvas, show, reveal, flush, bitmap } = presentation();
  canvas.dataset.glassRenderer = 'handle';
  canvas.width = canvas.height = 1;
  reveal(true);
  for (let i = 0; i < 12; i++) await flush();
  expect(bitmap).not.toHaveBeenCalled();
  expect(show).not.toHaveBeenCalled();
  canvas.width = 432;
  canvas.height = 180;
  await flush();
  expect(bitmap).toHaveBeenCalledTimes(1);
  await flush();
  expect(show.mock.calls).toEqual([[true]]);
});

it('keeps the fallback on a rejected canvas without leaving a frame loop running', async () => {
  const { show, reveal, flush, bitmap, pending } = presentation();
  mockRetryClock();
  bitmap.mockRejectedValue(new Error('Canvas unavailable'));
  reveal(true);
  for (let i = 0; i < 10; i++) {
    vi.advanceTimersByTime(200);
    await flush();
  }
  expect(show.mock.calls).toEqual([[false]]);
  expect(vi.getTimerCount()).toBe(0);
  expect(pending).toHaveLength(0);
});

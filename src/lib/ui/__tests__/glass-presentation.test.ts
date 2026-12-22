import { afterEach, expect, it, vi } from 'vitest';
import { onGlassPaint } from '../glass-surface-client';

afterEach(() => {
  vi.unstubAllGlobals();
});

function presentation() {
  const pending: FrameRequestCallback[] = [];
  const show = vi.fn();
  const close = vi.fn();
  const bitmap = vi.fn(async () => ({ close }));
  const canvas = { width: 432, height: 180, isConnected: true, dataset: { glassRenderer: 'segmented' } };
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => pending.push(callback));
  vi.stubGlobal('createImageBitmap', bitmap);
  const reveal = onGlassPaint(canvas as unknown as HTMLCanvasElement, show);
  const flush = async () => {
    for (const callback of pending.splice(0)) await callback(0);
  };
  return { canvas, show, reveal, flush, bitmap, close, pending };
}

it('waits for actual ink before replacing the readable label and closes both bitmaps', async () => {
  const firstFrame = presentation();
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
  bitmap.mockRejectedValue(new Error('Canvas unavailable'));
  reveal(true);
  for (let i = 0; i < 10; i++) await flush();
  expect(show.mock.calls).toEqual([[false]]);
  expect(pending).toHaveLength(0);
});

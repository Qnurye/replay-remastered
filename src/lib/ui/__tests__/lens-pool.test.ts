import { expect, it, vi } from 'vitest';
import { createLensPool } from '../lens-pool';

function lens() {
  const worker = { postMessage: vi.fn(), terminate: vi.fn(), onmessage: null } as unknown as Worker;
  const canvas = {} as HTMLCanvasElement;
  const reply = (data: string) => worker.onmessage?.call(worker, { data } as MessageEvent);
  return { worker, canvas, reply };
}

it('reuses a renderer of the same kind even before the pause is acknowledged', () => {
  const pool = createLensPool();
  const item = lens();
  pool.park('segmented', item);
  expect(item.worker.postMessage).toHaveBeenCalledWith({ type: 'park' });
  expect(pool.take('handle')).toBeUndefined();
  expect(pool.take('segmented')).toBe(item);
  expect(pool.take('segmented')).toBeUndefined();
  pool.destroy();
  pool.park('segmented', item);
  expect(item.worker.terminate).toHaveBeenCalledTimes(1);
});

it('caps retained contexts at two and releases pending and idle renderers on report exit', () => {
  const pool = createLensPool();
  const [front, back, extra] = [lens(), lens(), lens()];
  pool.park('segmented', front);
  front.reply('parked');
  pool.park('handle', back);
  pool.park('segmented', extra);
  expect(extra.worker.terminate).toHaveBeenCalledTimes(1);
  expect(back.worker.terminate).not.toHaveBeenCalled();
  pool.destroy();
  back.reply('parked');
  expect(pool.take('segmented')).toBeUndefined();
  for (const item of [front, back, extra]) expect(item.worker.terminate).toHaveBeenCalledTimes(1);
});

it('discards lost contexts even after parking', () => {
  const pool = createLensPool();
  const item = lens();
  pool.park('segmented', item);
  item.reply('parked');
  item.reply('failed');
  expect(pool.take('segmented')).toBeUndefined();
  expect(item.worker.terminate).toHaveBeenCalledTimes(1);
});

import { getContext, onDestroy, setContext } from 'svelte';
import type { LensSettings } from './liquid-lens-client';

type Mode = LensSettings['mode'];
type Lens = { canvas: HTMLCanvasElement; worker: Worker };
const key = Symbol('report lenses');

export function lensCanvas() {
  const canvas = document.createElement('canvas');
  canvas.className = 'lens-canvas';
  canvas.width = canvas.height = 1;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

export function createLensPool() {
  const retained = new Map<Mode, Lens>();
  let closed = false;

  function discard(mode: Mode, lens: Lens) {
    if (retained.get(mode) !== lens) return;
    retained.delete(mode);
    lens.worker.terminate();
  }

  return {
    take(mode: Mode) {
      const lens = retained.get(mode);
      retained.delete(mode);
      return lens;
    },
    park(mode: Mode, lens: Lens) {
      const { worker } = lens;
      if (closed || retained.has(mode)) return worker.terminate();
      retained.set(mode, lens);
      worker.onerror = () => discard(mode, lens);
      worker.onmessage = ({ data }) => {
        if (data === 'failed') discard(mode, lens);
      };
      try {
        worker.postMessage({ type: 'park' });
      } catch {
        discard(mode, lens);
      }
    },
    destroy() {
      closed = true;
      for (const [mode, lens] of retained) discard(mode, lens);
    },
  };
}

export function provideLensPool() {
  const pool = setContext(key, createLensPool());
  onDestroy(pool.destroy);
}

export function reportLensPool() {
  return getContext<ReturnType<typeof createLensPool> | undefined>(key);
}

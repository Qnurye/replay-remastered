import { loadCatalogIfNeeded } from './font-loading';

const canvasFontBudget = 2200;

export async function prepareCanvasFonts(ctx: CanvasRenderingContext2D, runs: ReadonlyMap<string, string>, onLate?: () => void) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = document.fonts;
  async function measureAndWait() {
    const previous = ctx.font;
    try {
      for (const [font, text] of runs) {
        ctx.font = font;
        ctx.measureText(text);
      }
    } finally {
      ctx.font = previous;
    }
    await fonts.ready;
    if (fonts.status === 'loading') {
      const pending = Array.from(fonts).filter(face => face.status === 'loading' || face.status === 'error');
      await Promise.allSettled(pending.map(face => face.loaded));
    }
  }
  async function settle() {
    await measureAndWait();
    const fallback = loadCatalogIfNeeded(fonts);
    if (fallback) {
      await fallback;
      await measureAndWait();
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settled = settle();
  const limit = new Promise<void>(resolve => {
    timer = setTimeout(() => {
      if (onLate) void settled.then(onLate, () => undefined);
      resolve();
    }, canvasFontBudget);
  });
  try {
    await Promise.race([settled, limit]);
  } finally {
    clearTimeout(timer);
  }
}

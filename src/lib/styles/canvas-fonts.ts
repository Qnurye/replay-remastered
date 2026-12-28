import { loadCatalogIfNeeded } from './font-loading';
import { titleCharacters, titleSerif } from './title-serif';

const canvasFontBudget = 2200;

export async function prepareCanvasFonts(ctx: CanvasRenderingContext2D, runs: ReadonlyMap<string, string>, onLate?: () => void) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = document.fonts;
  async function measureAndWait(batch: ReadonlyMap<string, string>) {
    const previous = ctx.font;
    try {
      for (const [font, text] of batch) {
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
  async function load(batch: ReadonlyMap<string, string>) {
    await measureAndWait(batch);
    const fallback = loadCatalogIfNeeded(fonts);
    if (fallback) {
      await fallback;
      await measureAndWait(batch);
    }
  }
  async function settle() {
    await load(runs);
    const remaining = new Map<string, string>();
    for (const [font, text] of runs) {
      const { supplement } = titleSerif(font, text);
      if (!supplement) continue;
      const key = '64px ' + supplement;
      remaining.set(key, (remaining.get(key) ?? '') + titleCharacters(text));
    }
    if (remaining.size) await load(remaining);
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

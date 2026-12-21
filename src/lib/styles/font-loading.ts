const subscribers = new Set<() => void>();
const canvasFontBudget = 2200;
let catalog: Promise<void> | undefined;

function loadCatalogIfNeeded(fonts: FontFaceSet) {
  if (catalog) return catalog;
  for (const face of Array.from(fonts)) {
    if (face.status !== 'unloaded' && /^["']?Replay Catalog["']?$/.test(face.family)) {
      catalog = import('noto-sans-cjk-sc/regular.css').then(() => undefined, () => {
        catalog = undefined;
      });
      return catalog;
    }
  }
}

export function onFontsReady(refresh: () => void) {
  subscribers.add(refresh);
  return () => subscribers.delete(refresh);
}

export function watchFontFallbacks(fonts: FontFaceSet) {
  let pending: Promise<FontFaceSet> | undefined;
  const check = () => {
    void loadCatalogIfNeeded(fonts);
    const ready = fonts.ready;
    if (pending === ready) return;
    pending = ready;
    void ready.then(() => {
      if (pending !== ready) return;
      void loadCatalogIfNeeded(fonts);
      for (const refresh of subscribers) refresh();
    });
  };
  fonts.addEventListener('loading', check);
  fonts.addEventListener('loadingdone', check);
  if (fonts.status === 'loading') check();
  return () => {
    pending = undefined;
    fonts.removeEventListener('loading', check);
    fonts.removeEventListener('loadingdone', check);
  };
}

export async function prepareCanvasFonts(ctx: CanvasRenderingContext2D, runs: ReadonlyMap<string, string>, onLate?: () => void) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = document.fonts;
  function measure() {
    const previous = ctx.font;
    try {
      for (const [font, text] of runs) {
        ctx.font = font;
        ctx.measureText(text);
      }
    } finally {
      ctx.font = previous;
    }
  }
  async function settle() {
    measure();
    await fonts.ready;
    const fallback = loadCatalogIfNeeded(fonts);
    if (fallback) {
      await fallback;
      measure();
      await fonts.ready;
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

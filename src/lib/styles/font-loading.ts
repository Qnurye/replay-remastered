const subscribers = new Set<() => void>();
const canvasFontBudget = 2200;
const catalogs = new Map([
  ['Replay Catalog', () => import('noto-sans-cjk-sc/regular.css')],
  ['Replay Catalog TC', () => import('./fonts/catalog-tc/regular.css')],
  ['Replay Catalog Serif TC', () => import('./fonts/catalog-tc/serif.css')],
  ['Replay Catalog Black TC', () => import('./fonts/catalog-tc/black.css')],
]);
const requested = new Map<string, Promise<unknown>>();

function loadCatalogIfNeeded(fonts: FontFaceSet) {
  if (requested.size < catalogs.size) {
    for (const face of Array.from(fonts)) {
      if (face.status === 'unloaded') continue;
      const family = face.family.replace(/^["']|["']$/g, '');
      const load = catalogs.get(family);
      if (load && !requested.has(family)) {
        requested.set(family, load().catch(() => requested.delete(family)));
      }
    }
  }
  if (requested.size) return Promise.all(requested.values());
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

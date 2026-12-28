const subscribers = new Set<() => void>();
const catalogs = new Map([
  ['Replay Catalog', () => import('noto-sans-cjk-sc/regular.css')],
  ['Replay Catalog Serif SC', () => import('./fonts/catalog-sc/serif.css')],
  ['Replay Catalog TC', () => import('./fonts/catalog-tc/regular.css')],
  ['Replay Catalog Serif TC', () => import('./fonts/catalog-tc/serif.css')],
  ['Replay Catalog Black TC', () => import('./fonts/catalog-tc/black.css')],
]);
const requested = new Map<string, Promise<unknown>>();

export function loadCatalogIfNeeded(fonts: FontFaceSet) {
  if (requested.size < catalogs.size) {
    for (const face of Array.from(fonts)) {
      if (face.status === 'unloaded') continue;
      const name = face.family.replace(/^["']|["']$/g, '');
      const family = name === 'Replay Catalog Fallback' ? 'Replay Catalog' : name;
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

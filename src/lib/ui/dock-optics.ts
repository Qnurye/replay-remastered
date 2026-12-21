import { roundedRectSdf } from './crystal-glass.worker';
import { LENS_BEZEL, LENS_EDGE_SCALE, LENS_FALLOFF, LENS_SPLIT, lensFit } from './lens-optics';

export const DOCK_HEIGHT = 48;
export const DOCK_PROGRESS_WIDTH = 148;
export const DOCK_SCALE = 2;

const band = Math.min(DOCK_HEIGHT / 2, LENS_BEZEL * lensFit(DOCK_PROGRESS_WIDTH));
const pull = band * (1 - LENS_EDGE_SCALE);

export const DOCK_DISPLACEMENT = {
  red: 2 * (pull + LENS_SPLIT),
  green: 2 * pull,
  blue: 2 * (pull - LENS_SPLIT),
};

export type DockBackground = readonly [base: HTMLElement, tint: HTMLElement];

export function lensMap(width: number, scale = DOCK_SCALE) {
  const w = width * scale;
  const h = DOCK_HEIGHT * scale;
  const map = new Uint8ClampedArray(w * h * 4);
  const radius = DOCK_HEIGHT / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = (x + 0.5) / scale - width / 2;
      const py = (y + 0.5) / scale - radius;
      const { distance, nx, ny } = roundedRectSdf(px, py, width / 2, radius, radius);
      const depth = Math.max(0, -distance);
      const bend = Math.max(0, 1 - depth / band) ** LENS_FALLOFF;
      const core = Math.min(1, Math.max(0, (depth - 1) / 5));
      const i = 4 * (y * w + x);
      map[i] = 127.5 * (1 - nx * bend);
      map[i + 1] = 127.5 * (1 - ny * bend);
      map[i + 2] = 255 * core * core * (3 - 2 * core);
      map[i + 3] = 255;
    }
  }
  return map;
}

const maps = new Map<number, string>();

export function lensSource(width: number) {
  const cached = maps.get(width);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = width * DOCK_SCALE;
  canvas.height = DOCK_HEIGHT * DOCK_SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const data = ctx.createImageData(canvas.width, canvas.height);
  data.data.set(lensMap(width));
  ctx.putImageData(data, 0, 0);
  const source = canvas.toDataURL();
  if (source === 'data:,') return null;
  maps.set(width, source);
  return source;
}

export function trackDock(nav: HTMLElement, source: HTMLElement, background: DockBackground) {
  const flat = matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const native = 'chrome' in window && CSS.supports('backdrop-filter', 'url("#lens")');
  let dispose: (() => void) | undefined;
  let mounted = true;

  function update() {
    dispose?.();
    dispose = undefined;
    delete nav.dataset.optics;
    if (flat.matches) return;
    if (native) {
      nav.dataset.optics = 'backdrop';
      return;
    }
    void import('./dock-projection').then(({ projectDock }) => {
      if (!mounted || flat.matches || dispose) return;
      dispose = projectDock(nav, source, background);
      if (dispose) nav.dataset.optics = 'projection';
    }).catch(() => {
      if (mounted && !dispose) delete nav.dataset.optics;
    });
  }

  flat.addEventListener('change', update);
  update();
  return () => {
    mounted = false;
    flat.removeEventListener('change', update);
    dispose?.();
    delete nav.dataset.optics;
  };
}

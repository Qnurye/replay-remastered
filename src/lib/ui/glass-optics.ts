import { LENS_BEZEL, LENS_EDGE_SCALE, LENS_FALLOFF, LENS_SPLIT, lensFit, roundedRectSdf } from './lens-optics';
import { lightweightReport } from '../report-recovery';

export const GLASS_SCALE = 2;
const NARROWEST_BEZEL_WIDTH = 148;

export interface GlassShape {
  width: number;
  height: number;
  radius: number;
}

export function glassRadius({ width, height, radius }: GlassShape) {
  return Math.min(radius, width / 2, height / 2);
}

export function glassBand({ width, height }: GlassShape) {
  return Math.min(height * 0.36, LENS_BEZEL * lensFit(Math.max(width, NARROWEST_BEZEL_WIDTH)));
}

export function glassDisplacement(shape: GlassShape) {
  const pull = glassBand(shape) * (1 - LENS_EDGE_SCALE);
  return {
    red: 2 * (pull + LENS_SPLIT),
    green: 2 * pull,
    blue: 2 * (pull - LENS_SPLIT),
  };
}

export function glassMap(shape: GlassShape, scale = GLASS_SCALE) {
  const { width, height } = shape;
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const map = new Uint8ClampedArray(w * h * 4);
  const radius = glassRadius(shape);
  const band = glassBand(shape);
  const halfSpan = Math.min(width, height) / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = (x + 0.5) / scale - width / 2;
      const py = (y + 0.5) / scale - height / 2;
      const { distance, nx, ny } = roundedRectSdf(px, py, width / 2, height / 2, radius);
      const depth = Math.max(0, -distance);
      const bend = Math.max(0, 1 - depth / band) ** LENS_FALLOFF;
      const focus = Math.min(1, depth / halfSpan);
      const i = 4 * (y * w + x);
      map[i] = 127.5 * (1 - nx * bend);
      map[i + 1] = 127.5 * (1 - ny * bend);
      map[i + 2] = 255 * focus * focus * (3 - 2 * focus);
      map[i + 3] = 255;
    }
  }
  return map;
}

const SOURCE_LIMIT = 48;
const sources = new Map<string, string | null>();

export function glassSource(shape: GlassShape) {
  const key = `${shape.width}x${shape.height}r${glassRadius(shape)}`;
  const cached = sources.get(key);
  if (cached !== undefined) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(shape.width * GLASS_SCALE);
  canvas.height = Math.round(shape.height * GLASS_SCALE);
  const ctx = canvas.getContext('2d');
  let source: string | null = null;
  if (ctx) {
    const data = ctx.createImageData(canvas.width, canvas.height);
    data.data.set(glassMap(shape));
    ctx.putImageData(data, 0, 0);
    const url = canvas.toDataURL();
    if (url !== 'data:,') source = url;
  }
  const oldest = sources.keys().next().value;
  if (sources.size >= SOURCE_LIMIT && oldest !== undefined) sources.delete(oldest);
  sources.set(key, source);
  return source;
}

const FLAT_GLASS = '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';

export function nativeGlassOptics(floating = false) {
  return typeof window !== 'undefined' && 'chrome' in window
    && !(floating && window.matchMedia('(pointer: coarse)').matches)
    && CSS.supports('backdrop-filter', 'url("#lens")');
}

export function watchNativeGlass(update: (native: boolean, allowed: boolean) => void, floating = false) {
  if (lightweightReport()) {
    update(false, false);
    return () => {};
  }
  const flat = matchMedia(FLAT_GLASS);
  const native = nativeGlassOptics(floating);
  const apply = () => update(native && !flat.matches, !flat.matches);
  flat.addEventListener('change', apply);
  apply();
  return () => flat.removeEventListener('change', apply);
}

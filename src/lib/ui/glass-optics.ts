import { LENS_BEZEL, LENS_EDGE_SCALE, LENS_SPLIT, lensFit } from './lens-optics';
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

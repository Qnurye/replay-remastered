export const SHEET_EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
export const SHEET_ENTER_MS = 500;
export const SHEET_EXIT_MS = 380;
export const SHEET_RESIZE_MS = 340;
export const MAX_STRETCH = 44;
export const STRETCH_SOFTNESS = 120;
export const DISMISS_DISTANCE = 90;
export const DISMISS_SHARE = 0.28;
export const FLICK_VELOCITY = 0.45;
export const FLICK_DISTANCE = 12;
export const TAP_TOLERANCE = 10;
export const VELOCITY_WINDOW_MS = 100;

export type SheetZone = 'handle' | 'content' | 'backdrop';
export type GestureIntent = 'drag' | 'scroll' | 'block';

export interface DragSample {
  t: number;
  y: number;
}

export interface ScrollMetrics {
  position: number;
  viewport: number;
  extent: number;
}

export interface GestureSnapshot {
  zone: SheetZone;
  dx: number;
  dy: number;
  scrolled: boolean;
  scrollable: boolean;
}

export interface ReleaseSnapshot {
  offset: number;
  height: number;
  velocity: number;
}

const SOLVE_EPSILON = 1e-6;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  const newton = (x: number) => {
    let s = x;
    for (let step = 0; step < 8; step++) {
      const error = sampleX(s) - x;
      if (Math.abs(error) < SOLVE_EPSILON) return s;
      const slope = slopeX(s);
      if (Math.abs(slope) < SOLVE_EPSILON) return null;
      s -= error / slope;
    }
    return null;
  };

  const bisect = (x: number) => {
    let low = 0;
    let high = 1;
    let s = x;
    for (let step = 0; step < 40; step++) {
      const value = sampleX(s);
      if (Math.abs(value - x) < SOLVE_EPSILON) break;
      if (value < x) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return s;
  };

  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const s = newton(t);
    return sampleY(s !== null && s >= 0 && s <= 1 ? s : bisect(t));
  };
}

export const sheetEase = cubicBezier(0.32, 0.72, 0, 1);

export function rubberBand(overdrag: number, max = MAX_STRETCH, softness = STRETCH_SOFTNESS) {
  if (overdrag <= 0) return 0;
  return max * (1 - Math.exp(-overdrag / softness));
}

export function overdragFor(stretch: number, max = MAX_STRETCH, softness = STRETCH_SOFTNESS) {
  if (stretch <= 0) return 0;
  return -softness * Math.log(1 - Math.min(stretch, max * 0.999) / max);
}

export function dragPose(position: number, zone: SheetZone) {
  if (position >= 0) return { offset: position, stretch: 0 };
  return { offset: 0, stretch: zone === 'handle' ? rubberBand(-position) : 0 };
}

export function restingPosition(offset: number, stretch: number) {
  return offset > 0 ? offset : -overdragFor(stretch);
}

export function veilOpacity(offset: number, height: number) {
  if (height <= 0) return 1;
  return clamp(1 - offset / height, 0, 1);
}

export function releaseVelocity(samples: readonly DragSample[], windowMs = VELOCITY_WINDOW_MS) {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first = samples.find((sample) => last.t - sample.t <= windowMs) ?? last;
  const elapsed = last.t - first.t;
  return elapsed > 0 ? (last.y - first.y) / elapsed : 0;
}

export function dismissThreshold(height: number) {
  return height > 0 ? Math.min(DISMISS_DISTANCE, height * DISMISS_SHARE) : DISMISS_DISTANCE;
}

export function shouldDismiss({ offset, height, velocity }: ReleaseSnapshot) {
  if (offset <= 0 || velocity <= -FLICK_VELOCITY) return false;
  if (velocity >= FLICK_VELOCITY && offset >= FLICK_DISTANCE) return true;
  return offset >= dismissThreshold(height);
}

export function isTap(dx: number, dy: number) {
  return Math.hypot(dx, dy) < TAP_TOLERANCE;
}

export function hasScrollRoom({ position, viewport, extent }: ScrollMetrics, delta: number) {
  if (delta < 0) return position > 0;
  if (delta > 0) return position + viewport < extent - 1;
  return false;
}

export function gestureIntent({ zone, dx, dy, scrolled, scrollable }: GestureSnapshot): GestureIntent {
  const vertical = Math.abs(dy) >= Math.abs(dx);
  if (zone === 'backdrop') return 'block';
  if (zone === 'handle') return vertical ? 'drag' : 'block';
  if (vertical && dy > 0 && !scrolled) return 'drag';
  return scrollable ? 'scroll' : 'block';
}

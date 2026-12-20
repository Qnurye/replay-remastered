export const VEIL_MARGIN_PX = 24;
export const VEIL_DURATION_MS = 380;
export const EMERGE_START_MS = 80;
export const EMERGE_DURATION_MS = 300;
export const EMERGE_END_MS = EMERGE_START_MS + EMERGE_DURATION_MS;
export const MIN_HOLD_MS = 260;
export const REVEAL_MS = 320;
export const ABORT_MS = 200;
export const CALM_FADE_MS = 220;
export const HAIRLINE_MAX_OPACITY = 0.14;
export const SHIMMER_PERIOD_MS = 2200;
export const SHIMMER_BASE_OPACITY = 0.03;
export const SHIMMER_PEAK_OPACITY = 0.075;
export const SLEEVE_REFERENCE_PX = 212;
export const CRATE_RADIUS = 6;

export interface CrateSlot {
  offset: number;
  shift: number;
  depth: number;
  rotateY: number;
  scale: number;
  zIndex: number;
  shade: number;
  peek: number;
  lit: number;
  opacity: number;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = unit((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const ax = 1 + 3 * x1 - 3 * x2;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 1 + 3 * y1 - 3 * y2;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  function solve(x: number) {
    let s = x;
    for (let step = 0; step < 8; step += 1) {
      const error = sampleX(s) - x;
      if (Math.abs(error) < 1e-7) return s;
      const slope = slopeX(s);
      if (Math.abs(slope) < 1e-6) break;
      s -= error / slope;
    }
    let low = 0;
    let high = 1;
    s = x;
    while (high - low > 1e-7) {
      if (sampleX(s) < x) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return s;
  }

  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return sampleY(solve(progress));
  };
}

export const editorialEase = cubicBezier(0.22, 1, 0.36, 1);

export function maxCornerDistance(originX: number, originY: number, width: number, height: number) {
  return Math.max(
    Math.hypot(originX, originY),
    Math.hypot(width - originX, originY),
    Math.hypot(originX, height - originY),
    Math.hypot(width - originX, height - originY),
  );
}

export function veilReach(originX: number, originY: number, width: number, height: number) {
  return maxCornerDistance(originX, originY, width, height) + VEIL_MARGIN_PX;
}

export function veilRadius(elapsedMs: number, maxRadius: number, durationMs = VEIL_DURATION_MS) {
  if (elapsedMs <= 0 || maxRadius <= 0) return 0;
  if (durationMs <= 0 || elapsedMs >= durationMs) return maxRadius;
  return maxRadius * editorialEase(elapsedMs / durationMs);
}

export function hairlineRingOpacity(elapsedMs: number, durationMs = VEIL_DURATION_MS) {
  if (elapsedMs <= 0 || durationMs <= 0 || elapsedMs >= durationMs) return 0;
  const progress = elapsedMs / durationMs;
  const attack = smoothstep(0, 0.06, progress);
  const decay = (1 - progress) ** 1.6;
  return HAIRLINE_MAX_OPACITY * attack * decay;
}

export function skeletonEmergence(elapsedMs: number) {
  return editorialEase(unit((elapsedMs - EMERGE_START_MS) / EMERGE_DURATION_MS));
}

export function revealHoldDelay(elapsedMs: number, calm: boolean) {
  if (calm) return 0;
  return Math.max(0, MIN_HOLD_MS - Math.max(0, elapsedMs));
}

export function calmShimmerOpacity(elapsedMs: number, periodMs = SHIMMER_PERIOD_MS) {
  if (periodMs <= 0) return SHIMMER_BASE_OPACITY;
  const phase = (((elapsedMs % periodMs) + periodMs) % periodMs) / periodMs;
  const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  return SHIMMER_BASE_OPACITY + (SHIMMER_PEAK_OPACITY - SHIMMER_BASE_OPACITY) * wave;
}

export function sleeveSize(viewportWidth: number, viewportHeight: number, crateWidth: number) {
  if (viewportWidth >= 720) {
    return Math.max(128, Math.min(272, Math.round(crateWidth * 0.66), viewportHeight - 230));
  }
  return Math.max(128, Math.min(SLEEVE_REFERENCE_PX, Math.round(crateWidth * 0.55), viewportHeight - 450));
}

export function crateSlot(offset: number): CrateSlot {
  const abs = Math.abs(offset);
  const side = Math.sign(offset);
  const near = Math.min(1, abs);
  const far = Math.max(0, abs - 1);
  const spread = near * 148 + far * 46 + Math.sin(near * Math.PI) * 18;
  return {
    offset,
    shift: (side * spread) / SLEEVE_REFERENCE_PX,
    depth: abs < 1 ? (1 - abs) * 34 - abs * 64 : -64 - far * 18,
    rotateY: side === 0 ? 0 : -side * near * 52,
    scale: abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04),
    zIndex: 100 - Math.round(abs * 12),
    shade: Math.min(0.68, near * 0.36 + far * 0.06),
    peek: Math.max(0, 1 - abs * 1.6),
    lit: Math.max(0, 1 - abs * 1.15),
    opacity: unit(CRATE_RADIUS + 0.5 - abs),
  };
}

export const VEIL_MARGIN_PX = 24;
export const VEIL_DURATION_MS = 380;
export const MIN_HOLD_MS = 260;
export const REVEAL_MS = 320;
export const REVEAL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const ABORT_MS = 200;
export const CALM_FADE_MS = 220;
export const HAIRLINE_MAX_OPACITY = 0.14;
export const SHIMMER_PERIOD_MS = 2200;
export const SHIMMER_BASE_OPACITY = 0.03;
export const SHIMMER_PEAK_OPACITY = 0.075;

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

function alignLaunchParts(node: HTMLElement) {
  const report = document.querySelector('main.canvas');
  if (!report) return [];
  const offsets = ['.crate', '.now-playing', '.rail-block'].flatMap(selector => {
    const source = node.querySelector<HTMLElement>(selector + '.is-in');
    const target = report.querySelector<HTMLElement>(selector);
    if (!source || !target) return [];
    for (const entry of source.getAnimations()) entry.pause();
    const dy = target.getBoundingClientRect().top - source.getBoundingClientRect().top;
    return Math.abs(dy) < 0.5 ? [] : [{ source, dy }];
  });
  return offsets.map(({ source, dy }) => source.animate([
    { transform: 'translateY(0)' },
    { transform: `translateY(${dy}px)` },
  ], { duration: REVEAL_MS / 2, easing: REVEAL_EASING, fill: 'forwards' }));
}

export function releaseLaunch(
  node: HTMLElement,
  mode: 'reveal' | 'abort',
  run: { startedAt: number; calm: boolean },
  finish: () => void,
) {
  if (typeof node.animate !== 'function') {
    finish();
    return;
  }
  const reveal = mode === 'reveal';
  if (!reveal) {
    for (const animation of node.getAnimations({ subtree: true })) animation.pause();
  }
  const opacity = getComputedStyle(node).opacity;
  const alignment = reveal && !run.calm ? alignLaunchParts(node) : [];
  const fade = node.animate([
    { opacity, pointerEvents: 'auto' },
    { opacity: 0, pointerEvents: 'none' },
  ], {
    delay: reveal ? revealHoldDelay(performance.now() - run.startedAt, run.calm) : 0,
    duration: reveal ? REVEAL_MS : ABORT_MS,
    easing: reveal ? REVEAL_EASING : 'cubic-bezier(0.4, 0, 0.2, 1)',
    fill: 'both',
  });
  fade.onfinish = finish;
  fade.oncancel = finish;
  return () => {
    fade.onfinish = null;
    fade.oncancel = null;
    fade.cancel();
    for (const animation of alignment) animation.cancel();
  };
}

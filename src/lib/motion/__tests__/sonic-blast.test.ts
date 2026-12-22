import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ABORT_MS,
  CALM_FADE_MS,
  HAIRLINE_MAX_OPACITY,
  MIN_HOLD_MS,
  REVEAL_MS,
  SHIMMER_BASE_OPACITY,
  SHIMMER_PEAK_OPACITY,
  SHIMMER_PERIOD_MS,
  VEIL_DURATION_MS,
  VEIL_MARGIN_PX,
  calmShimmerOpacity,
  cubicBezier,
  editorialEase,
  hairlineRingOpacity,
  maxCornerDistance,
  releaseLaunch,
  revealHoldDelay,
  veilRadius,
  veilReach,
} from '../sonic-blast';

const PHONE = { width: 390, height: 844 };

describe('veil reach', () => {
  it('measures the exact distance to the farthest viewport corner', () => {
    expect(maxCornerDistance(0, 0, 300, 400)).toBe(500);
    expect(maxCornerDistance(300, 400, 300, 400)).toBe(500);
    expect(maxCornerDistance(150, 200, 300, 400)).toBe(250);
    expect(maxCornerDistance(195, 660, PHONE.width, PHONE.height)).toBeCloseTo(Math.hypot(195, 660), 9);
  });

  it('still covers the viewport when the origin sits outside it', () => {
    expect(maxCornerDistance(-100, 0, 300, 400)).toBeCloseTo(Math.hypot(400, 400), 9);
  });

  it('adds a safety margin beyond the farthest corner', () => {
    expect(veilReach(0, 0, 300, 400)).toBe(500 + VEIL_MARGIN_PX);
  });
});

describe('editorial easing', () => {
  it('matches the cubic-bezier(0.22, 1, 0.36, 1) curve', () => {
    expect(editorialEase(-0.2)).toBe(0);
    expect(editorialEase(0)).toBe(0);
    expect(editorialEase(1)).toBe(1);
    expect(editorialEase(1.4)).toBe(1);
    expect(editorialEase(0.5)).toBeGreaterThan(0.9);
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const t of [0.1, 0.33, 0.5, 0.9]) expect(linear(t)).toBeCloseTo(t, 5);
    const standard = cubicBezier(0.42, 0, 0.58, 1);
    expect(standard(0.5)).toBeCloseTo(0.5, 5);
    expect(standard(0.25)).toBeCloseTo(1 - standard(0.75), 5);
  });
});

describe('quiet veil expansion', () => {
  const maxRadius = veilReach(195, 660, PHONE.width, PHONE.height);

  it('starts at zero and smoothly reaches the full viewport radius', () => {
    expect(veilRadius(-20, maxRadius)).toBe(0);
    expect(veilRadius(0, maxRadius)).toBe(0);
    expect(veilRadius(VEIL_DURATION_MS, maxRadius)).toBe(maxRadius);
    expect(veilRadius(VEIL_DURATION_MS * 2, maxRadius)).toBe(maxRadius);
  });

  it('expands monotonically with editorial deceleration', () => {
    let previous = 0;
    let previousStep = Infinity;
    for (let step = 1; step <= 38; step += 1) {
      const radius = veilRadius((step / 38) * VEIL_DURATION_MS, maxRadius);
      expect(radius).toBeGreaterThan(previous);
      expect(radius - previous).toBeLessThan(previousStep + 1e-6);
      previousStep = radius - previous;
      previous = radius;
    }
  });

  it('handles degenerate radii and durations cleanly', () => {
    expect(veilRadius(100, 0)).toBe(0);
    expect(veilRadius(100, maxRadius, 0)).toBe(maxRadius);
  });
});

describe('whisper hairline ring', () => {
  it('stays invisible at the boundaries and caps opacity at 0.14', () => {
    expect(hairlineRingOpacity(-10)).toBe(0);
    expect(hairlineRingOpacity(0)).toBe(0);
    expect(hairlineRingOpacity(VEIL_DURATION_MS)).toBe(0);
    expect(hairlineRingOpacity(VEIL_DURATION_MS + 100)).toBe(0);
    expect(hairlineRingOpacity(100, 0)).toBe(0);

    let peak = 0;
    for (let elapsed = 1; elapsed < VEIL_DURATION_MS; elapsed += 4) {
      const opacity = hairlineRingOpacity(elapsed);
      expect(opacity).toBeGreaterThanOrEqual(0);
      expect(opacity).toBeLessThanOrEqual(HAIRLINE_MAX_OPACITY);
      peak = Math.max(peak, opacity);
    }
    expect(peak).toBeGreaterThan(0.1);
  });

  it('fades cleanly downward as the veil unfolds', () => {
    const early = hairlineRingOpacity(40);
    const mid = hairlineRingOpacity(180);
    const late = hairlineRingOpacity(320);
    expect(early).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(late);
    expect(late).toBeGreaterThan(0);
  });
});

describe('exit timing', () => {
  it('holds only when a fast reveal finishes before the minimum dwell', () => {
    expect(revealHoldDelay(0, false)).toBe(MIN_HOLD_MS);
    expect(revealHoldDelay(100, false)).toBe(MIN_HOLD_MS - 100);
    expect(revealHoldDelay(MIN_HOLD_MS, false)).toBe(0);
    expect(revealHoldDelay(MIN_HOLD_MS + 200, false)).toBe(0);
    expect(revealHoldDelay(40, true)).toBe(0);
    expect(revealHoldDelay(-50, false)).toBe(MIN_HOLD_MS);
  });

  it('keeps reveal, abort, and calm transitions brief and restrained', () => {
    expect(VEIL_DURATION_MS).toBe(380);
    expect(MIN_HOLD_MS).toBe(260);
    expect(REVEAL_MS).toBe(320);
    expect(ABORT_MS).toBe(200);
    expect(CALM_FADE_MS).toBeGreaterThan(0);
  });
});

describe('calm luminance shimmer', () => {
  it('oscillates smoothly between 0.03 and 0.075 across its 2.2s period', () => {
    expect(calmShimmerOpacity(0)).toBeCloseTo(SHIMMER_BASE_OPACITY, 9);
    expect(calmShimmerOpacity(SHIMMER_PERIOD_MS / 2)).toBeCloseTo(SHIMMER_PEAK_OPACITY, 9);
    expect(calmShimmerOpacity(SHIMMER_PERIOD_MS)).toBeCloseTo(SHIMMER_BASE_OPACITY, 9);
    expect(calmShimmerOpacity(300)).toBeCloseTo(calmShimmerOpacity(300 + SHIMMER_PERIOD_MS), 9);
    expect(calmShimmerOpacity(-SHIMMER_PERIOD_MS / 2)).toBeCloseTo(SHIMMER_PEAK_OPACITY, 9);
    expect(calmShimmerOpacity(500, 0)).toBe(SHIMMER_BASE_OPACITY);
  });

  it('stays strictly within the quiet monochrome bounds', () => {
    for (let elapsed = 0; elapsed <= SHIMMER_PERIOD_MS; elapsed += 25) {
      const opacity = calmShimmerOpacity(elapsed);
      expect(opacity).toBeGreaterThanOrEqual(SHIMMER_BASE_OPACITY - 1e-9);
      expect(opacity).toBeLessThanOrEqual(SHIMMER_PEAK_OPACITY + 1e-9);
    }
  });
});

describe('launch handoff', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stage() {
    const fade = { onfinish: null as (() => void) | null, oncancel: null as (() => void) | null, cancel: vi.fn() };
    const move = { cancel: vi.fn() };
    const rise = { pause: vi.fn() };
    const crate = {
      getBoundingClientRect: () => ({ top: 140 }),
      animate: vi.fn(() => move),
      getAnimations: () => [rise],
    };
    const target = { getBoundingClientRect: () => ({ top: 174 }) };
    const pause = vi.fn();
    const node = {
      animate: vi.fn(() => fade),
      getAnimations: () => [{ pause }],
      querySelector: (selector: string) => selector === '.crate.is-in' ? crate : null,
    };
    const report = { querySelector: (selector: string) => selector === '.crate' ? target : null };
    vi.stubGlobal('document', { querySelector: () => report });
    vi.stubGlobal('getComputedStyle', () => ({ opacity: '0.8' }));
    vi.stubGlobal('performance', { now: () => 80 });
    const finish = vi.fn();
    const release = (mode: 'abort' | 'reveal', calm = false) =>
      releaseLaunch(node as unknown as HTMLElement, mode, { startedAt: 0, calm }, finish);
    return { node, release, fade, move, crate, pause, finish };
  }

  it('aligns visible placeholders and releases input with the actual fade', () => {
    const { node, release, fade, finish, crate } = stage();
    release('reveal');
    expect(crate.getAnimations()[0].pause).toHaveBeenCalledOnce();
    expect(crate.animate).toHaveBeenCalledWith([
      { transform: 'translateY(0)' }, { transform: 'translateY(34px)' },
    ], expect.objectContaining({ fill: 'forwards' }));
    expect(node.animate).toHaveBeenCalledWith([
      { opacity: '0.8', pointerEvents: 'auto' }, { opacity: 0, pointerEvents: 'none' },
    ], expect.objectContaining({ delay: MIN_HOLD_MS - 80, duration: REVEAL_MS }));
    expect(finish).not.toHaveBeenCalled();
    fade.onfinish?.();
    expect(finish).toHaveBeenCalledOnce();
  });

  it('freezes the blast on a failed connection and fades without a hold', () => {
    const { node, release, pause, crate } = stage();
    release('abort');
    expect(pause).toHaveBeenCalledOnce();
    expect(crate.animate).not.toHaveBeenCalled();
    expect(node.animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ delay: 0, duration: ABORT_MS }));
  });

  it('skips spatial adjustment and the hold for reduced motion', () => {
    const { node, release, crate } = stage();
    release('reveal', true);
    expect(crate.animate).not.toHaveBeenCalled();
    expect(node.animate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ delay: 0 }));
  });

  it('stops both animations on a restart without completing the previous run', () => {
    const { release, fade, move, finish } = stage();
    release('reveal')?.();
    expect(fade.cancel).toHaveBeenCalledOnce();
    expect(move.cancel).toHaveBeenCalledOnce();
    expect(fade.onfinish).toBeNull();
    expect(fade.oncancel).toBeNull();
    expect(finish).not.toHaveBeenCalled();
  });
});

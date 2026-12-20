import { describe, expect, it } from 'vitest';
import {
  ABORT_MS,
  CALM_FADE_MS,
  EMERGE_END_MS,
  EMERGE_START_MS,
  HAIRLINE_MAX_OPACITY,
  MIN_HOLD_MS,
  REVEAL_MS,
  SHIMMER_BASE_OPACITY,
  SHIMMER_PEAK_OPACITY,
  SHIMMER_PERIOD_MS,
  SLEEVE_REFERENCE_PX,
  VEIL_DURATION_MS,
  VEIL_MARGIN_PX,
  calmShimmerOpacity,
  crateSlot,
  cubicBezier,
  editorialEase,
  hairlineRingOpacity,
  maxCornerDistance,
  revealHoldDelay,
  skeletonEmergence,
  sleeveSize,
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

describe('skeleton emergence and exit timing', () => {
  it('holds briefly, then eases smoothly to full visibility', () => {
    expect(skeletonEmergence(0)).toBe(0);
    expect(skeletonEmergence(EMERGE_START_MS)).toBe(0);
    expect(skeletonEmergence(EMERGE_END_MS)).toBe(1);
    expect(skeletonEmergence(EMERGE_END_MS + 1000)).toBe(1);
    for (let elapsed = EMERGE_START_MS; elapsed < EMERGE_END_MS; elapsed += 10) {
      expect(skeletonEmergence(elapsed + 10)).toBeGreaterThanOrEqual(skeletonEmergence(elapsed));
    }
  });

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

describe('record crate silhouette', () => {
  it('sizes the hero sleeve like Slide 01', () => {
    expect(sleeveSize(390, 844, 399)).toBe(SLEEVE_REFERENCE_PX);
    expect(sleeveSize(360, 640, 372)).toBe(190);
    expect(sleeveSize(320, 480, 340)).toBe(128);
    expect(sleeveSize(1280, 800, 470)).toBe(272);
    expect(sleeveSize(1280, 420, 470)).toBe(190);
  });

  it('places the sleeves exactly like the cover-flow at rest', () => {
    const hero = crateSlot(0);
    expect(hero).toMatchObject({ shift: 0, depth: 34, rotateY: 0, scale: 1, zIndex: 100, shade: 0, peek: 1, lit: 1, opacity: 1 });
    const first = crateSlot(1);
    expect(first.shift * SLEEVE_REFERENCE_PX).toBeCloseTo(148, 9);
    expect(first.rotateY).toBe(-52);
    expect(first.scale).toBeCloseTo(0.86, 9);
    expect(first.depth).toBe(-64);
    expect(crateSlot(-1).rotateY).toBe(52);
    expect(crateSlot(3).shift * SLEEVE_REFERENCE_PX).toBeCloseTo(240, 9);
    expect(crateSlot(6).opacity).toBe(0.5);
    expect(crateSlot(6).scale).toBe(0.72);
  });
});

import { describe, expect, it } from 'vitest';
import { createScrollLock } from '../scroll-lock';
import {
  DISMISS_DISTANCE,
  FLICK_VELOCITY,
  MAX_STRETCH,
  SHEET_EASING,
  TAP_TOLERANCE,
  cubicBezier,
  dismissThreshold,
  dragPose,
  gestureIntent,
  hasScrollRoom,
  isTap,
  overdragFor,
  releaseVelocity,
  restingPosition,
  rubberBand,
  sheetEase,
  shouldDismiss,
  veilOpacity,
} from '../sheet-physics';

describe('sheet easing', () => {
  it('uses the drawer Bézier curve instead of a linear ramp', () => {
    expect(SHEET_EASING).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
    expect(sheetEase(0)).toBe(0);
    expect(sheetEase(1)).toBe(1);
    expect(sheetEase(0.25)).toBeGreaterThan(0.5);
  });

  it('matches the reference CSS ease curve', () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0.5)).toBeCloseTo(0.8024, 3);
  });

  it('is monotonic across the whole range', () => {
    let previous = 0;
    for (let step = 1; step <= 100; step++) {
      const value = sheetEase(step / 100);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  });
});

describe('rubber-band stretch', () => {
  it('never stretches for downward or zero overdrag', () => {
    expect(rubberBand(0)).toBe(0);
    expect(rubberBand(-40)).toBe(0);
  });

  it('grows with diminishing returns and stays below the cap', () => {
    const small = rubberBand(20);
    const medium = rubberBand(80);
    const huge = rubberBand(4000);
    expect(small).toBeGreaterThan(0);
    expect(medium).toBeGreaterThan(small);
    expect(medium - small).toBeLessThan(80 - 20);
    expect(huge).toBeLessThanOrEqual(MAX_STRETCH);
    expect(huge).toBeGreaterThan(MAX_STRETCH - 1);
  });

  it('inverts back to the overdrag that produced it', () => {
    for (const overdrag of [5, 40, 120, 260]) {
      expect(overdragFor(rubberBand(overdrag))).toBeCloseTo(overdrag, 6);
    }
    expect(overdragFor(0)).toBe(0);
    expect(Number.isFinite(overdragFor(MAX_STRETCH))).toBe(true);
  });
});

describe('drag pose', () => {
  it('translates downward drags one-to-one without stretching', () => {
    expect(dragPose(72, 'handle')).toEqual({ offset: 72, stretch: 0 });
    expect(dragPose(72, 'content')).toEqual({ offset: 72, stretch: 0 });
  });

  it('stretches upward handle drags instead of lifting the sheet', () => {
    const pose = dragPose(-60, 'handle');
    expect(pose.offset).toBe(0);
    expect(pose.stretch).toBeCloseTo(rubberBand(60), 6);
  });

  it('keeps content drags anchored when they reverse past rest', () => {
    expect(dragPose(-60, 'content')).toEqual({ offset: 0, stretch: 0 });
  });

  it('resumes from the live pose without a jump', () => {
    expect(restingPosition(48, 0)).toBe(48);
    const stretch = rubberBand(90);
    expect(dragPose(restingPosition(0, stretch), 'handle').stretch).toBeCloseTo(stretch, 6);
  });
});

describe('backdrop veil', () => {
  it('fades proportionally with the downward offset', () => {
    expect(veilOpacity(0, 400)).toBe(1);
    expect(veilOpacity(100, 400)).toBeCloseTo(0.75);
    expect(veilOpacity(800, 400)).toBe(0);
    expect(veilOpacity(50, 0)).toBe(1);
  });
});

describe('release velocity', () => {
  it('measures px/ms over the trailing window', () => {
    const samples = [
      { t: 0, y: 0 },
      { t: 200, y: 10 },
      { t: 260, y: 40 },
      { t: 300, y: 70 },
    ];
    expect(releaseVelocity(samples, 100)).toBeCloseTo((70 - 10) / (300 - 200));
  });

  it('returns zero without enough samples', () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ t: 10, y: 10 }])).toBe(0);
  });
});

describe('dismiss decision', () => {
  it('uses the shorter of the fixed distance and the height share', () => {
    expect(dismissThreshold(1000)).toBe(DISMISS_DISTANCE);
    expect(dismissThreshold(200)).toBeCloseTo(56);
    expect(dismissThreshold(0)).toBe(DISMISS_DISTANCE);
  });

  it('dismisses past the threshold and snaps back before it', () => {
    expect(shouldDismiss({ offset: 95, height: 600, velocity: 0 })).toBe(true);
    expect(shouldDismiss({ offset: 60, height: 600, velocity: 0 })).toBe(false);
    expect(shouldDismiss({ offset: 60, height: 200, velocity: 0 })).toBe(true);
  });

  it('dismisses on a downward flick and cancels on an upward one', () => {
    expect(shouldDismiss({ offset: 20, height: 600, velocity: FLICK_VELOCITY + 0.1 })).toBe(true);
    expect(shouldDismiss({ offset: 4, height: 600, velocity: FLICK_VELOCITY + 0.1 })).toBe(false);
    expect(shouldDismiss({ offset: 200, height: 600, velocity: -FLICK_VELOCITY - 0.1 })).toBe(false);
  });

  it('never dismisses from an upward stretch', () => {
    expect(shouldDismiss({ offset: 0, height: 600, velocity: 2 })).toBe(false);
  });
});

describe('backdrop taps', () => {
  it('accepts only minimal movement', () => {
    expect(isTap(0, 0)).toBe(true);
    expect(isTap(3, 4)).toBe(true);
    expect(isTap(TAP_TOLERANCE, 0)).toBe(false);
    expect(isTap(0, 40)).toBe(false);
  });
});

describe('scroll room', () => {
  const metrics = (position: number) => ({ position, viewport: 300, extent: 900 });

  it('reports room toward the top only when scrolled', () => {
    expect(hasScrollRoom(metrics(0), -10)).toBe(false);
    expect(hasScrollRoom(metrics(1), -10)).toBe(true);
  });

  it('reports room toward the bottom until the end', () => {
    expect(hasScrollRoom(metrics(0), 10)).toBe(true);
    expect(hasScrollRoom(metrics(600), 10)).toBe(false);
  });

  it('has no room without a direction', () => {
    expect(hasScrollRoom(metrics(200), 0)).toBe(false);
  });
});

describe('gesture intent', () => {
  const base = { dx: 0, dy: 20, scrolled: false, scrollable: false };

  it('never moves anything from the backdrop', () => {
    expect(gestureIntent({ ...base, zone: 'backdrop' })).toBe('block');
    expect(gestureIntent({ ...base, zone: 'backdrop', dy: -20, scrollable: true })).toBe('block');
  });

  it('drags vertically in both directions from the handle', () => {
    expect(gestureIntent({ ...base, zone: 'handle' })).toBe('drag');
    expect(gestureIntent({ ...base, zone: 'handle', dy: -20 })).toBe('drag');
    expect(gestureIntent({ ...base, zone: 'handle', dx: 30, dy: 5 })).toBe('block');
  });

  it('drags content only downward from the top', () => {
    expect(gestureIntent({ ...base, zone: 'content' })).toBe('drag');
    expect(gestureIntent({ ...base, zone: 'content', scrolled: true, scrollable: true })).toBe('scroll');
  });

  it('leaves upward content gestures to native scrolling', () => {
    expect(gestureIntent({ ...base, zone: 'content', dy: -20, scrollable: true })).toBe('scroll');
    expect(gestureIntent({ ...base, zone: 'content', dy: -20 })).toBe('block');
  });

  it('leaves horizontal content gestures to nested scrollers', () => {
    expect(gestureIntent({ ...base, zone: 'content', dx: 30, dy: 4, scrollable: true })).toBe('scroll');
    expect(gestureIntent({ ...base, zone: 'content', dx: 30, dy: 4 })).toBe('block');
  });
});

describe('scroll lock', () => {
  function harness() {
    const events: string[] = [];
    const acquire = createScrollLock(() => {
      events.push('freeze');
      return () => events.push('thaw');
    });
    return { events, acquire };
  }

  it('freezes once for overlapping holders and thaws after the last release', () => {
    const { events, acquire } = harness();
    const closing = acquire();
    const opening = acquire();
    expect(events).toEqual(['freeze']);
    closing();
    expect(events).toEqual(['freeze']);
    opening();
    expect(events).toEqual(['freeze', 'thaw']);
  });

  it('ignores repeated releases from the same holder', () => {
    const { events, acquire } = harness();
    const first = acquire();
    const second = acquire();
    first();
    first();
    expect(events).toEqual(['freeze']);
    second();
    expect(events).toEqual(['freeze', 'thaw']);
  });

  it('freezes again after a full release', () => {
    const { events, acquire } = harness();
    acquire()();
    acquire()();
    expect(events).toEqual(['freeze', 'thaw', 'freeze', 'thaw']);
  });
});

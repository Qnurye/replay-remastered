import { describe, expect, it } from 'vitest';
import {
  BLAST_END_MS,
  BLAST_MARGIN_PX,
  CANVAS_END_MS,
  CHORD,
  EMERGE_END_MS,
  EMERGE_START_MS,
  LIT_LEAD_MS,
  MIN_BLAST_MS,
  PRIMARY,
  PULSE_EPOCH_MS,
  PULSE_PERIOD_MS,
  RINGS,
  SLEEVE_REFERENCE_PX,
  acousticWaveOffset,
  auraPulse,
  blastReach,
  crateSlot,
  createBlastScene,
  cubicBezier,
  editorialEase,
  grooveField,
  grooveIntensity,
  harmonicRingState,
  ignitionState,
  maxCornerDistance,
  paintAura,
  paintSonicBlast,
  primaryArrival,
  pulseLitDelay,
  shockwaveArrival,
  shockwaveRadius,
  skeletonEmergence,
  sleeveSize,
  veilRadius,
  wakeDelay,
} from '../sonic-blast';

const PHONE = { width: 390, height: 844 };

function recorder() {
  const calls: string[] = [];
  const gradient = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(store, key: string) {
      if (key in store) return store[key];
      if (key === 'createRadialGradient') {
        return (...args: number[]) => {
          if (args.some((value) => !Number.isFinite(value) || value < 0)) throw new Error(`bad gradient ${args}`);
          calls.push(key);
          return gradient;
        };
      }
      return () => {
        calls.push(key);
      };
    },
    set(store, key: string, value) {
      store[key] = value;
      if (key === 'globalCompositeOperation') calls.push(`composite:${value}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('sonic blast reach', () => {
  it('measures the exact distance to the farthest viewport corner', () => {
    expect(maxCornerDistance(0, 0, 300, 400)).toBe(500);
    expect(maxCornerDistance(300, 400, 300, 400)).toBe(500);
    expect(maxCornerDistance(150, 200, 300, 400)).toBe(250);
    expect(maxCornerDistance(195, 660, PHONE.width, PHONE.height)).toBeCloseTo(Math.hypot(195, 660), 9);
  });

  it('still covers the viewport when the origin sits outside it', () => {
    expect(maxCornerDistance(-100, 0, 300, 400)).toBeCloseTo(Math.hypot(400, 400), 9);
  });

  it('adds a safety margin so the crest leaves the screen entirely', () => {
    expect(blastReach(0, 0, 300, 400)).toBe(500 + BLAST_MARGIN_PX);
  });
});

describe('shockwave expansion', () => {
  const maxRadius = 700;
  const duration = 540;

  it('starts at the origin and lands exactly on the max radius', () => {
    expect(shockwaveRadius(-20, maxRadius, duration)).toBe(0);
    expect(shockwaveRadius(0, maxRadius, duration)).toBe(0);
    expect(shockwaveRadius(duration, maxRadius, duration)).toBe(maxRadius);
    expect(shockwaveRadius(duration * 3, maxRadius, duration)).toBe(maxRadius);
  });

  it('launches explosively and decelerates without ever reversing', () => {
    const early = shockwaveRadius(duration * 0.1, maxRadius, duration);
    expect(early / maxRadius).toBeGreaterThan(0.3);
    let previous = 0;
    let previousStep = Infinity;
    for (let step = 1; step <= 54; step += 1) {
      const radius = shockwaveRadius((step / 54) * duration, maxRadius, duration);
      expect(radius).toBeGreaterThan(previous);
      expect(radius - previous).toBeLessThan(previousStep + 1e-9);
      previousStep = radius - previous;
      previous = radius;
    }
  });

  it('is not linear', () => {
    const half = shockwaveRadius(duration / 2, maxRadius, duration);
    expect(Math.abs(half - maxRadius / 2)).toBeGreaterThan(maxRadius * 0.2);
  });

  it('inverts the expansion to find when the crest reaches a distance', () => {
    for (const distance of [0, 40, 180, 350, 699]) {
      const arrival = shockwaveArrival(distance, maxRadius, duration);
      expect(shockwaveRadius(arrival, maxRadius, duration)).toBeCloseTo(distance, 6);
    }
    expect(shockwaveArrival(maxRadius * 2, maxRadius, duration)).toBe(duration);
  });

  it('gracefully handles degenerate inputs', () => {
    expect(shockwaveRadius(100, 0, duration)).toBe(0);
    expect(shockwaveRadius(100, maxRadius, 0)).toBe(maxRadius);
    expect(shockwaveArrival(100, 0, duration)).toBe(0);
  });
});

describe('harmonic rings', () => {
  const maxRadius = 736;

  it('tunes the trailing ripples to a major chord', () => {
    expect(RINGS).toHaveLength(CHORD.length);
    expect(RINGS.map((ring) => ring.reach)).toEqual([1, 4 / 5, 4 / 6, 4 / 8, 4 / 10]);
    RINGS.slice(1).forEach((ring, index) => expect(ring.delayMs).toBeGreaterThan(RINGS[index].delayMs));
  });

  it('keeps every wavefront inside the detonation phase', () => {
    for (const ring of RINGS) expect(ring.delayMs + ring.durationMs).toBeLessThanOrEqual(BLAST_END_MS);
    expect(PRIMARY.delayMs).toBe(40);
  });

  it('is silent before a ring launches and after it dissipates', () => {
    RINGS.forEach((ring, index) => {
      expect(harmonicRingState(ring.delayMs, index, maxRadius)).toEqual({ radius: 0, opacity: 0, lineWidth: 0, chroma: 0 });
      const after = harmonicRingState(ring.delayMs + ring.durationMs, index, maxRadius);
      expect(after.opacity).toBe(0);
      expect(after.radius).toBeCloseTo(maxRadius * ring.reach, 6);
    });
    expect(harmonicRingState(200, 99, maxRadius).opacity).toBe(0);
  });

  it('trails the primary crest, thins out and loses chromatic split as it travels', () => {
    for (let elapsed = 90; elapsed < 560; elapsed += 30) {
      const primary = harmonicRingState(elapsed, 0, maxRadius);
      for (let index = 1; index < RINGS.length; index += 1) {
        expect(harmonicRingState(elapsed, index, maxRadius).radius).toBeLessThan(primary.radius);
      }
    }
    const early = harmonicRingState(80, 0, maxRadius);
    const late = harmonicRingState(480, 0, maxRadius);
    expect(early.lineWidth).toBeGreaterThan(late.lineWidth);
    expect(early.chroma).toBeGreaterThan(late.chroma);
    expect(early.opacity).toBeGreaterThan(late.opacity);
    expect(early.opacity).toBeLessThanOrEqual(1);
  });

  it('peaks quickly after ignition', () => {
    const peak = Math.max(...Array.from({ length: 30 }, (_, step) => harmonicRingState(40 + step * 4, 0, maxRadius).opacity));
    expect(peak).toBeGreaterThan(0.85);
  });
});

describe('ignition flash', () => {
  it('blooms instantly and has mostly faded once the shockwave takes over', () => {
    expect(ignitionState(0, 700).intensity).toBe(0);
    expect(ignitionState(18, 700).intensity).toBeCloseTo(1, 6);
    expect(ignitionState(90, 700).intensity).toBeLessThan(0.6);
    expect(ignitionState(400, 700).intensity).toBeLessThan(0.03);
    expect(ignitionState(90, 700).radius).toBeGreaterThan(ignitionState(30, 700).radius);
  });
});

describe('dark veil', () => {
  it('follows just behind the primary crest and finally covers the whole viewport', () => {
    const maxRadius = blastReach(195, 660, PHONE.width, PHONE.height);
    expect(veilRadius(PRIMARY.delayMs, maxRadius)).toBe(0);
    for (let elapsed = 80; elapsed < PRIMARY.delayMs + PRIMARY.durationMs; elapsed += 20) {
      const crest = harmonicRingState(elapsed, 0, maxRadius).radius;
      expect(veilRadius(elapsed, maxRadius)).toBeLessThan(crest);
    }
    expect(veilRadius(PRIMARY.delayMs + PRIMARY.durationMs, maxRadius)).toBe(maxRadius);
    expect(veilRadius(PRIMARY.delayMs + PRIMARY.durationMs - 1, maxRadius)).toBeGreaterThan(maxCornerDistance(195, 660, PHONE.width, PHONE.height));
  });
});

describe('skeleton emergence', () => {
  it('holds until the morph phase, then eases to rest', () => {
    expect(skeletonEmergence(0)).toBe(0);
    expect(skeletonEmergence(EMERGE_START_MS)).toBe(0);
    expect(skeletonEmergence(EMERGE_END_MS)).toBe(1);
    expect(skeletonEmergence(EMERGE_END_MS + 5000)).toBe(1);
    const quarter = skeletonEmergence(EMERGE_START_MS + (EMERGE_END_MS - EMERGE_START_MS) / 4);
    expect(quarter).toBeGreaterThan(0.5);
    for (let elapsed = EMERGE_START_MS; elapsed < EMERGE_END_MS; elapsed += 10) {
      expect(skeletonEmergence(elapsed + 10)).toBeGreaterThanOrEqual(skeletonEmergence(elapsed));
    }
  });

  it('lets each element rise only once the crest has swept past it', () => {
    const maxRadius = 736;
    expect(wakeDelay(0, maxRadius)).toBe(EMERGE_START_MS);
    const far = wakeDelay(700, maxRadius);
    expect(far).toBeCloseTo(primaryArrival(700, maxRadius), 9);
    expect(far).toBeGreaterThan(EMERGE_START_MS);
    expect(wakeDelay(700, maxRadius, 30)).toBeCloseTo(far + 30, 9);
  });

  it('never lets a fast load cut the detonation short', () => {
    expect(MIN_BLAST_MS).toBeGreaterThanOrEqual(EMERGE_START_MS);
    expect(MIN_BLAST_MS).toBeLessThan(BLAST_END_MS);
  });
});

describe('editorial easing', () => {
  it('matches the cubic-bezier(0.22, 1, 0.36, 1) curve', () => {
    expect(editorialEase(0)).toBe(0);
    expect(editorialEase(1)).toBe(1);
    expect(editorialEase(0.5)).toBeGreaterThan(0.9);
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    for (const t of [0.1, 0.33, 0.5, 0.9]) expect(linear(t)).toBeCloseTo(t, 5);
    const standard = cubicBezier(0.42, 0, 0.58, 1);
    expect(standard(0.5)).toBeCloseTo(0.5, 5);
    expect(standard(0.25)).toBeCloseTo(1 - standard(0.75), 5);
  });
});

describe('acoustic wave perturbation', () => {
  it('closes seamlessly around the circumference', () => {
    for (const harmonic of CHORD) {
      for (const time of [0, 0.13, 0.4]) {
        expect(acousticWaveOffset(0, time, harmonic, 6)).toBeCloseTo(acousticWaveOffset(Math.PI * 2, time, harmonic, 6), 9);
      }
    }
  });

  it('stays within the requested amplitude', () => {
    for (let step = 0; step < 720; step += 1) {
      const angle = (step / 720) * Math.PI * 2;
      expect(Math.abs(acousticWaveOffset(angle, step / 97, 5, 4))).toBeLessThanOrEqual(4 + 1e-9);
    }
  });

  it('is flat without amplitude and alive over time', () => {
    expect(acousticWaveOffset(1.2, 0.3, 6, 0)).toBe(0);
    expect(acousticWaveOffset(1.2, 0, 6, 5)).not.toBeCloseTo(acousticWaveOffset(1.2, 0.2, 6, 5), 3);
  });

  it('rounds fractional harmonics so the ring still closes', () => {
    expect(acousticWaveOffset(0, 0.2, 4.6, 3)).toBeCloseTo(acousticWaveOffset(Math.PI * 2, 0.2, 4.6, 3), 9);
  });
});

describe('groove field', () => {
  it('is deterministic and spans the whole blast area', () => {
    const field = grooveField();
    expect(grooveField()).toEqual(field);
    expect(field.filter((groove) => groove.kind === 'tick')).toHaveLength(132);
    expect(field.filter((groove) => groove.kind === 'arc')).toHaveLength(72);
    for (const groove of field) {
      expect(groove.reach).toBeGreaterThan(0);
      expect(groove.reach).toBeLessThan(1);
      expect(groove.tone).toBeGreaterThanOrEqual(0);
      expect(groove.tone).toBeLessThan(4);
    }
  });

  it('lights a groove as the crest passes, then lets it decay', () => {
    expect(grooveIntensity(-10)).toBe(0);
    expect(grooveIntensity(28)).toBeCloseTo(1, 6);
    expect(grooveIntensity(140)).toBeLessThan(grooveIntensity(40));
    expect(grooveIntensity(1200)).toBeLessThan(0.01);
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

describe('living pulse', () => {
  it('repeats with the pulse period and fades before reaching the far field', () => {
    expect(auraPulse(-1, 0).opacity).toBe(0);
    expect(auraPulse(600, 0)).toEqual(auraPulse(600 + PULSE_PERIOD_MS, 0));
    expect(auraPulse(PULSE_PERIOD_MS - 1, 0).opacity).toBe(0);
    expect(auraPulse(400, 0).opacity).toBeGreaterThan(auraPulse(400, 1).opacity);
    expect(auraPulse(100, 7).opacity).toBe(0);
  });

  it('times each skeleton sheen to the moment the aura crest reaches it', () => {
    for (const distance of [0, 120, 340]) {
      const peak = pulseLitDelay(distance) + LIT_LEAD_MS - PULSE_EPOCH_MS;
      expect(auraPulse(peak, 0).radius).toBeCloseTo(distance, 6);
    }
  });
});

describe('painting', () => {
  const scene = createBlastScene({ x: 195, y: 660, width: PHONE.width, height: PHONE.height, buttonWidth: 300, buttonHeight: 52 });

  it('builds the scene around the click origin', () => {
    expect(scene.maxRadius).toBeCloseTo(blastReach(195, 660, PHONE.width, PHONE.height), 9);
    expect(scene.grooves).toHaveLength(204);
    for (const groove of scene.grooves) expect(groove.arrival).toBeCloseTo(primaryArrival(groove.distance, scene.maxRadius), 9);
  });

  it('draws every phase of the detonation with additive light and safe gradients', () => {
    for (let elapsed = 0; elapsed < CANVAS_END_MS; elapsed += 8) {
      const { ctx, calls } = recorder();
      expect(paintSonicBlast(ctx, scene, elapsed)).toBe(true);
      expect(calls[0]).toBe('clearRect');
      if (elapsed > 0) expect(calls).toContain('composite:lighter');
      expect(calls.at(-1) === 'composite:source-over' || elapsed === 0).toBe(true);
    }
  });

  it('stops once the energy has settled into the skeleton', () => {
    const { ctx, calls } = recorder();
    expect(paintSonicBlast(ctx, scene, CANVAS_END_MS)).toBe(false);
    expect(calls).toEqual(['clearRect']);
  });

  it('paints the residual aura without invalid gradients', () => {
    for (let elapsed = -100; elapsed < PULSE_PERIOD_MS * 2; elapsed += 50) {
      const { ctx } = recorder();
      expect(() => paintAura(ctx, PHONE.width, PHONE.height, 195, 300, elapsed)).not.toThrow();
    }
  });
});

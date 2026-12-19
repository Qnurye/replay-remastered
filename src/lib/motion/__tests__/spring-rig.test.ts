import { describe, expect, it } from 'vitest';
import { createSpringRig } from '../spring-rig';

function manualFrames() {
  let queued: FrameRequestCallback | null = null;
  let clock = performance.now();
  return {
    schedule: (callback: FrameRequestCallback) => {
      queued = callback;
      return 1;
    },
    cancel: () => {
      queued = null;
    },
    pending: () => queued !== null,
    run(frames: number) {
      for (let index = 0; index < frames && queued; index += 1) {
        const callback: FrameRequestCallback = queued;
        queued = null;
        clock += 1000 / 120;
        callback(clock);
      }
    },
  };
}

describe('spring rig', () => {
  it('springs toward a target with overshoot and stops scheduling once settled', () => {
    const frames = manualFrames();
    const seen: number[] = [];
    const rig = createSpringRig({ grow: 0 }, (values) => seen.push(values.grow), frames.schedule, frames.cancel);
    rig.to('grow', 1, { dampingRatio: 0.6, response: 0.3 });
    expect(frames.pending()).toBe(true);
    frames.run(600);
    expect(frames.pending()).toBe(false);
    expect(seen.at(-1)).toBe(1);
    expect(Math.max(...seen)).toBeGreaterThan(1);
  });

  it('jumps without scheduling when set directly', () => {
    const frames = manualFrames();
    const seen: number[] = [];
    const rig = createSpringRig({ pause: 0 }, (values) => seen.push(values.pause), frames.schedule, frames.cancel);
    rig.set('pause', 1);
    expect(seen).toEqual([1]);
    expect(rig.target('pause')).toBe(1);
    expect(frames.pending()).toBe(false);
  });

  it('turns a velocity kick into a pulse that returns to rest', () => {
    const frames = manualFrames();
    const seen: number[] = [];
    const rig = createSpringRig({ press: 0 }, (values) => seen.push(values.press), frames.schedule, frames.cancel);
    rig.kick('press', 9, { dampingRatio: 0.58, response: 0.42 });
    frames.run(600);
    expect(Math.max(...seen)).toBeGreaterThan(0.2);
    expect(seen.at(-1)).toBe(0);
    rig.destroy();
    expect(frames.pending()).toBe(false);
  });
});

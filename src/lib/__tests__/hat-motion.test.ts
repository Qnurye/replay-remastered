import { expect, it } from 'vitest';
import { hatFlight, hatTransform, restingHat } from '../landing/hat-motion';

const home = { left: 32, bottom: 320, width: 56, height: 45 };

it('flies on a tap or flick and glides home after a gentle drag', () => {
  const held = { x: 97, y: 114, angle: -18 };
  const tap = hatFlight(home, 390, restingHat, null);
  const flick = hatFlight(home, 390, held, { x: -1, y: -0.6 });
  const drop = hatFlight(home, 390, held, { x: 0.1, y: 0 });
  expect(tap.fly).toBe(true);
  expect(flick.fly).toBe(true);
  expect(drop.fly).toBe(false);
  expect(drop.landing).toBeLessThan(tap.landing);
  expect(flick.frames[0].transform).toBe(drop.frames[0].transform);
  for (const { frames, landing, duration } of [tap, flick, drop]) {
    expect(frames[0].offset).toBe(0);
    expect(frames.at(-1)).toEqual({ offset: 1, transform: hatTransform(restingHat) });
    expect(frames.slice(1).every((frame, i) => frame.offset > frames[i].offset)).toBe(true);
    expect(landing).toBeLessThan(duration);
  }
});

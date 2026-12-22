import { expect, it } from 'vitest';
import { angleAround, createRibbonMotion } from '../landing/ribbon-motion';

const cruise = 0.1;

function settle(motion: ReturnType<typeof createRibbonMotion>, seconds: number) {
  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) motion.coast(1 / 60);
}

it('moves the ribbon with the finger around its center', () => {
  const motion = createRibbonMotion(cruise);
  motion.grab(1, 0.2, 0);
  motion.drag(1, 0.7, 16, 2);
  expect(motion.flow).toBeCloseTo(1);
  motion.coast(1);
  expect(motion.flow).toBeCloseTo(1);
});

it('follows a drag across the left side without jumping a full turn', () => {
  const motion = createRibbonMotion(cruise);
  motion.grab(1, Math.PI - 0.1, 0);
  motion.drag(1, -Math.PI + 0.1, 16, 1);
  expect(motion.flow).toBeCloseTo(0.2);
});

it('keeps a fling going and eases back to cruising speed', () => {
  const motion = createRibbonMotion(cruise);
  motion.grab(1, 0, 0);
  for (let step = 1; step <= 6; step++) motion.drag(1, step * 0.05, step * 16, 1);
  motion.release(1, 6 * 16);
  const released = motion.flow;
  motion.coast(1 / 60);
  expect(motion.flow - released).toBeGreaterThan(0.03);
  settle(motion, 8);
  const before = motion.flow;
  motion.coast(1);
  expect(motion.flow - before).toBeCloseTo(cruise, 2);
});

it('stops in place when the finger rests before lifting', () => {
  const motion = createRibbonMotion(cruise);
  motion.grab(1, 0, 0);
  motion.drag(1, 0.4, 16, 1);
  motion.release(1, 400);
  const released = motion.flow;
  motion.coast(1 / 60);
  expect(motion.flow - released).toBeLessThan(0.001);
});

it('ignores a second finger', () => {
  const motion = createRibbonMotion(cruise);
  motion.grab(1, 0, 0);
  motion.drag(2, 1, 16, 1);
  expect(motion.flow).toBe(0);
});

it('measures angles on the stretched ring', () => {
  expect(angleAround(2, 0, { x: 0, y: 0, stretch: 2 })).toBeCloseTo(0);
  expect(angleAround(2, 1, { x: 0, y: 0, stretch: 2 })).toBeCloseTo(Math.PI / 4);
});

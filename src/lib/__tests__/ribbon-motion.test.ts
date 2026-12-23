import { expect, it } from 'vitest';
import { angleAround, createRibbonMotion, projectPointer } from '../landing/ribbon-motion';

function settle(motion: ReturnType<typeof createRibbonMotion>, seconds: number) {
  for (let elapsed = 0; elapsed < seconds; elapsed += 1 / 60) motion.coast(1 / 60);
}

it('moves the ribbon with the finger around its center', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0.2, 0);
  for (let step = 1; step <= 5; step++) motion.drag(1, 0.2 + step * 0.1, step * 16, 2);
  expect(motion.flow).toBeCloseTo(1);
  motion.coast(1);
  expect(motion.flow).toBeCloseTo(1);
});

it('follows a drag across the left side without jumping a full turn', () => {
  const motion = createRibbonMotion();
  motion.grab(1, Math.PI - 0.1, 0);
  motion.drag(1, -Math.PI + 0.1, 16, 1);
  expect(motion.flow).toBeCloseTo(0.2);
});

it('keeps a fling going and comes to rest', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0, 0);
  for (let step = 1; step <= 6; step++) motion.drag(1, step * 0.05, step * 16, 1);
  motion.release(1, 6 * 16);
  const released = motion.flow;
  motion.coast(1 / 60);
  expect(motion.flow - released).toBeGreaterThan(0.03);
  settle(motion, 5);
  const before = motion.flow;
  motion.coast(1);
  expect(motion.flow).toBe(before);
  expect(motion.coasting).toBe(false);
});

it('stops in place when the finger rests before lifting', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0, 0);
  motion.drag(1, 0.4, 16, 1);
  motion.release(1, 400);
  const released = motion.flow;
  motion.coast(1 / 60);
  expect(motion.flow - released).toBeLessThan(0.001);
});

it('ignores a second finger', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0, 0);
  motion.grab(2, 0, 0);
  motion.drag(2, 1, 16, 1);
  motion.release(2, 24);
  expect(motion.flow).toBe(0);
  expect(motion.held).toBe(true);
});

it('measures angles on the stretched ring', () => {
  expect(angleAround(2, 0, { x: 0, y: 0, stretch: 2 })).toBeCloseTo(0);
  expect(angleAround(2, 1, { x: 0, y: 0, stretch: 2 })).toBeCloseTo(Math.PI / 4);
});

it('waits for real canvas bounds before applying a pointer received during startup', () => {
  const pointer = { x: 890, y: 490 };
  const center = { x: 0, y: 0, stretch: 1 };
  const rect = { left: 0, top: 0, width: 1280, height: 800 };
  expect(projectPointer(pointer, undefined, center)).toEqual({ x: 0, y: 0, angle: undefined });
  expect(projectPointer(pointer, { ...rect, height: 0 }, center).y).toBe(0);
  const { x, y } = projectPointer(pointer, rect, center);
  expect(x).toBeCloseTo(0.390625);
  expect(y).toBeCloseTo(0.225);
});

it('tracks a resting pointer across offset and resized bounds and limits captured tilt', () => {
  const pointer = { x: 850, y: 310 };
  const center = { x: 0, y: 0, stretch: 2 };
  const rect = { left: 100, top: 60, width: 1000, height: 500 };
  expect(projectPointer(pointer, rect, center)).toMatchObject({ x: 0.5, y: 0 });
  expect(projectPointer(pointer, { ...rect, width: 1500 }, center).angle).toBeUndefined();
  expect(projectPointer(pointer, { ...rect, width: 200, top: 400 }, center)).toMatchObject({ x: 1, y: -1 });
});

it.each([24, 30, 60, 120])('cruises at the same gentle speed over five seconds at %i fps', fps => {
  const motion = createRibbonMotion();
  motion.setCruising(true);
  for (let step = 0; step < fps * 5; step++) motion.coast(1 / fps);
  expect(motion.flow).toBeCloseTo(0.425, 6);
  expect(motion.cruising).toBe(true);
  expect(motion.coasting).toBe(false);
});

it('starts before the first touch, pauses under a resting finger and resumes on release', () => {
  const motion = createRibbonMotion();
  motion.setCruising(true);
  settle(motion, 1);
  const beforeTouch = motion.flow;
  expect(beforeTouch).toBeGreaterThan(0);
  motion.grab(1, 0, 1000);
  settle(motion, 1);
  expect(motion.flow).toBe(beforeTouch);
  motion.release(1, 2000);
  settle(motion, 2);
  expect(motion.flow).toBeGreaterThan(beforeTouch);
  expect(motion.cruising).toBe(true);
});

it('parks when cruise is disabled and resumes without catching up missed frames', () => {
  const motion = createRibbonMotion();
  motion.setCruising(true);
  motion.grab(1, 0, 0);
  motion.drag(1, 0.1, 16, 1);
  motion.release(1, 20);
  motion.setCruising(false);
  motion.stop();
  const parked = motion.flow;
  motion.coast(60);
  expect(motion.flow).toBe(parked);
  expect(motion.cruising).toBe(false);
  motion.setCruising(true);
  motion.coast(60);
  expect(motion.flow - parked).toBeLessThan(0.007);
  expect(motion.flow).toBeGreaterThan(parked);
});

it.each([-1, 1])('follows a bounded fling in direction %i before easing back to cruise', direction => {
  const motion = createRibbonMotion();
  motion.setCruising(true);
  motion.grab(1, 0, 0);
  expect(motion.cruising).toBe(false);
  motion.drag(1, direction, 16, 2);
  expect(motion.flow * direction).toBeCloseTo(0.224);
  motion.release(1, 16);
  const released = motion.flow;
  motion.coast(1 / 60);
  expect((motion.flow - released) * direction).toBeGreaterThan(0.06);
  expect(Math.abs(motion.flow - released)).toBeLessThan(0.075);
  settle(motion, 5);
  expect(motion.cruising).toBe(true);
  const before = motion.flow;
  motion.coast(1 / 30);
  expect(motion.flow - before).toBeCloseTo(0.085 / 30, 6);
});

it('does not turn center jitter or a skipped center crossing into a jump or fling', () => {
  const motion = createRibbonMotion();
  const center = { x: 0.1, y: 0.2, stretch: 1.6 };
  motion.grab(1, 0, 0);
  motion.drag(1, 0.1, 16, 1);
  const before = motion.flow;
  for (let i = 1; i <= 12; i++) {
    motion.drag(1, angleAround(0.1 + (-1) ** i * 0.03, 0.21, center), 16 + i, 1.5);
  }
  motion.drag(1, Math.PI, 32, 1.5);
  motion.drag(1, 0.01, 48, 1.5);
  motion.release(1, 55);
  settle(motion, 1);
  expect(motion.flow).toBe(before);
});

it('rebases a held pointer without turning a layout shift into momentum', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0.5, 0);
  motion.drag(1, 0.6, 16, 1);
  motion.rebase(-0.2);
  motion.drag(1, -0.2, 32, 1);
  motion.release(1, 40);
  settle(motion, 1);
  expect(motion.flow).toBeCloseTo(0.1);
});

it('ignores stale timestamps and limits sparse or batched event displacement', () => {
  const motion = createRibbonMotion();
  motion.grab(1, 0, 10);
  motion.drag(1, 0.8, 10, 2);
  motion.drag(1, 1, 9, 2);
  expect(motion.flow).toBe(0);
  motion.drag(1, 1, 11, 2);
  expect(motion.flow).toBeCloseTo(0.014);
  motion.drag(1, 2, 500, 2);
  expect(motion.flow).toBeCloseTo(0.254);
  motion.release(1, 499);
  expect(motion.coasting).toBe(false);
});

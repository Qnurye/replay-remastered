import { describe, expect, it } from 'vitest';
import { createLensMachine, stepLensMachine } from '../liquid-lens.worker';
import { segmentPress } from '../liquid-lens-client';

import {
  createDockSimulation, createFlex, createLift, createSpring, pressDock, pullDock,
  releaseDock, retargetSpring, rubberBand, setLift, stepDockSimulation, stepFlex,
  stepLift, stepSpring, stretchBar,
} from '../rida-physics';

const tick = { type: 'tick', seconds: 1 / 120 } as const;
const press = () => stepLensMachine(createLensMachine(4, 1), { type: 'down', x: 1.2, time: 0 });

describe('liquid lens', () => {
  it('uses the pressed button and its actual width when both options are in the first half of the track', () => {
    const options = [{ value: 'a' }, { value: 'b' }];
    const press = segmentPress(options, { value: 'b', offsetWidth: 92 }, 351, 130);
    expect(press).toEqual({ index: 1, extent: 92 });
    expect(segmentPress(options, { value: 'a', offsetWidth: 82 }, 351, 45)).toEqual({ index: 0, extent: 82 });
  });

  it('clamps presses on track padding and uses the equal-width slots without a button', () => {
    const options = [{ value: 'a' }, { value: 'b' }];
    expect(segmentPress(options, null, 206, -10)).toEqual({ index: 0, extent: 100 });
    expect(segmentPress(options, null, 206, 220)).toEqual({ index: 1, extent: 100 });
    expect(segmentPress(options, null, 206, 140)).toEqual({ index: 1, extent: 100 });
  });

  it('lifts on press without moving from the selected segment', () => {
    const start = press();
    const next = stepLensMachine(start, tick);
    expect(next.targetLift).toBe(1);
    expect(next.lift).toBeGreaterThan(start.lift);
    expect(next.lift).toBeLessThan(1);
    expect(next.position).toBe(1);
    expect(next.pressed).toBe(true);
  });

  it('preserves the grab offset and stretches in the direction of travel', () => {
    const right = stepLensMachine(press(), { type: 'move', x: 2, time: 100 });
    expect(right.position).toBeCloseTo(1.8);
    expect(right.velocity).toBeCloseTo(8);
    expect(right.stretch).toBeGreaterThan(0);
    const left = stepLensMachine(right, { type: 'move', x: 1.5, time: 150 });
    expect(left.position).toBeCloseTo(1.3);
    expect(left.stretch).toBeLessThan(0);
  });

  it.each([[-0.8, -0.28, 0], [4.2, 3.28, 3]])('rubber-bands at %s and keeps elastic tension', (x, position, index) => {
    let state = stepLensMachine(press(), { type: 'move', x, time: 20 });
    expect(state.position).toBeCloseTo(position);
    for (let i = 0; i < 120; i++) state = stepLensMachine(state, tick);
    expect(state.stretch).toBeCloseTo(Math.sign(position) * 0.25);
    expect(stepLensMachine(state, { type: 'up', time: 1100 }).target).toBe(index);
  });

  it('projects a quick fling but ignores stale velocity', () => {
    const drag = stepLensMachine(press(), { type: 'move', x: 1.55, time: 35 });
    expect(stepLensMachine(drag, { type: 'up', time: 40 }).target).toBe(2);
    expect(stepLensMachine(drag, { type: 'up', time: 300 }).target).toBe(1);
  });

  it('overshoots, snaps and emits exactly once before sleeping', () => {
    const lifted = stepLensMachine(press(), tick);
    const drag = stepLensMachine(lifted, { type: 'move', x: 1.9, time: 300 });
    let state = stepLensMachine(drag, { type: 'up', time: 450 });
    expect(state.targetLift).toBe(0);
    expect(state.target).toBe(2);
    let peak = state.position;
    for (let i = 0; i < 240 && !state.settled; i++) {
      state = stepLensMachine(state, tick);
      peak = Math.max(peak, state.position);
    }
    expect(peak).toBeGreaterThan(2);
    expect(state).toMatchObject({ position: 2, velocity: 0, lift: 0, settled: true, settledIndex: 2 });
    expect(stepLensMachine(state, tick).settledIndex).toBeUndefined();
  });

  it('settles immediately with reduced motion', () => {
    const state = stepLensMachine(press(), { type: 'select', index: 3 }, true);
    expect(state).toMatchObject({ position: 3, velocity: 0, lift: 0, stretch: 0, settled: true, settledIndex: 3 });
  });
});

describe('dock motion', () => {
  const dt = 1 / 120;

  it.each([0.75, 1, 1.4])('integrates damping ratio %s independently of frame rate', dampingRatio => {
    const spring = createSpring(0);
    retargetSpring(spring, 1, { dampingRatio, response: 0.42 });
    const single = { ...spring };
    stepSpring(single, 12 * dt);
    for (let i = 0; i < 12; i++) stepSpring(spring, dt);
    expect(spring.value).toBeCloseTo(single.value, 10);
    expect(spring.velocity).toBeCloseTo(single.velocity, 10);
    for (let i = 0; i < 300; i++) stepSpring(spring, dt);
    expect(spring).toMatchObject({ value: 1, velocity: 0, active: false });
  });

  it('waits for peak lift after a 40 ms tap', () => {
    const lift = createLift();
    setLift(lift, true);
    stepLift(lift, 0.04);
    setLift(lift, false);
    expect(lift.phase).toBe('waiting');
    for (let i = 0; i < 60 && lift.phase === 'waiting'; i++) stepLift(lift, dt);
    expect(lift.phase).toBe('falling');
    expect(lift.value.value).toBeGreaterThanOrEqual(0.972);
    for (let i = 0; i < 120; i++) stepLift(lift, dt);
    expect(lift.phase).toBe('resting');
    expect(lift.value.value).toBe(0);
  });

  it('lags acceleration, deforms, trails and returns to neutral', () => {
    const f = createFlex(0);
    stepFlex(f, dt, 6, 120, 32, 1);
    expect(f.scaleX.value).toBe(1);
    for (let i = 2; i <= 12; i++) stepFlex(f, dt, i * 6, 120, 32, 1);
    expect(f.scaleX.value).toBeGreaterThan(1);
    expect(f.scaleY.value).toBeLessThan(1);
    expect(f.drift.value).toBeLessThan(0);
    for (let i = 0; i < 240; i++) stepFlex(f, dt, 72, 120, 32, 1);
    expect([f.scaleX.value, f.scaleY.value, f.drift.value]).toEqual([1, 1, 0]);
  });

  it('limits pull on both axes and squeezes across the pull', () => {
    expect(rubberBand(1e6)).toBeLessThan(5);
    expect(rubberBand(1e6)).toBeGreaterThan(4.99);
    expect(rubberBand(-50)).toBeCloseTo(-rubberBand(50));
    const bar = stretchBar(300, 40, 0, 0, rubberBand(-50));
    expect(bar.width).toBeLessThan(300);
    expect(bar.height).toBeGreaterThan(40);
    expect(bar.y).toBeCloseTo(20 - rubberBand(50) / 2);
  });

  it('crossfades the pill, carries the lens with the bar and sleeps after release', () => {
    const d = createDockSimulation(300, 40, 3, 0);
    pressDock(d, 1);
    pullDock(d, 380, -60);
    let frame = stepDockSimulation(d, dt);
    expect(frame.lensAlpha).toBeCloseTo(0.2);
    for (let i = 0; i < 240; i++) {
      frame = stepDockSimulation(d, dt);
      if (frame.lift >= 0.5) expect(frame.pillAlpha).toBe(0);
    }
    expect(frame.moving).toBe(false);
    expect(frame.bar.width).toBeGreaterThan(300 * 1.047);
    expect(frame.lens.y).toBeLessThan(20);
    expect(frame.lensAlpha).toBe(1);
    releaseDock(d, 2, true);
    let overlap = false;
    for (let i = 0; i < 300; i++) {
      frame = stepDockSimulation(d, dt);
      overlap ||= frame.lensAlpha > 0 && frame.pillAlpha > 0;
      if (!frame.moving) break;
    }
    expect(overlap).toBe(true);
    expect(frame).toMatchObject({ moving: false, lift: 0, lensAlpha: 0, pillAlpha: 1,
      bar: { width: 300, height: 40 }, pill: { x: 248 } });
  });
});

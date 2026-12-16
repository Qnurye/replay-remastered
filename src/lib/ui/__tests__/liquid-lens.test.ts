import { describe, expect, it } from 'vitest';
import { createLensMachine, stepLensMachine } from '../liquid-lens.worker';

const tick = { type: 'tick', seconds: 1 / 120 } as const;
const press = () => stepLensMachine(createLensMachine(4, 1), { type: 'down', x: 1.2, time: 0 });

describe('liquid lens', () => {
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

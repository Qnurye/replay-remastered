import { expect, it } from 'vitest';
import { deposit, snowbank, snowField } from '../landing/snowpack';
import { buttonBank } from '../landing/snow-surfaces';

it('starts empty and emits a staggered stream exclusively from the top edge', () => {
  const field = snowField(390, 844, [], () => 0.5);
  expect(field.flakes).toHaveLength(0);
  const step = 1 / 30;
  for (let frame = 0; frame < 600; frame++) {
    const existing = new Set(field.flakes);
    field.advance(step);
    for (const flake of field.flakes) {
      if (!existing.has(flake)) expect(flake.y).toBeLessThanOrEqual(flake.vy * step);
    }
    if (frame === 15) {
      expect(field.flakes.length).toBeGreaterThan(4);
      expect(field.flakes.every(flake => flake.y < 100)).toBe(true);
    }
  }
  expect(field.flakes.length).toBeLessThanOrEqual(144);
  expect(field.flakes.some(flake => flake.y > 800)).toBe(true);
  expect(field.flakes.some(flake => flake.y < 80)).toBe(true);
});

it('catches flakes on individual strokes and lets snow through the gaps', () => {
  const ridge = snowbank(40, Array(30).fill(85), 5);
  const field = snowField(200, 250, [ridge], () => 0.5);
  for (let frame = 0; frame < 3; frame++) field.advance(0.05);
  const [caught, gap, front] = field.flakes;
  Object.assign(caught, { x: 55, y: 81, vy: 100 });
  Object.assign(gap, { x: 34, y: 81, vy: 100 });
  Object.assign(front, { x: 57, y: 81, vy: 100, settles: false });
  field.advance(0.06, false);
  expect(field.flakes).toEqual([gap, front]);
  expect(gap.y).toBeGreaterThan(85);
  expect(front.y).toBeGreaterThan(85);
  expect(ridge.depth[15]).toBeGreaterThan(0);
  expect(ridge.depth[0]).toBe(0);
});

it('sheds an overloaded ridge and deposits the clump on the rounded control below', () => {
  const ridge = snowbank(68, Array(30).fill(80), 3);
  const button = buttonBank({ left: 20, top: 182, width: 150, height: 50 }, { left: 0, top: 0 });
  expect(button.edge[0]).toBeGreaterThan(button.edge[60]);
  const field = snowField(200, 300, [ridge, button], () => 0.5);
  field.advance(0);
  const flake = field.flakes[0];
  ridge.depth.fill(2.7);
  Object.assign(flake, { x: 83, y: 74, radius: 2, vy: 100 });
  field.advance(0.03, false);
  expect(flake.clump).toBe(true);
  expect(ridge.depth[15]).toBeLessThan(1);
  expect(ridge.depth[0]).toBeCloseTo(2.7);
  const speed = flake.vy;
  field.advance(0.03, false);
  expect(flake.vy).toBeGreaterThan(speed);
  for (let frame = 0; frame < 22; frame++) field.advance(0.03, false);
  expect(Math.max(...button.depth)).toBeGreaterThan(1);
  expect(field.flakes).toHaveLength(0);
});

it('keeps long-running snow drifts shallow and uneven on a button', () => {
  const bank = snowbank(5, Array(180).fill(65), 6, true);
  for (let i = 0; i < bank.edge.length; i++) deposit(bank, i, 3);
  expect(Math.max(...bank.depth)).toBeLessThan(7);
  expect(bank.depth[0]).toBeLessThan(bank.depth[10]);
  expect(bank.depth[30]).not.toEqual(bank.depth[70]);
});

it('shuts off the source without changing the speed, opacity or size of airborne flakes', () => {
  const field = snowField(390, 844, [], () => 0.5);
  for (let i = 0; i < 30; i++) field.advance(0.04);
  const airborne = [...field.flakes];
  const original = airborne.map(flake => ({ ...flake }));
  for (let i = 0; i < 80; i++) expect(field.advance(0.04, false)).toBe(true);
  expect(field.flakes).toHaveLength(original.length);
  for (const [i, flake] of field.flakes.entries()) {
    const { y, vy, opacity, radius } = original[i];
    expect(flake).toBe(airborne[i]);
    expect(flake).toMatchObject({ vy, opacity, radius });
    expect(flake.y).toBeCloseTo(y + vy * 3.2);
  }
  for (let i = 0; i < 240; i++) field.advance(0.04, false);
  expect(field.flakes).toHaveLength(0);
  expect(airborne.every(flake => flake.y > field.height)).toBe(true);
  expect(field.advance(0.04, false)).toBe(false);
});

it('melts each ridge once the last flake has passed it, clearing thin patches first', () => {
  const ridge = snowbank(40, [65, 65, 65], 6);
  const button = snowbank(40, [130, 130, 130], 6, true);
  const field = snowField(200, 200, [ridge, button], () => 0.5);
  ridge.depth.set([0.35, 3, 6]);
  button.depth.fill(6);
  field.advance(0);
  Object.assign(field.flakes[0], { y: 60, vy: 100 });
  expect(field.advance(0.04, false)).toBe(true);
  expect(ridge.changed).toBe(false);
  for (let i = 0; i < 10; i++) field.advance(0.04, false);
  expect(ridge.depth[0]).toBe(0);
  expect(ridge.depth[1]).toBeGreaterThan(0);
  expect(ridge.depth[2]).toBeLessThan(6);
  expect(button.depth[2]).toBe(6);
  for (let i = 0; i < 10; i++) field.advance(0.04, false);
  expect(button.depth[2]).toBeLessThan(6);
  for (let i = 0; i < 50; i++) field.advance(0.04, false);
  expect(field.advance(0.04, false)).toBe(false);
  expect(field.flakes).toHaveLength(0);
  expect(field.banks.every(bank => bank.depth.every(value => value === 0))).toBe(true);
});

it('resumes a partly melted scene from the same depth and flake positions', () => {
  const bank = snowbank(40, [60, 60, 60], 6);
  const field = snowField(200, 300, [bank], () => 0.5);
  bank.depth.fill(5);
  field.advance(0);
  const flake = field.flakes[0];
  flake.y = 85;
  for (let frame = 0; frame < 12; frame++) field.advance(0.04, false);
  const depth = bank.depth[1];
  const { y } = flake;
  expect(depth).toBeGreaterThan(0);
  expect(depth).toBeLessThan(5);
  expect(field.advance(0.04, true)).toBe(true);
  expect(bank.depth[1]).toBe(depth);
  expect(field.flakes[0]).toBe(flake);
  expect(flake.y - y).toBeCloseTo(flake.vy * 0.04);
  expect(field.flakes[1].y).toBeLessThan(4);
});

import { expect, it } from 'vitest';
import { deposit, snowbank, snowField } from '../landing/snowpack';
import { buttonBank } from '../landing/snow-surfaces';

it('catches flakes on individual strokes and lets snow through the gaps', () => {
  const ridge = snowbank(40, Array(30).fill(85), 5);
  const field = snowField(200, 250, [ridge], () => 0.5);
  field.flakes.length = 3;
  const [caught, gap, front] = field.flakes;
  Object.assign(caught, { x: 55, y: 81 });
  Object.assign(gap, { x: 34, y: 81 });
  Object.assign(front, { x: 57, y: 81, settles: false });
  field.advance(0.06);
  expect(field.flakes[0].y).toBeLessThan(0);
  expect(field.flakes[1].y).toBeGreaterThan(85);
  expect(field.flakes[2].y).toBeGreaterThan(85);
  expect(ridge.depth[15]).toBeGreaterThan(0);
  expect(ridge.depth[0]).toBe(0);
});

it('sheds an overloaded ridge and deposits the clump on the rounded control below', () => {
  const ridge = snowbank(68, Array(30).fill(80), 3);
  const button = buttonBank({ left: 20, top: 182, width: 150, height: 50 }, { left: 0, top: 0 });
  expect(button.edge[0]).toBeGreaterThan(button.edge[60]);
  const field = snowField(200, 300, [ridge, button], () => 0.5);
  field.flakes.length = 1;
  const flake = field.flakes[0];
  ridge.depth.fill(2.7);
  Object.assign(flake, { x: 83, y: 74, radius: 2, vy: 100 });
  field.advance(0.03);
  expect(flake.clump).toBe(true);
  expect(ridge.depth[15]).toBeLessThan(1);
  expect(ridge.depth[0]).toBeCloseTo(2.7);
  const speed = flake.vy;
  field.advance(0.03);
  expect(flake.vy).toBeGreaterThan(speed);
  for (let frame = 0; frame < 30; frame++) field.advance(0.03);
  expect(Math.max(...button.depth)).toBeGreaterThan(1);
  expect(field.flakes[0].clump).toBe(false);
});

it('keeps long-running snow drifts shallow and uneven on a button', () => {
  const bank = snowbank(5, Array(180).fill(65), 6, true);
  for (let i = 0; i < bank.edge.length; i++) deposit(bank, i, 3);
  expect(Math.max(...bank.depth)).toBeLessThan(7);
  expect(bank.depth[0]).toBeLessThan(bank.depth[10]);
  expect(bank.depth[30]).not.toEqual(bank.depth[70]);
});

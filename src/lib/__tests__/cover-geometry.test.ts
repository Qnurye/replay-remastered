import { describe, expect, it } from 'vitest';
import { SLEEVE_REFERENCE_PX, coverRadius, crateSlot, sleeveSize, squareScaleAtAngle } from '../cover-geometry';

it('scales the edge by the shorter side on thumbnails, full covers and poster art', () => {
  expect(coverRadius(40)).toBe(1.8);
  expect(coverRadius(210, 200)).toBe(9);
  expect(coverRadius(600)).toBe(27);
});

it('keeps a tilted square within the measured footprint', () => {
  expect(squareScaleAtAngle(0)).toBe(1);
  expect(squareScaleAtAngle(45)).toBeCloseTo(Math.SQRT1_2);
  expect(squareScaleAtAngle(-4)).toBe(squareScaleAtAngle(4));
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
    expect(hero).toMatchObject({ shift: 0, depth: 0, rotateY: 0, scale: 1, zIndex: 100, shade: 0, peek: 1, lit: 1, opacity: 1 });
    expect(crateSlot(-0.5).depth).toBe(-32);
    expect(crateSlot(0.001).depth).toBeCloseTo(-0.064);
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

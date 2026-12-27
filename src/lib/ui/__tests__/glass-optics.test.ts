import { describe, expect, it } from 'vitest';
import { GLASS_SCALE, glassBand, glassDisplacement } from '../glass-optics';
import { glassMap } from '../glass-map';

describe.each([
  { width: 320, height: 52, radius: 999 },
  { width: 38, height: 38, radius: 19 },
  { width: 40, height: 40, radius: 999 },
  { width: 180, height: 44, radius: 12 },
])('glass for a $width by $height button', (shape) => {
  const map = glassMap(shape);
  const w = shape.width * GLASS_SCALE;
  const h = shape.height * GLASS_SCALE;
  const pixel = (x: number, y: number) => [...map.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];

  it('leaves the label area undistorted', () => {
    expect(map).toHaveLength(w * h * 4);
    expect(pixel(w / 2, h / 2)).toEqual([128, 128, 255, 255]);
  });

  it('bends opposite rims by the same amount toward the center', () => {
    const [left, right] = [pixel(0, h / 2), pixel(w - 1, h / 2)];
    const [top, bottom] = [pixel(w / 2, 0), pixel(w / 2, h - 1)];
    expect(left[0] + right[0]).toBe(255);
    expect(top[1] + bottom[1]).toBe(255);
    expect(top[1]).toBeGreaterThan(128);
  });

  it('spreads defocus over the full distance to the center', () => {
    const mask = Array.from({ length: h / 2 }, (_, y) => pixel(w / 2, y)[2]);
    expect(mask[0]).toBe(0);
    expect(mask.at(-1)).toBe(255);
    expect(mask).toEqual([...mask].sort((a, b) => a - b));
    expect(new Set(mask).size).toBeGreaterThan(mask.length * 0.9);
    expect(mask[Math.floor(mask.length / 2)] / 255).toBeCloseTo(0.5, 1);
    const steps = mask.slice(1).map((value, i) => value - mask[i]);
    expect(Math.max(...steps)).toBeLessThanOrEqual(Math.ceil(1.5 * 255 / mask.length));
  });

  it('keeps the bezel inside the button', () => {
    expect(glassBand(shape)).toBeLessThan(shape.height / 2);
    const { red, green, blue } = glassDisplacement(shape);
    expect(red).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(blue);
  });
});

it('follows a square corner radius instead of a pill when asked', () => {
  const shape = { width: 180, height: 44, radius: 12 };
  expect(glassMap(shape)).not.toEqual(glassMap({ ...shape, radius: 999 }));
});

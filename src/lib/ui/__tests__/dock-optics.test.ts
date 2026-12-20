import { describe, expect, it } from 'vitest';
import { DOCK_HEIGHT, DOCK_SCALE, lensMap } from '../dock-optics';

describe.each([148, 48])('floating glass at %i CSS pixels', (width) => {
  const map = lensMap(width);
  const w = DOCK_SCALE * width;
  const h = DOCK_SCALE * DOCK_HEIGHT;
  const pixel = (x: number, y: number) => {
    const offset = (y * w + x) * 4;
    return [...map.subarray(offset, offset + 4)];
  };

  it('keeps the central labels free of dispersion', () => {
    expect(map).toHaveLength(w * h * 4);
    expect(pixel(w / 2, h / 2)).toEqual([128, 128, 255, 255]);
  });

  it('bends each edge inward with symmetric displacement', () => {
    const top = pixel(w / 2, 0);
    const bottom = pixel(w / 2, h - 1);
    const left = pixel(0, h / 2);
    const right = pixel(w - 1, h / 2);
    expect(left[0]).toBeGreaterThan(240);
    expect(top[1]).toBeGreaterThan(240);
    expect(left[0] + right[0]).toBe(255);
    expect(top[1] + bottom[1]).toBe(255);
    expect(left[0]).toBe(top[1]);
    expect(top[2]).toBe(0);
  });

  it('ramps up the reading mask as the refraction falls off', () => {
    const band = [1, 6, 10, 14, 18].map(y => pixel(w / 2, y * DOCK_SCALE));
    expect(band.map(p => p[2])).toEqual([0, 33, 174, 255, 255]);
    for (let i = 1; i < band.length; i++) expect(band[i][1]).toBeLessThan(band[i - 1][1]);
  });
});

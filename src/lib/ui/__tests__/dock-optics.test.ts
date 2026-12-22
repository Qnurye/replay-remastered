import { describe, expect, it } from 'vitest';
import { DOCK_HEIGHT, DOCK_PROGRESS_WIDTH } from '../dock-optics';
import { GLASS_SCALE, glassBand, glassDisplacement, glassMap } from '../glass-optics';
import { LENS_EDGE_SCALE, LENS_FALLOFF, LENS_SPLIT } from '../lens-optics';

describe.each([DOCK_PROGRESS_WIDTH, DOCK_HEIGHT])('floating glass at %i CSS pixels', (width) => {
  const shape = { width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 };
  const map = glassMap(shape);
  const displacement = glassDisplacement(shape);
  const w = GLASS_SCALE * width;
  const h = GLASS_SCALE * DOCK_HEIGHT;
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
    expect(top[1]).toBeGreaterThan(128);
    expect(left[0] + right[0]).toBe(255);
    expect(top[1] + bottom[1]).toBe(255);
    expect(left[0]).toBe(top[1]);
    expect(top[2]).toBe(0);
  });

  it('follows the pressed tab lens at the same distance from both rims', () => {
    const band = glassBand({ width, height: DOCK_HEIGHT, radius: DOCK_HEIGHT / 2 });
    const pull = band * (1 - LENS_EDGE_SCALE);
    for (let y = 0; y < h / 2; y++) {
      const depth = (y + 0.5) / GLASS_SCALE;
      const curve = Math.max(0, 1 - depth / band) ** LENS_FALLOFF;
      const amount = pixel(w / 2, y)[1] / 255 - 0.5;
      expect(amount * displacement.red).toBeCloseTo((pull + LENS_SPLIT) * curve, 1);
      expect(amount * displacement.green).toBeCloseTo(pull * curve, 1);
      expect(amount * displacement.blue).toBeCloseTo((pull - LENS_SPLIT) * curve, 1);
    }
  });

  it('confines dispersion to the rim while defocus grows gradually around the rounded ends', () => {
    for (const angle of [0, Math.PI / 4, Math.PI / 2]) {
      const sample = (depth: number) => {
        const radius = h / 2 - depth * GLASS_SCALE;
        const x = Math.floor(h / 2 - Math.cos(angle) * radius);
        const y = Math.floor(h / 2 - Math.sin(angle) * radius);
        const [r, g, mask] = pixel(x, y);
        const bend = Math.hypot(r / 255 - 0.5, g / 255 - 0.5);
        return { split: bend * (displacement.red - displacement.blue), defocus: mask / 255 };
      };
      expect(sample(0.5).split).toBeGreaterThan(2);
      expect(sample(3.5).split).toBeLessThan(0.7);
      expect(sample(6.5).split).toBeLessThan(0.1);
      expect(sample(0.5).defocus).toBeCloseTo(0, 2);
      expect(sample(6).defocus).toBeCloseTo(0.16, 1);
      expect(sample(12).defocus).toBeCloseTo(0.5, 1);
      expect(sample(18).defocus).toBeCloseTo(0.84, 1);
    }
  });
});

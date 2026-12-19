import { describe, expect, it } from 'vitest';
import { playPausePath, roundedPolygon, skipPath } from '../transport-glyphs';

const numbers = (path: string) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
const subpaths = (path: string) => path.split('Z').filter(Boolean).length;

describe('transport glyphs', () => {
  it('rounds each corner by at most half of its shorter edge', () => {
    expect(roundedPolygon([
      [0, 0, 2],
      [10, 0, 2],
      [10, 10, 2],
      [0, 10, 2],
    ])).toBe('M0 2Q0 0 2 0L8 0Q10 0 10 2L10 8Q10 10 8 10L2 10Q0 10 0 8Z');
    expect(roundedPolygon([
      [0, 0, 9],
      [4, 0, 9],
      [4, 4, 9],
      [0, 4, 9],
    ])).toBe('M0 2Q0 0 2 0L2 0Q4 0 4 2L4 2Q4 4 2 4L2 4Q0 4 0 2Z');
  });

  it('morphs play into two pause bars through the same vertex count', () => {
    const play = playPausePath(0);
    const pause = playPausePath(1);
    expect(subpaths(play)).toBe(2);
    expect(subpaths(pause)).toBe(2);
    expect(numbers(play)).toHaveLength(numbers(pause).length);
    expect(play).toContain('23.8 13.1');
    expect(pause).toContain('12.2 4');
    expect(pause).toContain('15.8 24');
    const middle = numbers(playPausePath(0.5));
    const start = numbers(play);
    const end = numbers(pause);
    middle.forEach((value, index) => {
      expect(value).toBeGreaterThanOrEqual(Math.min(start[index], end[index]) - 1);
      expect(value).toBeLessThanOrEqual(Math.max(start[index], end[index]) + 1);
    });
  });

  it('draws two arrows at rest and returns to the same shape after each skip', () => {
    expect(subpaths(skipPath(0))).toBe(2);
    expect(subpaths(skipPath(0.5))).toBe(3);
    expect(skipPath(1)).toBe(skipPath(0));
    expect(skipPath(3)).toBe(skipPath(0));
    const settled = numbers(skipPath(0));
    const almost = numbers(skipPath(0.9999));
    expect(almost).toHaveLength(settled.length);
    almost.forEach((value, index) => expect(value).toBeCloseTo(settled[index], 1));
  });
});

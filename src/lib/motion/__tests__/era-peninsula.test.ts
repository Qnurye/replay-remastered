import { describe, expect, it } from 'vitest';
import { axisYears, handleSpan, peninsulaPath, yearShare } from '../era-peninsula';

const card = {
  width: 350, height: 300, shore: 60, rise: 32, radius: 18, crown: 14, flare: { x: 20, y: 16 },
};
const HANDLE = 64;
const SHOULDER = 28;
const outlineAt = (center: number, rise = card.rise) =>
  points(peninsulaPath({ ...card, rise, ...handleSpan(center, HANDLE, card.width, SHOULDER) }));

const points = (path: string) => [...path.matchAll(/([MLC])([^MLCZ]+)/g)].map(([, , numbers]) => {
  const values = numbers.trim().split(/\s+/).map(Number);
  return { x: values.at(-2)!, y: values.at(-1)! };
});

describe('release year scale', () => {
  it('spaces years by elapsed time and keeps the ends exact', () => {
    expect(yearShare(1978, 1978, 2026)).toBe(0);
    expect(yearShare(2002, 1978, 2026)).toBe(0.5);
    expect(yearShare(2026, 1978, 2026)).toBe(1);
    expect(yearShare(2020, 2020, 2020)).toBe(0.5);
  });

  it.each([[1978, 2026], [1741, 2024], [2022, 2026], [2025, 2026]])('labels %i to %i without crowding', (first, last) => {
    const years = axisYears(first, last, 314, 56);
    expect(years[0]).toBe(first);
    expect(years.at(-1)).toBe(last);
    const gaps = years.slice(1).map((year, index) => (year - years[index]) * 314 / (last - first));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(56);
  });

  it('keeps both ends when nothing fits between them', () => {
    expect(axisYears(1978, 2026, 60, 56)).toEqual([1978, 2026]);
    expect(axisYears(2026, 2026, 314, 56)).toEqual([2026]);
  });
});

describe('year peninsula', () => {
  it.each([-40, 0, 18, 33, 59, 60, 175, 290, 291, 317, 332, 350, 400])('stays one bounded outline with the year at %i', center => {
    const outline = outlineAt(center);
    const { left, right } = handleSpan(center, HANDLE, card.width, SHOULDER);
    expect(right - left).toBeGreaterThanOrEqual(HANDLE);
    expect(right - left).toBeLessThan(HANDLE + SHOULDER);
    expect(outline.every(({ x, y }) => x >= 0 && x <= card.width && y >= card.shore - card.rise && y <= card.height)).toBe(true);
    const crest = outline.filter(({ y }) => y === card.shore - card.rise).map(({ x }) => x);
    expect(Math.min(...crest)).toBeCloseTo(left + card.crown);
    expect(Math.max(...crest)).toBeCloseTo(right - card.crown);
    const upper = outline.slice(1, 13).map(({ x }) => x);
    expect(upper).toEqual([...upper].sort((a, b) => a - b));
  });

  it('meets the card edge near either end instead of leaving a sliver', () => {
    for (const center of [0, 18, 32, 50]) expect(handleSpan(center, HANDLE, card.width, SHOULDER).left).toBe(0);
    for (const center of [300, 318, 332, 350]) expect(handleSpan(center, HANDLE, card.width, SHOULDER).right).toBe(card.width);
    expect(handleSpan(175, HANDLE, card.width, SHOULDER)).toEqual({ left: 143, right: 207 });
    expect(outlineAt(0).filter(({ x, y }) => x > 0 && x < HANDLE && y === card.shore)).toEqual([]);
    expect(outlineAt(card.width).filter(({ x, y }) => x < card.width && x > card.width - HANDLE && y === card.shore)).toEqual([]);
  });

  it('mirrors itself so both ends join the card the same way', () => {
    const near = new Set(outlineAt(70).map(({ x, y }) => `${Math.round(x * 10)},${Math.round(y * 10)}`));
    const far = new Set(outlineAt(280).map(({ x, y }) => `${Math.round((card.width - x) * 10)},${Math.round(y * 10)}`));
    expect(far).toEqual(near);
  });

  it('keeps its foot on the card while the year rises above a finger', () => {
    const outline = outlineAt(175, 98);
    expect(Math.min(...outline.map(({ y }) => y))).toBe(card.shore - 98);
    expect(outline.filter(({ y }) => y === card.shore)).toHaveLength(4);
  });
});

import { describe, expect, it } from 'vitest';
import { releaseSummary } from '../release-summary';

const years = { from: 1958, to: 2026 };

describe('new and older songs', () => {
  it('names the first new song when the chart opens with an older one', () => {
    const data = { ...years, count: 23, boundary: { rank: 12, isNew: true } };
    expect(releaseSummary('zh', data)).toBe('你的年榜收录了 1958 年至 2026 年的作品，其中 23 首是新歌，最高排到第 12 名。');
    expect(releaseSummary('zh-TW', data)).toContain('其中 23 首是新歌，最高排到第 12 名。');
  });

  it('describes the first older song when the chart starts with new songs', () => {
    const data = { ...years, count: 9, boundary: { rank: 4, isNew: false } };
    expect(releaseSummary('zh', data)).toContain('其中 9 首是新歌，第一首老歌排在第 4 名。');
    expect(releaseSummary('en', data)).toContain('9 new releases and the first older song at #4');
  });

  it('only states the dates and ranks the chart supports', () => {
    expect(releaseSummary('zh', { ...years, count: 0 })).toBe('榜上最早的作品来自 1958 年，最新的来自 2026 年。');
    expect(releaseSummary('zh', { from: 2000, to: 2000, count: 0 })).toBeNull();
    expect(releaseSummary('zh', { from: null, to: null, count: 0 })).toBeNull();
    expect(releaseSummary('zh', { ...years, count: 7 })).toBe('今年发行的歌里，有 7 首进了你的年榜。');
  });

  it.each([
    ['en', '1 new release', '2 new releases'],
    ['fr', '1 nouveauté', '2 nouveautés'],
    ['es', '1 novedad', '2 novedades'],
  ] as const)('handles one release and several releases in %s', (locale, one, two) => {
    const single = releaseSummary(locale, { ...years, count: 1 });
    expect(single).toContain(one);
    expect(single).not.toContain(one + 's');
    expect(releaseSummary(locale, { ...years, count: 2 })).toContain(two);
  });
});

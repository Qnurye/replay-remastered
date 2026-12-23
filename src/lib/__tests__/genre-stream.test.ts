import { describe, expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { streamAlbums, streamBands, streamLayout } from '../genre-stream';
import { genreSeasons } from '../listening-insights';

const year = (ms: number) => Array<number>(12).fill(ms);
const scenario = loadDemoScenario('curator-2026');
if (scenario.kind !== 'dataset') throw new Error(scenario.kind);
const sample = scenario.dataset.songs[0];

function song(albumId: string, genreNames: string[], months = year(1)) {
  return {
    ...sample, albumId, genreNames,
    artwork: { ...sample.artwork, url: albumId },
    history: { ms: months.reduce((a, b) => a + b), plays: 1, months },
  };
}

describe('genre stream album covers', () => {
  it('matches the primary genre of the stream and combines album listening across ranks', () => {
    const tracks = [
      song('a', ['Music', 'Post-Rock', 'Classical']),
      { ...song('a', ['摇滚乐'], year(3)), rank: 101 },
      song('b', ['古典音樂', 'Rock']),
      song('c', ['Music']),
      { ...song('d', ['Rock']), artwork: { ...sample.artwork, isPlaceholder: true } },
      { ...song('e', ['Rock']), history: undefined },
      { ...song('f', ['Rock']), artwork: { ...sample.artwork, url: 'data:image/svg+xml,empty', hasSourceBg: false } },
    ];
    const albums = streamAlbums(tracks);
    expect([...albums.keys()]).toEqual(genreSeasons(tracks).genres.map(genre => genre.key));
    expect([...albums.get('rock')!.values()]).toEqual([{ url: 'a', months: year(4) }]);
    expect([...albums.get('classical')!.keys()]).toEqual(['b']);
  });

  it('keeps the whole cover inside a curve rather than relying on the thickness at its center', () => {
    const [band] = streamBands([[0, 1, ...year(0).slice(2)]], 330, 300);
    expect(band.space(15, 45).height).toBeCloseTo(150, 1);
    expect(band.space(0, 60).height).toBe(0);
    expect(band.space(0, 330).height).toBe(0);
  });

  it.each([[288, 220], [351, 321], [618, 380]])('reserves labels and skips narrow bands at %i by %i', (width, height) => {
    const bands = streamBands([year(0.62), year(0.08), year(0.3)], width, height);
    const tracks = ['a', 'b', 'c', 'd'].map(id => song(id, ['Classical']));
    const groups = streamAlbums([...tracks, song('e', ['Jazz'])]);
    const { labels, stickers } = streamLayout(bands, [96, 43, 56], [groups.get('classical'), groups.get('jazz')], width, height);
    expect(stickers[0].length).toBeGreaterThan(0);
    expect(stickers[1]).toEqual([]);
    expect(stickers[2]).toEqual([]);
    expect(new Set(stickers.flat().map(cover => cover.url)).size).toBe(stickers.flat().length);
    const boxes = labels.flatMap(label => label ? [label] : []);
    for (const { x, y, side } of stickers[0]) {
      const edge = side * 1.12;
      expect(x - edge / 2).toBeGreaterThan(0);
      expect(x + edge / 2).toBeLessThan(width);
      expect(y - edge / 2).toBeGreaterThan(height * 0.38);
      expect(y + edge / 2).toBeLessThan(height);
      for (const box of boxes) {
        expect(Math.abs(x - box.x) * 2 > box.width + edge || Math.abs(y - box.y) * 2 > box.height + edge).toBe(true);
      }
      boxes.push({ x, y, width: edge, height: edge });
    }
  });

  it('only shows albums actually heard at the placement month', () => {
    const bands = streamBands([year(1)], 400, 300);
    const months = year(0);
    months[8] = 20;
    const records = streamAlbums([song('september', ['Rock'], months)]).get('rock');
    const { stickers } = streamLayout(bands, [70], [records], 400, 300);
    expect(stickers[0]).toHaveLength(1);
    expect(Math.round(stickers[0][0].x / 400 * 11)).toBe(8);
  });
});

import { describe, expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { monthTicks, streamAlbums, streamBands, streamLayout, streamTakeover } from '../genre-stream';
import { genreSeasons, genreShift } from '../listening-insights';

const year = (ms: number) => Array<number>(12).fill(ms);
const scenario = loadDemoScenario('curator-2026');
if (scenario.kind !== 'dataset') throw new Error(scenario.kind);
const demoTracks = scenario.dataset.songs;
const sample = demoTracks[0];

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

  it('keeps the text of Musique alternative inside its band on a narrow French report', () => {
    const seasons = genreSeasons(demoTracks);
    const series = [...seasons.genres.map(genre => genre.share), seasons.other];
    const bands = streamBands(series, 351, 245);
    const { labels } = streamLayout(bands, [52, 32, 117, 42], [], 351, 245, 191);
    const { x, y } = labels[2]!;
    const room = bands[2].space(x - 56, x + 56);
    expect(room.height / 2 - Math.abs(room.y - y)).toBeGreaterThanOrEqual(6);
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

function points(path: string) {
  return [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
}

function topAt(path: string, x: number) {
  return Math.min(...points(path).filter(point => Math.abs(point.x - x) < 0.01).map(point => point.y));
}

describe('genre takeover', () => {
  const width = 330;
  const height = 100;
  const x = (month: number) => month / 11 * width;
  const span = (start: number, end: number, ms: number) => year(0).map((_, month) => month >= start && month < end ? ms : 0);

  it.each([3, 6, 8])('measures both genres from one baseline at the month the caption names, month %i', month => {
    const seasons = genreSeasons([
      song('a', ['Jazz'], year(0).map((_, at) => at < month ? 60 : 20)),
      song('b', ['Rock'], year(0).map((_, at) => at < month ? 15 : 45)),
      song('c', ['Pop'], year(10)),
    ]);
    const shift = genreShift(seasons)!;
    expect(shift).toMatchObject({ month, from: { key: 'jazz' }, to: { key: 'rock' } });
    const { from, to, edges, x: cut } = streamTakeover(shift.from.share, shift.to.share, shift.month, width, height);
    expect(cut).toBeCloseTo(x(month));
    const peak = Math.max(...shift.from.share, ...shift.to.share);
    for (let at = 0; at < 12; at++) {
      const expected = { jazz: shift.from.share[at] / peak, rock: shift.to.share[at] / peak };
      expect(1 - topAt(at < month ? from : to, x(at)) / height).toBeCloseTo(Math.max(expected.jazz, expected.rock), 3);
      const heights = points(edges).filter(point => Math.abs(point.x - x(at)) < 0.01).map(point => 1 - point.y / height);
      for (const share of Object.values(expected)) expect(heights.some(value => Math.abs(value - share) < 0.001)).toBe(true);
      expect(heights.some(value => value === 0)).toBe(true);
    }
    const floor = (path: string) => points(path).filter(point => point.y === height).map(point => point.x);
    expect(Math.min(...floor(from))).toBeCloseTo(x(month), 1);
    expect(Math.max(...floor(to))).toBeCloseTo(x(month), 1);
  });

  it('keeps an earlier exchange between the same genres instead of flattening it', () => {
    const early = span(0, 2, 40).map((ms, at) => ms || (at < 6 ? 10 : 50));
    const { from, to } = streamTakeover(early.map(ms => 60 - ms), early, 6, width, height);
    const floor = (path: string) => points(path).filter(point => point.y === height).map(point => point.x);
    expect(Math.min(...floor(from))).toBe(0);
    expect(Math.max(...floor(from))).toBe(width);
    expect(floor(to).every(at => at > x(1) && at < x(6) + 0.01)).toBe(true);
  });

  it('marks the month in the axis without crowding the quarters', () => {
    expect(monthTicks()).toEqual([0, 3, 6, 9]);
    expect(monthTicks(6)).toEqual([0, 3, 6, 9]);
    expect(monthTicks(8)).toEqual([0, 3, 6, 8]);
    expect(monthTicks(2)).toEqual([0, 2, 6, 9]);
  });

  it('moves names and covers off the cut but never drops a name that fitted', () => {
    const bands = streamBands([year(0.5), year(0.5)], width, 300);
    const albums = streamAlbums(['a', 'b', 'c', 'd'].map(id => song(id, ['Classical']))).get('classical');
    const cut = x(6);
    const { labels, stickers } = streamLayout(bands, [80, 60], [albums, undefined], width, 300, cut);
    expect(labels.every(Boolean)).toBe(true);
    for (const label of labels) expect(Math.abs(label!.x - cut)).toBeGreaterThan(label!.width / 2);
    expect(stickers[0].length).toBeGreaterThan(0);
    for (const cover of stickers[0]) expect(Math.abs(cover.x - cut)).toBeGreaterThan(cover.side / 2);
    const wide = streamLayout(bands, [300, 300], [undefined, undefined], width, 300, cut);
    expect(wide.labels.every(Boolean)).toBe(true);
  });
});

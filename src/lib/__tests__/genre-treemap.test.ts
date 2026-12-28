import { describe, expect, it } from 'vitest';
import { albumKey, coverSamples, coverUnits, genreTreemap, shapeCost, squarify, type CoverSong, type Rect } from '../genre-treemap';

const EPSILON = 1e-6;
const area = (rect: Rect) => rect.width * rect.height;
const aspect = (rect: Rect) => Math.max(rect.width / rect.height, rect.height / rect.width);

function inside(inner: Rect, outer: Rect) {
  return (
    inner.x >= outer.x - EPSILON &&
    inner.y >= outer.y - EPSILON &&
    inner.x + inner.width <= outer.x + outer.width + EPSILON &&
    inner.y + inner.height <= outer.y + outer.height + EPSILON
  );
}

function overlap(a: Rect, b: Rect) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > EPSILON && height > EPSILON ? width * height : 0;
}

function expectPartition(rects: Rect[], frame: Rect) {
  for (const rect of rects) expect(inside(rect, frame)).toBe(true);
  for (let first = 0; first < rects.length; first++) {
    for (let second = first + 1; second < rects.length; second++) expect(overlap(rects[first], rects[second])).toBe(0);
  }
  expect(rects.reduce((sum, rect) => sum + area(rect), 0)).toBeCloseTo(area(frame), 6);
}

function song(rank: number, album: string, url = `https://covers.test/${album}.jpg`): CoverSong {
  return { rank, albumId: album, albumName: `Album ${album}`, artistName: 'Artist', artwork: { url } };
}

function genre(key: string, songs: CoverSong[]) {
  return { key, count: songs.length, songs };
}

it('samples the first song of up to three different covers in listening order', () => {
  const songs = [song(4, 'a'), song(7, 'a'), song(9, 'b'), song(12, 'c'), song(20, 'd')];
  expect(coverSamples(songs).map(({ rank }) => rank)).toEqual([4, 9, 12]);
  expect(coverSamples(songs.slice(0, 2)).map(({ rank }) => rank)).toEqual([4]);
  expect(coverSamples([song(1, 'x', ''), song(2, 'y', '')])).toHaveLength(2);
  expect(coverSamples([])).toEqual([]);
});

describe('squarify', () => {
  const frame = { x: 0, y: 0, width: 6, height: 4 };

  it('partitions the frame with areas proportional to values', () => {
    const values = [6, 6, 4, 3, 2, 2, 1];
    const placed = squarify(values.map((value, item) => ({ value, item })), frame);
    expect(placed.map((cell) => cell.item)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expectPartition(placed.map((cell) => cell.rect), frame);
    for (const cell of placed) expect(area(cell.rect)).toBeCloseTo(values[cell.item], 6);
    expect(Math.max(...placed.map((cell) => aspect(cell.rect)))).toBeLessThan(3);
  });

  it('skips empty or invalid values and degenerate frames', () => {
    expect(squarify([], frame)).toEqual([]);
    expect(squarify([{ value: 1, item: 'a' }], { x: 0, y: 0, width: 0, height: 4 })).toEqual([]);
    const placed = squarify(
      [
        { value: 0, item: 'zero' },
        { value: -2, item: 'negative' },
        { value: Number.NaN, item: 'nan' },
        { value: 3, item: 'kept' },
      ],
      frame,
    );
    expect(placed).toEqual([{ item: 'kept', rect: frame }]);
  });

  it('scores squares as ideal and slivers as costly', () => {
    expect(shapeCost([])).toBe(0);
    expect(shapeCost([{ item: 'square', rect: { x: 0, y: 0, width: 4, height: 4 } }])).toBe(0);
    const sliver = shapeCost([{ item: 'sliver', rect: { x: 0, y: 0, width: 8, height: 1 } }]);
    expect(sliver).toBeCloseTo(Math.log(8), 6);
    expect(shapeCost([{ item: 'mild', rect: { x: 0, y: 0, width: 2, height: 1 } }])).toBeLessThan(sliver);
  });

  it('honours the frame offset', () => {
    const offset = { x: 10, y: 20, width: 30, height: 10 };
    const placed = squarify([{ value: 2, item: 'a' }, { value: 1, item: 'b' }], offset);
    expectPartition(placed.map((cell) => cell.rect), offset);
  });
});

describe('coverUnits', () => {
  it('folds tracks that share a cover into one weighted album tile', () => {
    const units = coverUnits([song(5, 'b'), song(1, 'a'), song(9, 'a'), song(12, 'a'), song(30, 'c')], 40);
    expect(units.map((unit) => [unit.song.rank, unit.tracks])).toEqual([
      [1, 3],
      [5, 1],
      [30, 1],
    ]);
    expect(units[0].weight).toBeLessThan(units[1].weight * 3);
    expect(units[1].weight).toBeGreaterThan(units[2].weight);
  });

  it('keys covers by artwork and falls back to album identity when artwork is missing', () => {
    expect(albumKey(song(1, 'a'))).toBe('https://covers.test/a.jpg');
    expect(albumKey(song(1, 'a', ''))).toBe('id:a');
    expect(albumKey({ rank: 4, albumName: 'Blue', artistName: 'Joni', artwork: { url: '' } })).toBe('name:Joni\u0000Blue');
    expect(albumKey({ rank: 4, albumName: '', artistName: '', artwork: { url: '' } })).toBe('rank:4');
    const units = coverUnits([song(2, 'x', ''), song(3, 'x', ''), song(4, 'y', '')], 10);
    expect(units.map((unit) => unit.tracks)).toEqual([2, 1]);
  });
});

describe('genreTreemap', () => {
  const options = { width: 400, height: 300, trackTotal: 100, inset: 4.25, minTileSide: 26 };
  const crate = [
    genre('ambient', [1, 4, 7, 9, 15, 22, 31, 40, 41, 52, 60, 61, 70, 77, 88, 95].map((rank, index) => song(rank, `amb${index % 4}`))),
    genre('rock', [2, 6, 13, 19, 27, 33, 38, 45, 51, 58, 66, 74, 82, 99].map((rank, index) => song(rank, `rock${index % 3}`))),
    genre('jazz', [3, 11, 24, 36, 49, 63, 81, 92].map((rank, index) => song(rank, `jazz${index % 3}`))),
    genre('other', [5, 8, 10, 12, 14, 16, 17, 18, 20, 21, 23, 25].map((rank) => song(rank, `misc${rank}`))),
  ];

  it('gives each genre a territory proportional to its track count', () => {
    const territories = genreTreemap(crate, options);
    const total = crate.reduce((sum, group) => sum + group.count, 0);
    expect(territories.map((territory) => territory.key)).toEqual(['ambient', 'rock', 'jazz', 'other']);
    expectPartition(territories.map((territory) => territory.rect), { x: 0, y: 0, width: 400, height: 300 });
    territories.forEach((territory, index) => {
      expect(area(territory.rect) / (400 * 300)).toBeCloseTo(crate[index].count / total, 6);
      expect(aspect(territory.rect)).toBeLessThan(3);
    });
  });

  it('packs every distinct album cover inside the inset content box', () => {
    const territories = genreTreemap(crate, options);
    territories.forEach((territory, index) => {
      expect(territory.content.x - territory.rect.x).toBeCloseTo(4.25, 6);
      expect(territory.content.width).toBeCloseTo(territory.rect.width - 8.5, 6);
      expectPartition(territory.tiles.map((tile) => tile.rect), territory.content);
      const albums = new Set(crate[index].songs.map(albumKey));
      expect(new Set(territory.tiles.map((tile) => albumKey(tile.song)))).toEqual(albums);
      expect(territory.tiles.reduce((sum, tile) => sum + tile.tracks, 0)).toBe(crate[index].count);
    });
    const ambient = territories[0];
    expect(ambient.tiles[0].song.rank).toBe(1);
    expect(ambient.tiles[0].tracks).toBe(4);
  });

  it('keeps tile keys unique and the layout deterministic', () => {
    const first = genreTreemap(crate, options);
    const keys = first.flatMap((territory) => territory.tiles.map((tile) => tile.key));
    expect(new Set(keys).size).toBe(keys.length);
    expect(genreTreemap(crate, options)).toEqual(first);
  });

  it('caps dense territories so the strongest covers stay legible', () => {
    const dense = genre('dense', Array.from({ length: 60 }, (_, index) => song(index + 1, `solo${index}`)));
    const sparse = genre('sparse', [song(61, 'tail')]);
    const [territory] = genreTreemap([dense, sparse], { width: 160, height: 120, trackTotal: 61, inset: 4, minTileSide: 26 });
    expect(territory.tiles.length).toBeGreaterThan(1);
    expect(territory.tiles.length).toBeLessThan(dense.count);
    expect(territory.tiles[0].song.rank).toBe(1);
    const ranks = territory.tiles.map((tile) => tile.song.rank).sort((a, b) => a - b);
    expect(ranks).toEqual(Array.from({ length: ranks.length }, (_, index) => index + 1));
    for (const tile of territory.tiles) expect(Math.min(tile.rect.width, tile.rect.height)).toBeGreaterThanOrEqual(26 * 0.6);
  });

  it('lays out a lopsided classical split and tolerates songless groups', () => {
    const territories = genreTreemap(
      [
        genre('classical', Array.from({ length: 83 }, (_, index) => song(index + 1, `opus${index % 19}`))),
        genre('soundtrack', Array.from({ length: 17 }, (_, index) => song(index + 84, `score${index % 6}`))),
        { key: 'ghost', count: 2, songs: [] },
      ],
      options,
    );
    expect(territories.map((territory) => territory.tiles.length)).toEqual([19, 6, 0]);
    expectPartition(territories.map((territory) => territory.rect), { x: 0, y: 0, width: 400, height: 300 });
  });
});

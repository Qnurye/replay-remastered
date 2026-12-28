import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { loadDemoScenario } from '../demo/datasets';
import { monthlyViews, type MonthlyViewKind } from '../monthly-chart';
import type { MonthlyHighlight, RankedSong, ReplayReport } from '../types';

const sample = loadDemoScenario('curator-2026');
if (sample.kind !== 'dataset') throw new Error(sample.kind);
const report = buildReplayReport(sample.dataset);
const [artist] = report.artistsAndAlbums.artists;
const [album] = report.artistsAndAlbums.albums;

function views(monthly: MonthlyHighlight[], insights?: ReplayReport['insights'], tracks: RankedSong[] = []) {
  return monthlyViews({
    ...report, insights,
    portrait: { ...report.portrait, pulse: { ...report.portrait.pulse, monthly } },
    analysis: { ...report.analysis, tracks },
  }, 'en');
}

function rows(kind: MonthlyViewKind, ...args: Parameters<typeof views>) {
  return views(...args).find(view => view.kind === kind)?.rows ?? [];
}

const kinds = (...args: Parameters<typeof views>) => views(...args).map(view => view.kind);

function heard(months: number[]) {
  return { ...report.insights!, monthlyMs: Array.from({ length: 12 }, (_, month) => months[month] ?? 0) };
}

it('offers only the views its source can fill, with time first', () => {
  const { topSong } = report;
  const topArtist = { id: '1', name: 'Artist' };
  const topAlbum = { id: '2', name: 'Album', artistName: 'Artist' };
  expect(kinds([])).toEqual([]);
  expect(kinds([], heard([1]))).toEqual(['time']);
  expect(kinds([], heard([]))).toEqual([]);
  expect(kinds([{ month: 1, topArtist, topSong, topAlbum }])).toEqual(['artists', 'songs', 'albums']);
  expect(kinds([{ month: 1, topArtist, topSong }])).toEqual(['artists', 'songs']);
  expect(kinds([{ month: 1, topAlbum }], heard([1]))).toEqual(['time', 'albums']);
  expect(monthlyViews(report, 'zh').map(view => view.kind)).toEqual(['time', 'artists', 'songs', 'albums']);
  expect(monthlyViews({ ...report, insights: undefined }, 'zh').map(view => view.kind)).toEqual(['artists', 'songs', 'albums']);
});

it('lines up the same months in every view and leaves the unknown ones empty', () => {
  const monthly = [
    { month: 2, topArtist: { id: '1', name: 'First' } },
    { month: 5, topAlbum: { id: '2', name: 'Album', artistName: 'Second' } },
  ];
  const result = views(monthly, heard([0, 0, 3600000]));
  expect(result.map(view => [view.kind, view.rows.map(row => row.month)])).toEqual([
    ['time', [1, 2, 3, 4]], ['artists', [1, 2, 3, 4]], ['albums', [1, 2, 3, 4]],
  ]);
  expect(result.map(view => view.rows.flatMap(row => row.time || row.leader ? [row.month] : []))).toEqual([[2], [1], [4]]);
  expect(result[0].rows[1]).toEqual({ month: 2, label: 'Mar', time: { fraction: 1, hours: '1 h' } });
});

it('keeps the monthly total apart from the artist, song and album of that month', () => {
  for (const { kind, rows } of monthlyViews(report, 'en')) {
    expect(rows).toHaveLength(12);
    for (const row of rows) {
      expect(!!row.time).toBe(kind === 'time');
      expect(!!row.leader).toBe(kind !== 'time');
    }
  }
});

it('keeps a monthly leader’s own portrait and link even outside the annual artist chart', () => {
  const appleMusicUrl = 'https://music.apple.com/us/artist/123';
  const topArtist = { id: '123', name: 'Monthly only', artwork: artist.artwork, appleMusicUrl };
  const [row] = rows('artists', [{ month: 4, topArtist, topSong: report.topSong }]);
  expect(row).toMatchObject({ month: 3, leader: { name: 'Monthly only', artwork: artist.artwork, appleMusicUrl } });
});

it('finds yearly artwork and links by ID or by name and retains the monthly name', () => {
  const [byId] = rows('artists', [{ month: 5, topArtist: { id: artist.id, name: 'Localized' } }]);
  expect(byId.leader).toMatchObject({ name: 'Localized', artwork: artist.artwork, appleMusicUrl: artist.appleMusicUrl });
  const { name, artistName, artwork, appleMusicUrl } = album;
  const [record] = rows('albums', [{ month: 5, topAlbum: { name: name.toUpperCase(), artistName } }]);
  expect(record.leader).toMatchObject({ name: name.toUpperCase(), artistName, artwork, appleMusicUrl });
  const [other] = rows('albums', [{ month: 5, topAlbum: { name, artistName: 'Someone else' } }]);
  expect(other.leader?.artwork).toBeUndefined();
  expect(other.leader?.appleMusicUrl).toBeUndefined();
});

it('credits the album artist rather than a track guest unless a monthly chart supplies its own credit', () => {
  const guest = {
    ...report.topSong, albumName: album.name, albumId: album.id, artistName: 'Band & Guest',
    history: { plays: 1, ms: 1000, months: [1000] },
  };
  const [local] = rows('albums', [], undefined, [guest]);
  expect(local.leader).toMatchObject({ name: album.name, artistName: album.artistName });
  const topAlbum = { id: album.id, name: album.name, artistName: 'Localized' };
  const [apple] = rows('albums', [{ month: 1, topAlbum }], undefined, [guest]);
  expect(apple.leader).toMatchObject(topAlbum);
});

it('never substitutes a winning track, its performer, its album or its artwork for missing data', () => {
  const monthly = [
    { month: 1, topSong: report.topSong },
    { month: 2, topSong: report.topSong, topArtist: { id: '555', name: 'Missing portrait' } },
  ];
  expect(kinds(monthly)).toEqual(['artists', 'songs']);
  const [jan, feb] = rows('artists', monthly, heard([3600000, 7200000]));
  expect(jan).toEqual({ month: 0, label: 'Jan', leader: undefined });
  expect(feb.leader?.name).toBe('Missing portrait');
  expect(feb.leader?.artwork).toBeUndefined();
  expect(feb.leader?.appleMusicUrl).toBeUndefined();
  expect(rows('time', monthly, heard([3600000, 7200000]))[0].time).toEqual({ hours: '1 h', fraction: 0.5 });
});

it('matches all twelve monthly rankings regardless of how many times they repeat', () => {
  const { monthly } = report.portrait.pulse;
  for (const insights of [report.insights, undefined]) {
    const leaders = (kind: MonthlyViewKind) => rows(kind, monthly, insights).map(row => row.leader?.name);
    expect(leaders('artists')).toEqual(monthly.map(entry => entry.topArtist?.name));
    expect(leaders('songs')).toEqual(monthly.map(entry => entry.topSong?.name));
  }
});

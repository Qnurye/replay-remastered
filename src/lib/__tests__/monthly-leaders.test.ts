import { expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { hasMonthlyLeaders, monthlyAlbums, monthlyArtists, monthlySongs } from '../monthly-leaders';
import { parsePlayHistoryCsvText } from '../tier-b-csv';

const sample = loadDemoScenario('curator-2026');
if (sample.kind !== 'dataset') throw new Error(sample.kind);
const template = sample.dataset.songs[0];

function song(artistName: string, months: number[]) {
  return { ...template, artistName, history: { months, plays: 1, ms: months.reduce((a, b) => a + b, 0) } };
}

it('sums every track by artist and ignores the artist credited on an old local top song', () => {
  const tracks = [
    song('Solo', [80, 10]), song('Band', [55, 20]), song('Other', [50, 30]), song(' BAND ', [40, 5]),
  ];
  const [jan, feb, mar] = monthlyArtists(tracks, [{ month: 1, topArtist: { id: 'local-month-artist-01', name: 'Solo' } }]);
  expect(jan?.name).toBe('Band');
  expect(feb?.name).toBe('Other');
  expect(mar).toBeUndefined();
});

it('ignores unknown artists on the chart and in the history', () => {
  const tracks = [song('未知艺人', [100]), song('Band', [50])];
  const [jan] = monthlyArtists(tracks, [{ month: 1, topArtist: { id: '1', name: 'Unknown Artist' } }]);
  expect(jan?.name).toBe('Band');
});

it('uses the same Apple artist in consecutive months even when different songs lead', () => {
  const winner = { id: 'a1', name: 'Apple artist' };
  const topSong = song('Solo', [100, 20]);
  const chart = monthlyArtists([topSong], [
    { month: 2, topArtist: winner, topSong: { ...topSong, name: 'Other' } },
    { month: 1, topArtist: winner, topSong },
    { month: 3, topSong },
  ]);
  expect(chart).toHaveLength(12);
  expect(chart.slice(0, 3)).toEqual([winner, winner, undefined]);
});

it('ranks imported artists by total time or by plays for incomplete months without changing song credits', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,111,Solo - Hit,7,420000',
    '20260102,222,Band - First,2,240000',
    '20260103,333,Band - Second,2,230000',
    '20260201,111,Solo - Hit,4,400000',
    '20260202,222,Band - First,3,',
    '20260203,333,Band - Second,2,120000',
  ].join('\n'), 'plays.csv');
  const monthly = dataset.extended!.monthly;
  expect(monthly.map(entry => entry.topArtist?.name)).toEqual(['Band', 'Band']);
  expect(monthly.map(entry => entry.topSong?.artistName)).toEqual(['Solo', 'Solo']);
  expect(monthlyArtists(dataset.songs, monthly).slice(0, 2).map(artist => artist?.name)).toEqual(['Band', 'Band']);
});

function record(albumName: string, artistName: string, months: number[], albumId?: string) {
  return { ...song(artistName, months), albumName, albumId };
}

const names = (leaders: ({ name: string } | undefined)[], count: number) => leaders.slice(0, count).map(item => item?.name);

it('sums whole albums each month instead of naming the album of the top song', () => {
  const tracks = [
    record('Hit', 'Solo', [90, 10]), record('Long Play', 'Band', [50, 20], '900'), record('Long Play', 'Band', [45, 5], '900'),
  ];
  const topSong = { ...tracks[0], name: 'Hit' };
  const albums = monthlyAlbums(tracks, [{ month: 1, topSong }, { month: 2, topSong }, { month: 3, topSong }]);
  expect(names(albums, 3)).toEqual(['Long Play', 'Long Play', undefined]);
  expect(albums[0]).toMatchObject({ id: '900', artistName: 'Band', artwork: template.artwork });
});

it('joins catalog and local tracks of one record without merging namesakes or editions', () => {
  const tracks = [
    record('Greatest Hits', 'A', [40], '900'), record(' greatest  hits', 'a', [30], 'local-album-1'), record('Greatest Hits', 'A', [20]),
    record('Greatest Hits', 'B', [60], 'local-album-2'), record('Greatest Hits', 'A', [70], '901'),
  ];
  expect(monthlyAlbums(tracks, [])[0]).toMatchObject({ id: '900', artistName: 'A' });
});

it('resolves a local track to its catalog album even when it is listed first', () => {
  const tracks = [record('Live', 'Guest', [80], 'local-album-1'), record('Live', 'Guest', [10], '900')];
  const album = { ...sample.dataset.albums[0], id: '900', name: 'Live', artistName: 'Band' };
  expect(monthlyAlbums(tracks, [], [album])[0]).toMatchObject({ id: '900', name: 'Live', artistName: 'Band' });
});

it('counts only tracks with a known album and lets the Apple chart win', () => {
  const tracks = [record('', 'Solo', [500, 500]), record('Unknown Album', 'Solo', [400, 400]), record('Known', 'Band', [5, 5])];
  const topAlbum = { id: '7', name: 'Charted', artistName: 'Solo' };
  expect(names(monthlyAlbums(tracks, [{ month: 2, topAlbum }]), 3)).toEqual(['Known', 'Charted', undefined]);
  expect(monthlyAlbums(tracks.slice(0, 2), []).every(item => !item)).toBe(true);
});

it('ranks albums by plays in the months whose times are incomplete', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Album,Play Count,Play Duration Milliseconds',
    '20260101,111,Solo - Hit,Single,2,420000',
    '20260102,222,Band - First,Long Play,3,240000',
    '20260201,111,Solo - Hit,Single,2,400000',
    '20260202,222,Band - First,Long Play,3,',
  ].join('\n'), 'plays.csv');
  expect(dataset.songs.map(item => item.albumName).sort()).toEqual(['Long Play', 'Single']);
  const { monthly } = dataset.extended!;
  expect(names(monthlyAlbums(dataset.songs, monthly), 2)).toEqual(['Single', 'Long Play']);
  expect(names(monthlySongs(dataset.songs, monthly), 2)).toEqual(['First', 'First']);
});

it('keeps the play-count winner of a history that covers a single month', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,111,Solo - Long,1,900000',
    '20260102,222,Band - Often,3,300000',
  ].join('\n'), 'plays.csv');
  expect(names(monthlySongs(dataset.songs, dataset.extended!.monthly), 2)).toEqual(['Often', undefined]);
});

it('still ranks named tracks by plays if the most played recording has no title', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,101,N/A,8,1000000',
    '20260102,111,Solo - Long,1,900000',
    '20260103,222,Band - Often,3,300000',
  ].join('\n'), 'plays.csv');
  expect(monthlySongs(dataset.songs, dataset.extended!.monthly)[0]?.name).toBe('Often');
});

it('needs two distinct months of the same kind of leader', () => {
  const topArtist = { id: '1', name: 'Artist' };
  const topAlbum = { id: '2', name: 'Album', artistName: 'Artist' };
  expect(hasMonthlyLeaders([{ month: 1, topArtist }, { month: 2, topAlbum }])).toBe(false);
  expect(hasMonthlyLeaders([{ month: 1, topAlbum }, { month: 1, topAlbum }])).toBe(false);
  expect(hasMonthlyLeaders([{ month: 1, topAlbum }, { month: 4, topAlbum }])).toBe(true);
  expect(hasMonthlyLeaders([{ month: 1, topSong: template }, { month: 4, topSong: template }])).toBe(true);
});

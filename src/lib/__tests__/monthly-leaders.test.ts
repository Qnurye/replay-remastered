import { expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { monthlyArtists } from '../monthly-leaders';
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

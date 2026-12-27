import { expect, it } from 'vitest';
import { loadDemoScenario } from '../demo/datasets';
import { monthlySongs } from '../listening-insights';
import { leaderNames, monthlyWinners } from '../monthly-leaders';
import { monthlySpotlights } from '../monthly-spotlight';
import type { ListeningInsights, MonthlyHighlight, RankedSong } from '../types';

const sample = loadDemoScenario('curator-2026');
if (sample.kind !== 'dataset') throw new Error(sample.kind);
const { songs: [template], insights } = sample.dataset;

function song(name: string, artistName: string, albumName: string, months: number[]): RankedSong {
  return {
    ...template, id: name, name, artistName, albumName, albumId: undefined,
    artwork: { ...template.artwork, url: `https://covers.test/${name}.jpg`, isPlaceholder: false },
    history: { months, plays: 1, ms: months.reduce((a, b) => a + b, 0) },
  };
}

function spotlights(tracks: RankedSong[], monthly: MonthlyHighlight[] = []) {
  const monthlyMs = Array.from({ length: 12 }, (_, month) =>
    tracks.reduce((sum, track) => sum + (track.history?.months?.[month] ?? 0), 0));
  const timed = { ...insights, monthlyMs } as ListeningInsights;
  return monthlySpotlights(monthlyWinners(tracks, monthly), monthlySongs(monthly, tracks, timed));
}

it('prefers the winner that leads the fewest other months', () => {
  const [jan, feb, mar] = spotlights([
    song('Hit', 'Constant', 'Era', [50, 50, 0]),
    song('Deep Cut', 'Constant', 'Other', [0, 0, 60]),
  ]);
  expect(jan).toMatchObject({ kind: 'album', name: 'Era' });
  expect(feb).toMatchObject({ kind: 'album', name: 'Era' });
  expect(mar).toMatchObject({ kind: 'album', name: 'Other', artwork: { url: 'https://covers.test/Deep Cut.jpg' } });
});

it('breaks ties by artist, then album, then song whatever order the months arrive in', () => {
  const tracks = [song('One', 'A', 'First', [10]), song('Two', 'B', 'Second', [0, 10])];
  const picks = spotlights(tracks).slice(0, 2);
  expect(picks.map(pick => [pick?.kind, pick?.name])).toEqual([['artist', 'A'], ['artist', 'B']]);
  expect(spotlights([...tracks].reverse()).slice(0, 2)).toEqual(picks);
});

it('distinguishes same-named albums from different artists', () => {
  const picks = spotlights([
    song('Old Tape', 'First', 'Greatest Hits', [9, 0, 0]),
    song('New Tape', 'First', 'New Album', [0, 9, 0]),
    song('Last Tape', 'Second', 'Greatest Hits', [0, 0, 9]),
  ]);
  expect(picks[0]).toMatchObject({ kind: 'album', name: 'Greatest Hits' });
});

it('chooses a song when its artist and album keep returning', () => {
  const picks = spotlights([
    song('Spring', 'A', 'Album', [9, 1, 1]), song('Summer', 'A', 'Album', [1, 9, 1]), song('Autumn', 'A', 'Album', [1, 1, 9]),
  ]);
  expect(picks.slice(0, 3).map(pick => [pick?.kind, pick?.name, pick?.artistName])).toEqual([
    ['song', 'Spring', 'A'], ['song', 'Summer', 'A'], ['song', 'Autumn', 'A'],
  ]);
});

it('keeps reported winners over timed ones and leaves unavailable months empty', () => {
  const timed = song('Timed', 'Local', 'Album', [90]);
  const [jan, feb, ...rest] = spotlights([timed], [
    { month: 1, topArtist: { id: 'a1', name: 'Reported' } },
    { month: 2, topArtist: { id: 'a2', name: 'Unheard' } },
  ]);
  expect(jan).toMatchObject({ kind: 'album', name: 'Album' });
  expect(feb).toEqual({ kind: 'artist', name: 'Unheard', artwork: undefined });
  expect(rest.every(pick => pick === undefined)).toBe(true);
});

it('borrows artwork only from the credited artist', () => {
  const own = song('Own', 'Reported', 'Solo', []);
  const other = song('Other', 'Someone', 'Else', []);
  const topArtist = { id: 'a1', name: 'Reported' };
  expect(spotlights([other, own], [{ month: 1, topSong: other, topArtist }])[0])
    .toMatchObject({ kind: 'artist', name: 'Reported', artwork: own.artwork });
  expect(spotlights([other], [{ month: 1, topSong: other, topArtist }])[0])
    .toMatchObject({ kind: 'song', name: 'Other', artwork: other.artwork });
});

it('only ever shows a winner that the month itself reports', () => {
  const { songs, extended } = sample.dataset;
  const monthly = extended?.monthly ?? [];
  const highlights = monthlySongs(monthly, songs, insights);
  const winners = monthlyWinners(songs, monthly);
  const leaders = leaderNames(winners);
  const picks = monthlySpotlights(winners, highlights);
  expect(picks.filter(Boolean)).toHaveLength(12);
  picks.forEach((pick, month) => {
    const { artist, album } = leaders[month];
    expect(pick?.name).toBe({ artist, album, song: highlights.get(month)?.name }[pick!.kind]);
  });
});

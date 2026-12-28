import { describe, expect, it } from 'vitest';
import { clockRange, clockSelection, clockSongUrl, dragClock, genreSeasons, genreShift, MIN_GENRE_COVERAGE, peakHour, peakMonth, placeClockEdge } from '../listening-insights';
import type { ListeningInsights, RankedSong } from '../types';

const MINUTE = 60000;

it('ranks by total time across the selected hours in either direction around midnight', () => {
  expect(clockRange(22, 3)).toEqual([22, 23, 0, 1]);
  expect(clockRange(1, -3)).toEqual([22, 23, 0, 1]);
  expect(new Set(clockRange(17, -23)).size).toBe(24);
  const clockSongs = [8, 7, 6, 5, 4].map((ms, i) => ({
    name: String(i), albumName: '', artistName: 'Artist',
    hourlyMs: Array.from({ length: 24 }, (_, hour) => hour === 23 ? ms : hour === 0 && i === 4 ? 6 : 0),
  }));
  const data = { totalMinutes: 1, monthlyMs: [], clockSongs, hourlyMs: Array(24).fill(50) };
  const ranked = (steps: number) => clockSelection(data, clockRange(23, steps)).songs.map(({ song }) => song.name);
  expect(ranked(0)).toEqual(['0', '1', '2']);
  expect(ranked(1)).toEqual(['4', '0', '1']);
});

it('moves only the dragged end of a range until the ends meet, then carries one hour along', () => {
  const night = { start: 20, length: 6 };
  expect(dragClock(night, 'start', 3)).toEqual({ start: 23, length: 3 });
  expect(dragClock(night, 'start', -2)).toEqual({ start: 18, length: 8 });
  expect(dragClock(night, 'end', 2)).toEqual({ start: 20, length: 8 });
  expect(dragClock(night, 'end', -5)).toEqual({ start: 20, length: 1 });
  expect(dragClock(night, 'start', 7)).toEqual({ start: 3, length: 1 });
  expect(dragClock(night, 'end', -7)).toEqual({ start: 18, length: 1 });
  expect(dragClock({ start: 23, length: 1 }, 'start', 1)).toEqual({ start: 0, length: 1 });
  expect(dragClock({ start: 0, length: 1 }, 'end', -1)).toEqual({ start: 23, length: 1 });
});

it('stops at a full day from either end and can shrink again', () => {
  for (const hours of [18, 20, 41]) expect(dragClock({ start: 20, length: 6 }, 'end', hours)).toEqual({ start: 20, length: 24 });
  expect(dragClock({ start: 20, length: 6 }, 'start', -30)).toEqual({ start: 2, length: 24 });
  expect(dragClock({ start: 20, length: 24 }, 'end', -1)).toEqual({ start: 20, length: 23 });
  expect(dragClock({ start: 20, length: 24 }, 'start', 1)).toEqual({ start: 21, length: 23 });
});

it('places either end on a named hour while keeping the other end', () => {
  expect(placeClockEdge({ start: 14, length: 1 }, 'start', 23)).toEqual({ start: 23, length: 16 });
  expect(placeClockEdge({ start: 23, length: 16 }, 'end', 0)).toEqual({ start: 23, length: 1 });
  expect(placeClockEdge({ start: 0, length: 5 }, 'end', 0)).toEqual({ start: 0, length: 24 });
});

it('links a clock song only when the report holds one matching Apple Music page', () => {
  const track = (name: string, artistName: string, albumName: string, id: string) =>
    ({ name, artistName, albumName, appleMusicUrl: id && `https://music.apple.com/song/${id}` }) as RankedSong;
  const song = (name: string, artistName: string, albumName: string) => ({ name, artistName, albumName, hourlyMs: [] });
  const tracks = [
    track('Blue', 'Ada', 'Sky', '1'), track('Blue', 'Ada', 'Live', '2'), track('Red', 'Bo', 'Clay', ''), track('Gold', 'Cy', 'Ore', '3'),
  ];
  expect(clockSongUrl(song('blue', 'ADA', 'Sky'), tracks)).toBe('https://music.apple.com/song/1');
  expect(clockSongUrl(song('Blue', '', 'Live'), tracks)).toBe('https://music.apple.com/song/2');
  expect(clockSongUrl(song('Gold', 'Cy', ''), tracks)).toBe('https://music.apple.com/song/3');
  expect(clockSongUrl(song('Blue', 'Ada', ''), tracks)).toBeUndefined();
  expect(clockSongUrl(song('Red', 'Bo', 'Clay'), tracks)).toBeUndefined();
  expect(clockSongUrl(song('Gold', '', ''), tracks)).toBeUndefined();
  expect(clockSongUrl(song('Gold', 'Someone Else', 'Ore'), tracks)).toBeUndefined();
});

function year(entries: Record<number, number>) {
  return Array.from({ length: 12 }, (_, month) => (entries[month] ?? 0) * MINUTE);
}

function song(rank: number, genreNames: string[], months: number[]) {
  return { rank, genreNames, history: { plays: 1, ms: months.reduce((a, b) => a + b, 0), months } };
}

const shares = (values: number[]) => values.map(value => Number(value.toFixed(3)));

describe('genreSeasons', () => {
  it('follows the lead genre when it changes mid-year', () => {
    const seasons = genreSeasons([
      song(1, ['Pop'], year({ 0: 70, 1: 70, 2: 70, 3: 70, 4: 70, 5: 70, 6: 10, 7: 10, 8: 10, 9: 10, 10: 10, 11: 10 })),
      song(2, ['Mandopop', 'Pop'], year({ 0: 20, 1: 20 })),
      song(3, ['Alternative Rock'], year({ 0: 20, 1: 20, 2: 20, 3: 20, 4: 20, 5: 20, 6: 60, 7: 60, 8: 60, 9: 60, 10: 60, 11: 60 })),
    ]);
    expect(seasons.covered).toBe(1);
    expect(seasons.genres.map(genre => [genre.key, genre.name])).toEqual([['pop', 'Pop'], ['rock', 'Alternative Rock']]);
    expect(shares(seasons.genres[0].share)).toEqual([0.818, 0.818, 0.778, 0.778, 0.778, 0.778, 0.143, 0.143, 0.143, 0.143, 0.143, 0.143]);
    for (let month = 0; month < 12; month++) {
      expect(seasons.genres[0].share[month] + seasons.genres[1].share[month] + seasons.other[month]).toBeCloseTo(1);
    }
    const shift = genreShift(seasons);
    expect(shift).toMatchObject({ month: 6, from: { key: 'pop' }, to: { key: 'rock' } });
  });

  it('reports how much listening carries a genre so thin coverage can be held back', () => {
    const seasons = genreSeasons([
      song(1, ['Jazz'], year({ 0: 30, 1: 30 })),
      song(2, [], year({ 0: 40, 1: 40 })),
      song(3, ['Music'], year({ 0: 30, 1: 30 })),
      { rank: 4, genreNames: ['Rock'], history: { plays: 3, ms: 900000 } },
    ]);
    expect(seasons.covered).toBeCloseTo(0.3);
    expect(seasons.covered).toBeLessThan(MIN_GENRE_COVERAGE);
    expect(seasons.genres.map(genre => genre.key)).toEqual(['jazz']);
    expect(seasons.genres[0].share.slice(0, 3)).toEqual([1, 1, 0]);
  });

  it('orders equal totals by chart rank without declaring a shift on tied months', () => {
    const seasons = genreSeasons([
      song(4, ['Jazz'], year({ 0: 30, 1: 10 })),
      song(2, ['Rock'], year({ 0: 30, 1: 10 })),
      song(9, ['Folk'], year({ 1: 40 })),
    ]);
    expect(seasons.genres.map(genre => genre.key)).toEqual(['rock', 'jazz', 'folk']);
    expect(genreShift(seasons)).toBeNull();
    const pair = genreSeasons([song(1, ['Rock'], year({ 0: 10, 1: 10, 2: 10 })), song(2, ['Jazz'], year({ 0: 10, 1: 10, 2: 10 }))]);
    expect(genreShift(pair)).toBeNull();
  });

  it('shows a single-genre listener as one full band', () => {
    const seasons = genreSeasons([
      song(1, ['K-Pop'], year({ 2: 50, 3: 40 })),
      song(2, ['Pop'], year({ 2: 10, 4: 30 })),
    ]);
    expect(seasons.genres).toHaveLength(1);
    expect(seasons.genres[0]).toMatchObject({ key: 'pop', name: 'K-Pop' });
    expect(seasons.genres[0].share).toEqual(year({ 2: 1, 3: 1, 4: 1 }).map(value => value / MINUTE));
    expect(seasons.other.every(value => value === 0)).toBe(true);
    expect(genreShift(seasons)).toBeNull();
  });

  it('leaves silent months empty and reads a change across them', () => {
    const seasons = genreSeasons([
      song(1, ['Classical'], year({ 0: 50, 1: 50, 2: 50 })),
      song(2, ['Jazz'], year({ 6: 50, 7: 50, 9: 50 })),
    ]);
    expect(seasons.genres[0].share.slice(3, 6)).toEqual([0, 0, 0]);
    expect(seasons.genres[1].share.slice(3, 6)).toEqual([0, 0, 0]);
    expect(seasons.other).toEqual(Array(12).fill(0));
    expect(genreShift(seasons)).toMatchObject({ month: 6, from: { key: 'classical' }, to: { key: 'jazz' } });
    expect(genreShift(genreSeasons([]))).toBeNull();
    expect(genreSeasons([])).toEqual({ genres: [], other: Array(12).fill(0), covered: 0 });
  });

  it('names at most five genres and folds the long tail into other', () => {
    const names = ['Pop', 'Rock', 'Jazz', 'Classical', 'Folk', 'Country', 'Reggae'];
    const seasons = genreSeasons([
      ...names.map((name, index) => song(index + 1, [name], year({ 0: 100 - index * 10 }))),
      song(8, ['Ambient'], year({ 0: 5 })),
    ]);
    expect(seasons.genres.map(genre => genre.key)).toEqual(['pop', 'rock', 'jazz', 'classical', 'folk']);
    expect(seasons.other[0]).toBeCloseTo((50 + 40 + 5) / 495);
  });

  it('prefers the change that holds the longest, ignoring one-month blips', () => {
    const seasons = genreSeasons([
      song(1, ['Pop'], year({ 0: 50, 1: 50, 2: 5, 3: 50, 4: 50, 5: 5, 6: 5, 7: 5, 8: 5, 9: 5, 10: 5, 11: 5 })),
      song(2, ['Rock'], year({ 0: 5, 1: 5, 2: 50, 3: 5, 4: 5, 5: 50, 6: 50, 7: 50, 8: 50, 9: 50, 10: 50, 11: 50 })),
    ]);
    expect(genreShift(seasons)).toMatchObject({ month: 5, from: { key: 'pop' }, to: { key: 'rock' } });
  });
});

describe('peaks', () => {
  const insights = (monthlyMs: number[], hourlyMs: number[] | null): ListeningInsights => ({
    totalMinutes: 1, monthlyMs, hourlyMs,
  });

  it('finds the busiest local hour and month, earliest on ties', () => {
    const hours = Array<number>(24).fill(0);
    hours[8] = 40;
    hours[22] = 90;
    hours[23] = 90;
    expect(peakHour(insights(year({ 3: 5, 9: 5 }), hours))).toBe(22);
    expect(peakMonth(insights(year({ 3: 5, 9: 5 }), hours))).toBe(3);
  });

  it('has no peak without a clock or without listening', () => {
    expect(peakHour(insights(year({ 1: 1 }), null))).toBeNull();
    expect(peakHour(insights(year({ 1: 1 }), Array(24).fill(0)))).toBeNull();
    expect(peakMonth(insights(year({}), null))).toBeNull();
  });
});

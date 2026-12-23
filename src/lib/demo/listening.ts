import { primaryGenre } from '../listening-preference';
import type { ListeningInsights, RankedSong } from '../types';
import { createRng, hashString } from './artwork-generator';

type Bump = readonly [hour: number, height: number, width: number];

const DAY_SHAPES = {
  commute: [[8, 1, 1.1], [18.5, 1.1, 1.4], [22, 0.55, 1.6]],
  desk: [[10.5, 0.85, 2], [15, 1, 2.2], [21, 0.5, 1.6]],
  evening: [[20.5, 1.2, 2], [13, 0.35, 1.8], [8, 0.3, 1]],
  night: [[23, 1.2, 2], [1.5, 0.6, 1.5], [15, 0.3, 3]],
  morning: [[7.5, 0.9, 1.4], [10, 0.7, 2], [21.5, 1, 1.8]],
} satisfies Record<string, readonly Bump[]>;

const YEAR_SHAPES = {
  steady: [1, 0.94, 1.02, 0.98, 1.03, 0.97, 1.05, 1.01, 0.96, 1.02, 0.99, 1.04],
  summer: [0.78, 0.8, 0.88, 0.95, 1.05, 1.18, 1.3, 1.26, 1.04, 0.92, 0.84, 0.86],
  winter: [1.24, 1.12, 0.98, 0.9, 0.84, 0.8, 0.82, 0.86, 0.95, 1.06, 1.16, 1.3],
  rising: [0.7, 0.74, 0.8, 0.86, 0.92, 0.98, 1.04, 1.1, 1.14, 1.2, 1.24, 1.3],
  autumn: [0.92, 0.86, 0.88, 0.9, 0.94, 0.96, 0.98, 1.02, 1.16, 1.24, 1.2, 1.04],
} satisfies Record<string, readonly number[]>;

export interface ListeningProfile {
  minutes: number;
  day: keyof typeof DAY_SHAPES;
  year: keyof typeof YEAR_SHAPES;
}

const MINUTE_MS = 60_000;
const CHART_SHARE = 0.38;
const RANK_DECAY = 0.5;
const QUIET_HOUR = 0.04;
const SEASON_FLOOR = 0.3;
const SEASON_WIDTH = 1.7;

function total(values: readonly number[]) {
  let sum = 0;
  for (const value of values) sum += value;
  return sum;
}

function jitter(rand: () => number, spread: number) {
  return 1 - spread + 2 * spread * rand();
}

function spread(amount: number, weights: readonly number[]) {
  const sum = total(weights);
  const exact = weights.map(weight => amount * weight / sum);
  const parts = exact.map(Math.floor);
  const order = exact.map((value, index) => ({ index, rest: value - parts[index] })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (let left = amount - total(parts), next = 0; left > 0; left--, next++) parts[order[next % order.length].index]++;
  return parts;
}

function circularDistance(a: number, b: number, period: number) {
  const distance = Math.abs(a - b) % period;
  return Math.min(distance, period - distance);
}

function bell(distance: number, width: number) {
  return Math.exp(-(distance ** 2) / (2 * width ** 2));
}

function dayWeights(bumps: readonly Bump[], rand: () => number) {
  return Array.from({ length: 24 }, (_, hour) => {
    let weight = QUIET_HOUR;
    for (const [center, height, width] of bumps) weight += height * bell(circularDistance(hour + 0.5, center, 24), width);
    return weight * jitter(rand, 0.08);
  });
}

function seasonWeights(song: RankedSong, year: number, shape: readonly number[]) {
  const nudge = hashString(song.albumId ?? song.albumName) % 3 - 1;
  const peak = (hashString(primaryGenre(song.genreNames) ?? '') + nudge + 12) % 12;
  const released = song.releaseDate.startsWith(`${year}-`) ? Number(song.releaseDate.slice(5, 7)) - 1 : 0;
  return shape.map((weight, month) => month < released ? 0
    : weight * (SEASON_FLOOR + bell(circularDistance(month, peak, 12), SEASON_WIDTH)));
}

function clockSongs(songs: RankedSong[], hourlyMs: number[], rand: () => number) {
  const remaining = [...hourlyMs];
  return songs.map(({ name, artistName, albumName, history }) => {
    const peak = rand() * 24;
    const weights = remaining.map((ms, hour) => ms * (0.08 + bell(circularDistance(hour, peak, 24), 1.6)));
    const amounts = spread(history!.ms, weights).map((ms, hour) => Math.min(ms, remaining[hour]));
    amounts.forEach((ms, hour) => remaining[hour] -= ms);
    const extra = history!.ms - total(amounts);
    if (extra) {
      spread(extra, remaining).forEach((ms, hour) => {
        remaining[hour] -= ms;
        amounts[hour] += ms;
      });
    }
    return { name, artistName, albumName, hourlyMs: amounts };
  });
}

export function withListening(songs: RankedSong[], year: number, profile: ListeningProfile, seed: string) {
  const rand = createRng(hashString(`listening:${seed}`));
  const targetMs = Math.round(profile.minutes * jitter(rand, 0.06)) * MINUTE_MS;
  const chartMs = targetMs * CHART_SHARE * jitter(rand, 0.12);
  const yearShape = YEAR_SHAPES[profile.year].map(weight => weight * jitter(rand, 0.07));
  const completion = songs.map(() => 0.82 + 0.15 * rand());
  const pull = songs.map(song => song.rank ** -RANK_DECAY);
  const unit = chartMs / total(songs.map((song, index) => pull[index] * song.durationInMillis * completion[index]));
  const monthlyMs = Array<number>(12).fill(0);
  const played = songs.map((song, index): RankedSong => {
    const plays = Math.max(1, Math.round(unit * pull[index]));
    const ms = Math.round(plays * song.durationInMillis * completion[index]);
    const months = spread(ms, seasonWeights(song, year, yearShape));
    months.forEach((value, month) => monthlyMs[month] += value);
    return { ...song, history: { plays, ms, months } };
  });
  spread(targetMs, yearShape).forEach((target, month) => monthlyMs[month] = Math.max(monthlyMs[month], target));
  const totalMs = total(monthlyMs);
  const hourlyMs = spread(totalMs, dayWeights(DAY_SHAPES[profile.day], rand));
  const insights: ListeningInsights = {
    totalMinutes: Math.round(totalMs / MINUTE_MS),
    monthlyMs,
    hourlyMs,
    clockSongs: clockSongs(played, hourlyMs, rand),
  };
  return { songs: played, insights };
}

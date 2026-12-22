import { canonical } from './catalog-name';
import { classifyGenre, primaryGenre } from './listening-preference';
import type { GenreSeason, GenreSeasons, GenreShift, ListeningInsights, RankedSong } from './types';

const SEASON_GENRES = 5;
const MIN_SEASON_SHARE = 0.04;
const MIN_SHIFT_MONTHS = 2;
export const MIN_GENRE_COVERAGE = 0.6;

type SeasonSong = Pick<RankedSong, 'rank' | 'genreNames' | 'history'>;

interface Bucket {
  key: string;
  ms: number;
  bestRank: number;
  months: number[];
  names: Map<string, number>;
}

const emptyYear = () => Array<number>(12).fill(0);

function total(values: readonly number[]) {
  let sum = 0;
  for (const value of values) sum += value;
  return sum;
}

function peak(values: readonly number[]) {
  let best = -1;
  for (let index = 0; index < values.length; index++) {
    if (values[index] > 0 && (best < 0 || values[index] > values[best])) best = index;
  }
  return best < 0 ? null : best;
}

export function peakHour({ hourlyMs }: ListeningInsights) {
  return hourlyMs && peak(hourlyMs);
}

export function peakMonth({ monthlyMs }: ListeningInsights) {
  return peak(monthlyMs);
}

function loudestName(names: Map<string, number>) {
  let loudest = '';
  let loudestMs = -1;
  for (const [name, ms] of names) {
    if (ms > loudestMs) {
      loudest = name;
      loudestMs = ms;
    }
  }
  return loudest;
}

export function genreSeasons(songs: readonly SeasonSong[]): GenreSeasons {
  const buckets = new Map<string, Bucket>();
  let heard = 0;
  let covered = 0;
  for (const { rank, genreNames, history } of songs) {
    const months = history?.months;
    if (!months) continue;
    const ms = total(months);
    if (!ms) continue;
    heard += ms;
    const name = primaryGenre(genreNames);
    if (!name) continue;
    covered += ms;
    const key = canonical(name);
    const family = classifyGenre(key).family ?? key;
    let bucket = buckets.get(family);
    if (!bucket) {
      bucket = { key: family, ms: 0, bestRank: rank, months: emptyYear(), names: new Map() };
      buckets.set(family, bucket);
    }
    bucket.ms += ms;
    bucket.bestRank = Math.min(bucket.bestRank, rank);
    for (let month = 0; month < 12; month++) bucket.months[month] += months[month] ?? 0;
    bucket.names.set(name, (bucket.names.get(name) ?? 0) + ms);
  }
  const ranked = [...buckets.values()].sort((a, b) => b.ms - a.ms || a.bestRank - b.bestRank);
  const named = ranked.filter((bucket, index) => index < SEASON_GENRES && bucket.ms >= covered * MIN_SEASON_SHARE);
  const monthCovered = emptyYear();
  const rest = emptyYear();
  for (const bucket of ranked) {
    const isNamed = named.includes(bucket);
    for (let month = 0; month < 12; month++) {
      monthCovered[month] += bucket.months[month];
      if (!isNamed) rest[month] += bucket.months[month];
    }
  }
  const share = (months: number[]) => months.map((ms, month) => monthCovered[month] ? ms / monthCovered[month] : 0);
  return {
    genres: named.map(bucket => ({ key: bucket.key, name: loudestName(bucket.names), share: share(bucket.months) })),
    other: share(rest),
    covered: heard ? covered / heard : 0,
  };
}

function monthLeader(genres: readonly GenreSeason[], month: number) {
  let leader: GenreSeason | undefined;
  for (const genre of genres) {
    if (genre.share[month] > (leader?.share[month] ?? 0)) leader = genre;
  }
  return leader;
}

export function genreShift({ genres }: GenreSeasons): GenreShift | null {
  const led = Array.from({ length: 12 }, (_, month) => ({ month, leader: monthLeader(genres, month) }))
    .filter((entry): entry is { month: number; leader: GenreSeason } => !!entry.leader);
  let shift: GenreShift | null = null;
  let longestRun = 0;
  for (let index = 1; index < led.length; index++) {
    const { month, leader } = led[index];
    const from = led[index - 1].leader;
    if (leader === from) continue;
    let run = 1;
    while (index + run < led.length && led[index + run].leader === leader) run++;
    if (run >= MIN_SHIFT_MONTHS && run > longestRun) {
      shift = { month, from, to: leader };
      longestRun = run;
    }
  }
  return shift;
}

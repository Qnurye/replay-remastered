import { canonical, nameKey, original } from './catalog-name';
import { normalizeHex } from './color';
import { classifyGenre, primaryGenre } from './listening-preference';
import type { ClockSong, GenreSeason, GenreSeasons, GenreShift, ListeningInsights, RankedSong, ReplayReport, ResolvedArtwork } from './types';

const SEASON_GENRES = 5;
const MIN_SEASON_SHARE = 0.04;
const MIN_SHIFT_MONTHS = 2;
export const MIN_GENRE_COVERAGE = 0.6;
const MIN_BAND_SHARE = 0.1;

type SeasonSong = Pick<RankedSong, 'rank' | 'genreNames' | 'history'>
  & Partial<Pick<RankedSong, 'id' | 'albumId' | 'albumName' | 'artistName' | 'artwork' | 'original' | 'localizedGenre'>>;

interface Album {
  ms: number;
  artwork: ResolvedArtwork;
}

interface Bucket {
  key: string;
  ms: number;
  bestRank: number;
  months: number[];
  names: Map<string, number>;
  albums: Map<string, Album>;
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

export function annualMinutes({ insights, tierB }: Pick<ReplayReport, 'insights' | 'tierB'>) {
  return [insights?.totalMinutes, tierB?.totalMinutes]
    .find((value): value is number => typeof value === 'number' && value > 0 && Number.isFinite(value));
}

export function peakHour({ hourlyMs }: ListeningInsights) {
  return hourlyMs && peak(hourlyMs);
}

export function clockRange(anchor: number, steps: number) {
  const start = (anchor + Math.min(0, steps) + 24) % 24;
  return Array.from({ length: Math.abs(steps) + 1 }, (_, i) => (start + i) % 24);
}

export interface ClockSpan {
  start: number;
  length: number;
}

export type ClockEdge = 'start' | 'end';

const hourOfDay = (hour: number) => (hour % 24 + 24) % 24;

export function dragClock({ start, length }: ClockSpan, edge: ClockEdge, hours: number): ClockSpan {
  const reach = Math.min(24, length + (edge === 'end' ? hours : -hours));
  const next = edge === 'end' ? start + Math.min(0, reach - 1) : start + length - reach;
  return { start: hourOfDay(next), length: Math.max(1, reach) };
}

export function placeClockEdge({ start, length }: ClockSpan, edge: ClockEdge, hour: number): ClockSpan {
  return edge === 'end'
    ? { start, length: hourOfDay(hour - start) || 24 }
    : { start: hour, length: hourOfDay(start + length - hour) || 24 };
}

export function clockSongUrl(song: ClockSong, tracks: readonly RankedSong[]) {
  if (song.id) {
    const match = tracks.find(track => track.id === song.id);
    if (match) return match.appleMusicUrl || undefined;
  }
  const name = nameKey(song.name);
  const artist = nameKey(song.artistName);
  const album = nameKey(song.albumName);
  if (!name || !(artist || album)) return;
  const urls = new Set(tracks.filter(track => track.appleMusicUrl && nameKey(original(track).name) === name
    && (!artist || nameKey(original(track).artistName) === artist)
    && (!album || nameKey(original(track).albumName) === album)).map(track => track.appleMusicUrl));
  return urls.size === 1 ? [...urls][0] : undefined;
}

export function clockSelection(insights: ListeningInsights, hours: readonly number[]) {
  const sum = (values: number[]) => hours.reduce((ms, hour) => ms + values[hour], 0);
  const songs: { song: ClockSong; ms: number }[] = [];
  for (const song of insights.clockSongs ?? []) {
    const ms = sum(song.hourlyMs);
    if (!ms || (songs.length === 3 && ms <= songs[2].ms)) continue;
    songs.push({ song, ms });
    songs.sort((a, b) => b.ms - a.ms);
    if (songs.length > 3) songs.pop();
  }
  return { ms: insights.hourlyMs ? sum(insights.hourlyMs) : 0, songs };
}

export function peakMonth({ monthlyMs }: ListeningInsights) {
  return peak(monthlyMs);
}

export type MonthStory = { kind: 'close'; runner: number } | { kind: 'streak' | 'song' };

function standsOut(values: number[], best: number) {
  const recorded = values.filter(ms => ms > 0);
  return recorded.length >= 3 && values[best] > total(recorded) / recorded.length * 1.05
    && recorded.filter(ms => ms === values[best]).length === 1;
}

export function monthStory(months: number[], best: number, hasSong: boolean): MonthStory | null {
  if (!standsOut(months, best)) return null;
  const high = months[best];
  let first = best;
  let last = best;
  while (months[first - 1] >= high * 0.9) first--;
  while (months[last + 1] >= high * 0.9) last++;
  if (last - first >= 2) return { kind: 'streak' };
  const runner = peak(months.map((ms, month) => month === best ? 0 : ms));
  if (runner === null) return null;
  if (months[runner] >= high * 0.95) return { kind: 'close', runner };
  return hasSong && high >= months[runner] * 1.15 ? { kind: 'song' } : null;
}

export function peakPeriod(hours: number[], best: number) {
  if (!standsOut(hours, best)) return null;
  if (best < 5 || best >= 23) return 'late';
  if (best < 9) return 'wake';
  if (best < 12) return 'morning';
  if (best < 14) return 'lunch';
  if (best < 17) return 'afternoon';
  if (best < 20) return 'commute';
  return 'evening';
}

export function hasYearShape(insights: ListeningInsights | undefined): insights is ListeningInsights {
  return !!insights && peakMonth(insights) !== null;
}

export function hasClock(insights: ListeningInsights | undefined): insights is ListeningInsights {
  return !!insights && peakHour(insights) !== null;
}

export function coverColor(artwork: ResolvedArtwork | null) {
  if (!artwork || artwork.hasSourceBg === false || artwork.isPlaceholder) return null;
  return normalizeHex(artwork.bgColor, '') || null;
}

function loudest<T>(entries: Map<string, T>, weight: (entry: T) => number) {
  let best: [string, T] | undefined;
  for (const entry of entries) {
    if (!best || weight(entry[1]) > weight(best[1])) best = entry;
  }
  return best;
}

function albumKey({ id, albumId, albumName, artistName }: SeasonSong) {
  if (albumId) return `id:${albumId}`;
  if (albumName?.trim()) return `album:${canonical(artistName ?? '')}\n${canonical(albumName)}`;
  return `song:${id ?? ''}`;
}

export function genreSeasons(songs: readonly SeasonSong[]): GenreSeasons {
  const buckets = new Map<string, Bucket>();
  const localized = new Map<string, string>();
  let heard = 0;
  let covered = 0;
  for (const song of songs) {
    const { rank, genreNames, history, artwork } = song;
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
      bucket = { key: family, ms: 0, bestRank: rank, months: emptyYear(), names: new Map(), albums: new Map() };
      buckets.set(family, bucket);
    }
    bucket.ms += ms;
    bucket.bestRank = Math.min(bucket.bestRank, rank);
    for (let month = 0; month < 12; month++) bucket.months[month] += months[month] ?? 0;
    if (song.localizedGenre) localized.set(name, song.localizedGenre);
    bucket.names.set(name, (bucket.names.get(name) ?? 0) + ms);
    if (artwork) {
      const album = albumKey(song.original ?? song);
      const entry = bucket.albums.get(album);
      if (entry) entry.ms += ms;
      else bucket.albums.set(album, { ms, artwork });
    }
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
    genres: named.map(bucket => {
      const name = loudest(bucket.names, ms => ms)?.[0] ?? '';
      return {
        key: bucket.key,
        name: localized.get(name) ?? name,
        share: share(bucket.months),
        cover: loudest(bucket.albums, album => album.ms)?.[1].artwork ?? null,
      };
    }),
    other: share(rest),
    covered: heard ? covered / heard : 0,
  };
}

function heardMonths({ genres, other }: GenreSeasons) {
  return other.map((value, month) => genres.reduce((sum, genre) => sum + genre.share[month], value) > 0);
}

export function genreBands(seasons: GenreSeasons): GenreSeasons {
  const heard = heardMonths(seasons);
  const count = heard.filter(Boolean).length;
  const meanShare = (genre: GenreSeason) => count ? total(genre.share.filter((_, month) => heard[month])) / count : 0;
  const leads = new Set(leaders(seasons.genres).map(entry => entry.leader));
  const genres = seasons.genres.filter(genre => leads.has(genre) || meanShare(genre) >= MIN_BAND_SHARE);
  const folded = seasons.genres.filter(genre => !genres.includes(genre));
  const other = seasons.other.map((value, month) => folded.reduce((sum, genre) => sum + genre.share[month], value));
  return { genres, other, covered: seasons.covered };
}

export function hasGenreSeasons(bands: GenreSeasons | null | undefined): bands is GenreSeasons {
  return !!bands && bands.covered >= MIN_GENRE_COVERAGE && bands.genres.length >= 2;
}

function monthLeader(genres: readonly GenreSeason[], month: number) {
  let leader: GenreSeason | undefined;
  let best = 0;
  for (const genre of genres) {
    const share = genre.share[month];
    if (share > best) {
      best = share;
      leader = genre;
    } else if (share === best) {
      leader = undefined;
    }
  }
  return leader;
}

function leaders(genres: readonly GenreSeason[]) {
  return Array.from({ length: 12 }, (_, month) => ({ month, leader: monthLeader(genres, month) }))
    .filter((entry): entry is { month: number; leader: GenreSeason } => !!entry.leader);
}

export function genreShift({ genres }: GenreSeasons): GenreShift | null {
  const led = leaders(genres);
  let shift: GenreShift | null = null;
  let longestRun = 0;
  let previous: GenreSeason | undefined;
  for (let index = 0; index < led.length;) {
    const { month, leader } = led[index];
    let end = index + 1;
    while (end < led.length && led[end].leader === leader) end++;
    const run = end - index;
    if (run >= MIN_SHIFT_MONTHS) {
      if (previous && previous !== leader && run > longestRun) {
        let crossing = month;
        while (crossing > 0 && leader.share[crossing - 1] > previous.share[crossing - 1]) crossing--;
        shift = { month: crossing, from: previous, to: leader };
        longestRun = run;
      }
      previous = leader;
    }
    index = end;
  }
  return shift;
}

export function genreLead({ genres }: GenreSeasons) {
  const led = leaders(genres);
  let lead: GenreSeason | null = null;
  let months = 0;
  for (const genre of genres) {
    const count = led.filter(entry => entry.leader === genre).length;
    if (count > months) {
      lead = genre;
      months = count;
    } else if (count === months) {
      lead = null;
    }
  }
  return lead && { genre: lead, allYear: months === 12 };
}

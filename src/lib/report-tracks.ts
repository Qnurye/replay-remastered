import { validDuration } from './catalog-name';
import type { RankedSong, ReplayReport, SongAnalysis } from './types';

const indices = new WeakMap<RankedSong[], Map<number, RankedSong>>();

export function chartPosition(song: RankedSong) {
  return song.source === 'apple-music' ? song.appleRank : song.rank;
}

export function chartedSongs(songs: readonly RankedSong[]) {
  return songs.filter(song => chartPosition(song) !== undefined);
}

export function trackAt({ tracks }: Pick<SongAnalysis, 'tracks'>, rank?: number | null) {
  if (rank == null) return null;
  const candidate = tracks[rank - 1];
  if (candidate?.rank === rank) return candidate;
  let index = indices.get(tracks);
  if (!index) {
    index = new Map(tracks.map(song => [song.rank, song]));
    indices.set(tracks, index);
  }
  return index.get(rank) ?? null;
}

export function durationPair(report: ReplayReport) {
  const { mix } = report.portrait;
  const history = report.tierB?.chart?.durationComparison;
  if (!history && mix.missingRanks?.length) return null;
  const longest = trackAt(report.analysis, history?.longestRank ?? mix.longest);
  const shortest = trackAt(report.analysis, history?.shortestRank ?? mix.shortest);
  if (!longest || !shortest || longest.id === shortest.id || !validDuration(longest) || !validDuration(shortest)) return null;
  const fits = Math.floor(longest.durationInMillis / shortest.durationInMillis);
  return fits >= 2 ? { longest, shortest, fits } : null;
}

export function resolveSides(profile: SongAnalysis) {
  const { tracks, sides, age } = profile;
  return {
    a: trackAt(profile, sides.a) ?? tracks[0],
    b: trackAt(profile, sides.b),
    birthYear: age.birthYear,
    listeningAge: age.listeningAge,
  };
}

export function featuredTracks(report: ReplayReport) {
  return {
    a: trackAt(report.portrait, report.portrait.sides.a) ?? report.topSong,
    b: trackAt(report.analysis, report.analysis.sides.b) ?? undefined,
  };
}

export function identityTracks(report: ReplayReport) {
  const defaults = featuredTracks(report);
  const ranks = report.portrait.verdict.recordRanks;
  const a = trackAt(report.portrait, ranks?.[0]);
  if (!a || !ranks) return defaults;
  const other = ranks.slice(1)
    .map(rank => trackAt(report.portrait, rank))
    .find(song => song && song.rank !== a.rank && (ranks.length === 2 || song.artwork.url !== a.artwork.url));
  const b = other ?? [defaults.b, defaults.a].find(song => song && song.rank !== a.rank && song.artwork.url !== a.artwork.url);
  return { a, b };
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

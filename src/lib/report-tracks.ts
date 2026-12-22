import type { RankedSong, ReplayReport, SongAnalysis } from './types';

const indices = new WeakMap<RankedSong[], Map<number, RankedSong>>();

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

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function releaseTicks(songs: RankedSong[], year: number) {
  const count = Math.min(4, songs.length);
  return Array.from({ length: count }, (_, i) => {
    const start = Math.floor(i * songs.length / count);
    const end = Math.floor((i + 1) * songs.length / count);
    let current = 0;
    for (let index = start; index < end; index++) {
      if (songs[index].releaseYear === year) current++;
    }
    return { total: end - start, current };
  });
}

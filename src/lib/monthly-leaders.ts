import { nameKey } from './catalog-name';
import type { MonthlyHighlight, RankedSong, ResolvedArtwork } from './types';

export interface MonthlyWinner {
  name: string;
  albumKey?: string;
  artwork?: ResolvedArtwork;
}

interface Leader extends MonthlyWinner {
  ms: number;
  longest: number;
}

function tally(buckets: Map<string, Leader>, key: string, name: string, ms: number, artwork: ResolvedArtwork) {
  const item = buckets.get(key);
  if (!item) {
    buckets.set(key, { name, ms, longest: ms, artwork });
    return;
  }
  item.ms += ms;
  if (ms > item.longest) {
    item.longest = ms;
    item.artwork = artwork;
  }
}

function first(buckets: Map<string, Leader>, kind: 'artist' | 'album'): MonthlyWinner | undefined {
  let best: Leader | undefined;
  let albumKey: string | undefined;
  for (const [key, item] of buckets) {
    if (best && item.ms <= best.ms) continue;
    best = item;
    if (kind === 'album') albumKey = key;
  }
  return best && { name: best.name, artwork: best.artwork, albumKey };
}

export function monthlyWinners(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  const groups = Array.from({ length: 12 }, () => ({ artists: new Map<string, Leader>(), albums: new Map<string, Leader>() }));
  for (const track of tracks) {
    const times = track.history?.months;
    if (!times?.length) continue;
    const artist = nameKey(track.artistName);
    const album = nameKey(track.albumName);
    const albumKey = track.albumId || `${artist}\0${album}`;
    for (let index = 0; index < groups.length; index++) {
      const ms = times[index];
      if (!(ms > 0)) continue;
      const group = groups[index];
      if (artist) tally(group.artists, artist, track.artistName, ms, track.artwork);
      if (album) tally(group.albums, albumKey, track.albumName, ms, track.artwork);
    }
  }
  return groups.map(({ artists, albums }, index) => {
    const chart = monthly.find(entry => entry.month === index + 1);
    const official = chart?.topArtist?.id.startsWith('local-month-artist-') ? undefined : chart?.topArtist?.name;
    const key = nameKey(official);
    if (!official || !key) return { artist: first(artists, 'artist'), album: first(albums, 'album') };
    const credited = (song?: { artistName: string }) => nameKey(song?.artistName) === key;
    const artwork = artists.get(key)?.artwork
      ?? (credited(chart?.topSong) ? chart?.topSong : tracks.find(credited))?.artwork;
    return { artist: { name: official, artwork }, album: first(albums, 'album') };
  });
}

export function leaderNames(winners: ReturnType<typeof monthlyWinners>) {
  return winners.map(({ artist, album }) => ({ artist: artist?.name, album: album?.name }));
}

export function monthlyLeaders(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  return leaderNames(monthlyWinners(tracks, monthly));
}

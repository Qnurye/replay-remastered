import { canonical } from './catalog-name';
import type { MonthlyHighlight, RankedSong } from './types';

interface Leader {
  name: string;
  ms: number;
}

function tally(buckets: Map<string, Leader>, key: string, name: string, ms: number) {
  const item = buckets.get(key);
  if (item) item.ms += ms;
  else buckets.set(key, { name, ms });
}

function first(buckets: Map<string, Leader>) {
  let best: Leader | undefined;
  for (const item of buckets.values()) {
    if (!best || item.ms > best.ms) best = item;
  }
  return best?.name;
}

export function monthlyLeaders(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  const groups = Array.from({ length: 12 }, () => ({ artists: new Map<string, Leader>(), albums: new Map<string, Leader>() }));
  for (const track of tracks) {
    const times = track.history?.months;
    if (!times?.length) continue;
    const artist = canonical(track.artistName);
    const album = canonical(track.albumName);
    const albumKey = track.albumId || `${artist}\0${album}`;
    for (let index = 0; index < groups.length; index++) {
      const ms = times[index];
      if (!(ms > 0)) continue;
      const group = groups[index];
      if (artist && artist !== 'unknown artist') tally(group.artists, artist, track.artistName, ms);
      if (album && album !== 'unknown album') tally(group.albums, albumKey, track.albumName, ms);
    }
  }
  return groups.map(({ artists, albums }, index) => {
    const chart = monthly.find(entry => entry.month === index + 1)?.topArtist;
    const official = chart && !chart.id.startsWith('local-month-artist-') ? chart.name : undefined;
    return { artist: official || first(artists), album: first(albums) };
  });
}

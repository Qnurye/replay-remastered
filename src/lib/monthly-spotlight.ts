import { canonical, hasSongTitle, nameKey } from './catalog-name';
import type { monthlySongs } from './listening-insights';
import type { MonthlyWinner, monthlyWinners } from './monthly-leaders';

export interface MonthlySpotlight extends MonthlyWinner {
  kind: 'artist' | 'album' | 'song';
  artistName?: string;
}

function winKey({ kind, name, artistName, albumKey }: MonthlySpotlight) {
  if (kind === 'album' && albumKey) return `album\0${albumKey}`;
  return [kind, kind === 'song' ? canonical(name) : nameKey(name), canonical(artistName)].join('\0');
}

const hasCover = ({ artwork }: MonthlySpotlight) => Boolean(artwork?.url && !artwork.isPlaceholder);

export function monthlySpotlights(leaders: ReturnType<typeof monthlyWinners>, songs: ReturnType<typeof monthlySongs>) {
  const months = leaders.map(({ artist, album }, month) => {
    const winners: MonthlySpotlight[] = [];
    const song = songs.get(month);
    if (artist) winners.push({ kind: 'artist', ...artist });
    if (album) winners.push({ kind: 'album', ...album });
    if (song && hasSongTitle(song)) {
      winners.push({ kind: 'song', name: song.name, artistName: song.artistName, artwork: song.artwork });
    }
    return winners;
  });
  const wins = new Map<string, number>();
  for (const winner of months.flat()) {
    const key = winKey(winner);
    wins.set(key, (wins.get(key) ?? 0) + 1);
  }
  const count = (winner: MonthlySpotlight) => wins.get(winKey(winner)) ?? 0;
  return months.map((winners): MonthlySpotlight | undefined => winners.sort((a, b) =>
    count(a) - count(b) || Number(hasCover(b)) - Number(hasCover(a)))[0]);
}

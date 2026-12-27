import { nameKey } from './catalog-name';
import type { MonthlyHighlight, RankedSong } from './types';

export class ArtistTally {
  private readonly totals = new Map<string, { name: string; total: number }>();

  add(name: string | undefined, amount: number) {
    if (!(amount > 0) || !name) return;
    const key = nameKey(name);
    if (!key) return;
    const item = this.totals.get(key);
    if (item) item.total += amount;
    else this.totals.set(key, { name, total: amount });
  }

  winner() {
    let best: { name: string; total: number } | undefined;
    for (const item of this.totals.values()) {
      if (!best || item.total > best.total) best = item;
    }
    return best?.name;
  }
}

export function reportedArtist({ topArtist }: MonthlyHighlight) {
  if (!topArtist || topArtist.id?.startsWith('local-month-artist-') || !nameKey(topArtist.name)) return;
  return topArtist;
}

export function monthlyArtists(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  const reported = Array.from<MonthlyHighlight['topArtist']>({ length: 12 });
  for (const entry of monthly) {
    const artist = reportedArtist(entry);
    if (artist && entry.month >= 1 && entry.month <= 12) reported[entry.month - 1] = artist;
  }
  const missing = reported.flatMap((artist, month) => artist ? [] : [{ month, tally: new ArtistTally() }]);
  if (!missing.length) return reported;
  for (const { artistName, history } of tracks) {
    const times = history?.months;
    if (!times?.length) continue;
    for (const { month, tally } of missing) tally.add(artistName, times[month]);
  }
  for (const { month, tally } of missing) {
    const name = tally.winner();
    if (name) reported[month] = { name };
  }
  return reported;
}

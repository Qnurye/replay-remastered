import { canonical, hasSongTitle, isCatalogId, nameKey, original } from './catalog-name';
import type { MonthlyAlbum, MonthlyArtist, MonthlyHighlight, RankedAlbum, RankedSong } from './types';

export class Tally<T> {
  private readonly totals = new Map<string, { value: T; total: number }>();

  add(key: string, value: T, amount: number) {
    if (!(amount > 0) || !key) return;
    const item = this.totals.get(key);
    if (item) item.total += amount;
    else this.totals.set(key, { value, total: amount });
  }

  winner() {
    let best: { value: T; total: number } | undefined;
    for (const item of this.totals.values()) {
      if (!best || item.total > best.total) best = item;
    }
    return best?.value;
  }
}

type Reported<T> = (entry: MonthlyHighlight) => T | undefined;

const reportedArtist: Reported<MonthlyArtist> = ({ topArtist }) => {
  if (!topArtist || topArtist.id?.startsWith('local-month-artist-') || !nameKey(topArtist.name)) return;
  return topArtist;
};
const reportedSong: Reported<NonNullable<MonthlyHighlight['topSong']>> = ({ topSong }) =>
  topSong && hasSongTitle(topSong) ? topSong : undefined;
const reportedAlbum: Reported<MonthlyAlbum> = ({ topAlbum }) =>
  topAlbum && nameKey(topAlbum.name) ? topAlbum : undefined;

function byMonth<T>(monthly: readonly MonthlyHighlight[], reported: Reported<T>) {
  const months = Array.from<T | undefined>({ length: 12 });
  for (const entry of monthly) {
    const leader = reported(entry);
    if (leader && entry.month >= 1 && entry.month <= 12) months[entry.month - 1] = leader;
  }
  return months;
}

export function hasMonthlyLeaders(monthly: readonly MonthlyHighlight[]) {
  return [reportedArtist, reportedSong, reportedAlbum]
    .some(reported => byMonth<unknown>(monthly, reported).filter(Boolean).length >= 2);
}

function completeMonths<T>(
  leaders: (T | undefined)[], tracks: readonly RankedSong[],
  keyOf: (song: RankedSong) => string, describe: (song: RankedSong) => T,
) {
  const missing = leaders.flatMap((leader, month) => leader ? [] : [{ month, tally: new Tally<RankedSong>() }]);
  if (!missing.length) return leaders;
  for (const song of tracks) {
    const amounts = song.history?.monthWeights ?? song.history?.months;
    if (!amounts?.length) continue;
    const key = keyOf(song);
    for (const { month, tally } of missing) tally.add(key, song, amounts[month]);
  }
  for (const { month, tally } of missing) {
    const song = tally.winner();
    if (song) leaders[month] = describe(song);
  }
  return leaders;
}

export function monthlyArtists(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  return completeMonths(byMonth(monthly, reportedArtist), tracks, song => nameKey(original(song).artistName), song => ({
    name: song.artistName, ...(song.original && { original: { name: song.original.artistName } }),
  }));
}

export function monthlySongs(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[]) {
  return completeMonths(byMonth(monthly, reportedSong), tracks, song => hasSongTitle(song) ? song.id : '', song => song);
}

export function albumLabel({ name, artistName }: Pick<MonthlyAlbum, 'name' | 'artistName'>) {
  return nameKey(name) && `${canonical(artistName)}\n${canonical(name)}`;
}

export function monthlyAlbums(tracks: readonly RankedSong[], monthly: readonly MonthlyHighlight[], albums: readonly RankedAlbum[] = []) {
  const labelOf = (song: RankedSong) => albumLabel({ name: original(song).albumName, artistName: original(song).artistName });
  const catalogIds = new Map<string, string>();
  for (const song of tracks) {
    const label = labelOf(song);
    if (label && isCatalogId(song.albumId) && !catalogIds.has(label)) catalogIds.set(label, song.albumId);
  }
  const catalogId = (song: RankedSong) => isCatalogId(song.albumId) ? song.albumId : catalogIds.get(labelOf(song));
  return completeMonths<MonthlyAlbum>(byMonth(monthly, reportedAlbum), tracks, song => {
    const label = labelOf(song);
    return label && (catalogId(song) ?? label);
  }, song => {
    const { albumName, artwork } = song;
    const albumId = catalogId(song) ?? song.albumId;
    const album = albumId && albums.find(item => item.id === albumId);
    const record = album && nameKey(album.artistName) ? album : song;
    return {
      id: albumId, name: albumName, artistName: record.artistName, artwork,
      ...((song.original || record.original) && {
        original: { name: original(song).albumName, artistName: (record.original ?? record).artistName },
      }),
    };
  });
}

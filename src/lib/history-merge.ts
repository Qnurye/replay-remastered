import { catalogImage } from './api/apple-artwork';
import { canonical, nameKey } from './catalog-name';
import { historyCollections, isCatalogId } from './history-collections';
import type { PlayHistoryImportResult } from './tier-b-csv';
import type { MonthlyHighlight, RankedSong, ReplayDataset } from './types';

type Chart = Pick<ReplayDataset, 'songs' | 'albums' | 'artists'>;
type Highlight = NonNullable<MonthlyHighlight['topSong']>;

function originalCover(song: Highlight) {
  return !song.artwork.isPlaceholder && catalogImage(song.artwork.url);
}

export function historyCoverage({ songs }: ReplayDataset) {
  return {
    total: songs.length,
    covers: songs.filter(originalCover).length,
    details: songs.filter(song => nameKey(song.name) && nameKey(song.artistName)
      && nameKey(song.albumName) && song.genreNames.some(nameKey) && song.releaseYear && song.durationInMillis > 0 && !song.estimatedDuration).length,
  };
}

export function searchTerm(song: Highlight) {
  if (isCatalogId(song.id) || originalCover(song) || !nameKey(song.name) || song.name === '未命名曲目') return;
  const context = nameKey(song.artistName) ? song.artistName
    : nameKey(song.albumName) && song.durationInMillis && !song.estimatedDuration ? song.albumName : '';
  if (!context) return;
  return `${song.name} ${context}`.replace(/\s+/g, ' ').trim().slice(0, 250);
}

export function matchSong(song: Highlight, candidates: RankedSong[], allowSameRecording = false) {
  if (isCatalogId(song.id)) return candidates.find(candidate => candidate.id === song.id);
  const artist = nameKey(song.artistName);
  const album = nameKey(song.albumName);
  const title = nameKey(song.name);
  const duration = song.estimatedDuration ? 0 : song.durationInMillis ?? 0;
  if (!title) return;
  if (!artist && !(album && duration)) return;
  const matches = candidates.filter(other => canonical(other.name) === title
    && (!artist || canonical(other.artistName) === artist)
    && (!album || canonical(other.albumName) === album)
    && (!duration || (other.durationInMillis > 0 && Math.abs(duration - other.durationInMillis) <= 2000)));
  const first = matches[0];
  if (matches.length === 1) return first;
  if (!allowSameRecording || !first?.isrc || !nameKey(first.albumName) || !first.durationInMillis) return;
  if (matches.every(other => other.isrc === first.isrc && other.durationInMillis === first.durationInMillis
    && canonical(other.albumName) === canonical(first.albumName) && canonical(other.artistName) === canonical(first.artistName)
    && other.releaseDate === first.releaseDate && other.contentRating === first.contentRating)) return first;
}

function withDetails(song: RankedSong, other: RankedSong): RankedSong {
  const duration = song.durationInMillis > 0 && (!song.estimatedDuration || !other.durationInMillis) ? song : other;
  return {
    ...song,
    history: song.history ?? other.history,
    name: song.name || other.name,
    artistName: song.artistName || other.artistName,
    albumName: song.albumName || other.albumName,
    albumId: song.albumId ?? other.albumId,
    composerName: song.composerName || other.composerName,
    releaseDate: song.releaseDate || other.releaseDate,
    releaseYear: song.releaseYear || other.releaseYear,
    genreNames: song.genreNames.length ? song.genreNames : other.genreNames,
    artwork: originalCover(song) || !originalCover(other) ? song.artwork : other.artwork,
    durationInMillis: duration.durationInMillis,
    estimatedDuration: !!duration.estimatedDuration,
    appleMusicUrl: song.appleMusicUrl || other.appleMusicUrl,
    isrc: song.isrc || other.isrc,
    workName: song.workName || other.workName,
    movementName: song.movementName || other.movementName,
    movementCount: song.movementCount ?? other.movementCount,
    movementNumber: song.movementNumber ?? other.movementNumber,
    audioTraits: song.audioTraits ?? other.audioTraits,
    isAppleDigitalMaster: song.isAppleDigitalMaster ?? other.isAppleDigitalMaster,
    contentRating: song.contentRating || other.contentRating,
    previewUrl: song.previewUrl || other.previewUrl,
  };
}

function enrichMonths(months: MonthlyHighlight[], songs: RankedSong[], matchNames: boolean) {
  return months.map(entry => {
    if (!entry.topSong) return entry;
    const { topSong } = entry;
    const track = songs.find(track => track.id === topSong.id) ?? (matchNames ? matchSong(topSong, songs) : undefined);
    if (!track) return entry;
    const { id, name, artistName, albumName, artwork, appleMusicUrl } = track;
    return { ...entry, topSong: { id, name, artistName, albumName, artwork, appleMusicUrl } };
  });
}

export function enrichHistory(local: ReplayDataset, catalog: Chart, matchNames = false) {
  const songs = local.songs.map(song => {
    if (!matchNames && !isCatalogId(song.id)) return song;
    const match = matchSong(song, catalog.songs);
    if (!match) return song;
    const enriched = withDetails(match, song);
    return {
      ...enriched, id: song.id, rank: song.rank, history: song.history,
      artwork: originalCover(enriched) ? enriched.artwork : song.artwork,
    };
  });
  const extended = local.extended && {
    ...local.extended,
    monthly: enrichMonths(local.extended.monthly, [...songs, ...catalog.songs], matchNames),
  };
  return {
    ...local, songs, extended,
    ...historyCollections(songs, { albums: [...local.albums, ...catalog.albums], artists: [...local.artists, ...catalog.artists] }),
  };
}

export function mergeHistory(history: ReplayDataset, official: ReplayDataset) {
  if (history.source !== 'local' || official.source !== 'apple-music' || history.year !== official.year) return;
  const matches = new Map<string, RankedSong>();
  for (const song of history.songs) {
    const match = matchSong(song, official.songs);
    if (match && (!matches.has(match.id) || song.id === match.id)) matches.set(match.id, song);
  }
  const local = enrichHistory(history, official, true);
  const songs = official.songs.map(song => {
    const match = matches.get(song.id);
    return match ? withDetails(song, match) : song;
  });
  const monthly = enrichMonths(official.extended?.monthly ?? [], songs, false);
  const missing = local.extended?.monthly.filter(entry => !monthly.some(month => month.month === entry.month)) ?? [];
  const extra = official.extended ?? local.extended;
  const extended = extra && {
    ...extra,
    monthly: [...monthly, ...missing.map(entry => ({ ...entry, fromHistory: true }))].sort((a, b) => a.month - b.month),
  };
  const apple = { ...official, songs, extended };
  return { local, apple, shared: matches.size };
}

export function historySources(imported: PlayHistoryImportResult, official?: ReplayDataset) {
  const combined = official && mergeHistory(imported.dataset, official);
  const local = combined?.local ?? imported.dataset;
  const chart = {
    ...historyCoverage(local),
    shared: combined?.shared,
    officialTotal: combined?.apple.songs.length,
    searched: local.songs.filter(song => song.history?.matchedByName).length,
    canSearch: local.songs.some(searchTerm),
    canRetry: local.songs.some(song => isCatalogId(song.id) && !originalCover(song)),
  };
  return {
    imported, local, official: combined && official, apple: combined?.apple,
    tierB: { ...imported.tierB, chart },
  };
}

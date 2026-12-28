import { catalogImage } from './api/apple-artwork';
import { canonical, creditAliases, hasSongTitle, isCatalogId, nameKey, validDuration } from './catalog-name';
import { historyCollections } from './history-collections';
import type { PlayHistoryImportResult } from './tier-b-csv';
import type { MonthlyHighlight, RankedArtist, RankedSong, ReplayDataset } from './types';

type Chart = Pick<ReplayDataset, 'songs' | 'albums' | 'artists'>;
type Highlight = NonNullable<MonthlyHighlight['topSong']>;
type Credits = Pick<RankedSong, 'composerName' | 'genreNames'>;

export function originalCover(song: Pick<RankedSong, 'artwork'>) {
  return !song.artwork.isPlaceholder && catalogImage(song.artwork.url);
}

function historyCoverage({ songs }: ReplayDataset, rankOf = (song: RankedSong) => song.rank) {
  const missingArtwork = new Set<string>();
  let details = 0;
  let searched = 0;
  let equivalents = 0;
  let canSearch = false;
  let canRetry = false;
  let shortest: RankedSong | undefined;
  let longest: RankedSong | undefined;
  for (const song of songs) {
    if (hasSongTitle(song) && validDuration(song)) {
      if (!shortest || song.durationInMillis < shortest.durationInMillis) shortest = song;
      if (!longest || song.durationInMillis > longest.durationInMillis
        || (song.durationInMillis === longest.durationInMillis && rankOf(song) < rankOf(longest))) longest = song;
    }
    if (hasSongTitle(song) && song.name !== '未命名曲目' && nameKey(song.artistName) && nameKey(song.albumName)
      && song.genreNames.some(nameKey) && song.releaseYear && song.durationInMillis > 0 && !song.estimatedDuration) details++;
    if (!originalCover(song)) {
      missingArtwork.add(song.id);
      canRetry ||= isCatalogId(song.id);
      canSearch ||= !!searchTerm(song);
    } else if (song.catalogMatch?.by === 'equivalent') equivalents++;
    else if (song.catalogMatch?.by === 'title') searched++;
  }
  const total = songs.length;
  const durationComparison = shortest && longest && longest.durationInMillis > shortest.durationInMillis ? {
    longestRank: rankOf(longest),
    shortestRank: rankOf(shortest),
  } : undefined;
  const coverage = { total, covers: total - missingArtwork.size, details, searched, equivalents, canSearch, canRetry, durationComparison };
  return { coverage, missingArtwork };
}

export function searchTerm(song: Highlight) {
  if (originalCover(song) || !nameKey(song.name) || song.name === '未命名曲目') return;
  const context = nameKey(song.artistName) ? song.artistName
    : nameKey(song.albumName) && song.durationInMillis && !song.estimatedDuration ? song.albumName : '';
  if (!context) return;
  return `${song.name} ${context}`.replace(/\s+/g, ' ').trim().slice(0, 250);
}

export function matchSong(
  song: Highlight, candidates: RankedSong[], allowSameRecording = false, translate?: (artist: string) => string,
) {
  if (isCatalogId(song.id)) {
    const exact = candidates.find(candidate => candidate.id === song.id);
    if (exact || !allowSameRecording) return exact;
  }
  const artist = nameKey(song.artistName);
  const album = nameKey(song.albumName);
  const title = nameKey(song.name);
  const duration = song.estimatedDuration ? 0 : song.durationInMillis ?? 0;
  if (!title) return;
  if (!artist && !(album && duration)) return;
  const alias = artist && album && duration ? translate?.(artist) : undefined;
  const matches = candidates.filter(other => canonical(other.name) === title
    && (!artist || canonical(other.artistName) === artist || canonical(other.artistName) === alias)
    && (!album || canonical(other.albumName) === album)
    && (!duration || (other.durationInMillis > 0 && Math.abs(duration - other.durationInMillis) <= 2000)));
  const first = matches[0];
  if (matches.length === 1) return first;
  if (allowSameRecording && album && artist && duration) {
    const precise = matches.filter(other => Math.abs(duration - other.durationInMillis) <= 1);
    if (precise.length === 1 && matches.every(other =>
      other === precise[0] || Math.abs(duration - other.durationInMillis) > 250)) return precise[0];
  }
  if (!allowSameRecording || !first?.isrc || !nameKey(first.albumName) || !first.durationInMillis) return;
  if (matches.every(other => other.isrc === first.isrc && other.durationInMillis === first.durationInMillis
    && canonical(other.albumName) === canonical(first.albumName) && canonical(other.artistName) === canonical(first.artistName)
    && other.releaseDate === first.releaseDate && other.contentRating === first.contentRating)) return first;
}

function preferredArtwork(first: Pick<RankedSong, 'artwork'>, other: Pick<RankedSong, 'artwork'>) {
  return originalCover(first) || !originalCover(other) ? first.artwork : other.artwork;
}

function withDetails(song: RankedSong, other: RankedSong): RankedSong {
  const duration = song.durationInMillis > 0 && (!song.estimatedDuration || !other.durationInMillis) ? song : other;
  return {
    ...song,
    history: song.history ?? other.history,
    earlierCredits: song.earlierCredits ?? other.earlierCredits,
    name: song.name && song.name !== '未命名曲目' ? song.name : other.name,
    artistName: nameKey(song.artistName) || !nameKey(other.artistName) ? song.artistName : other.artistName,
    albumName: nameKey(song.albumName) ? song.albumName : other.albumName,
    albumId: song.albumId ?? other.albumId,
    composerName: song.composerName || other.composerName,
    releaseDate: song.releaseDate || other.releaseDate,
    releaseYear: song.releaseYear || other.releaseYear,
    genreNames: song.genreNames.some(nameKey) ? song.genreNames : other.genreNames,
    artwork: preferredArtwork(song, other),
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

export function withEarlierCredits(song: RankedSong, ...sources: Array<Credits | undefined>): RankedSong {
  const known = [song.earlierCredits, ...sources].filter(source => source !== undefined);
  const composerName = nameKey(song.composerName) ? undefined
    : known.find(source => nameKey(source.composerName))?.composerName;
  const genreNames = song.genreNames.some(nameKey) ? []
    : known.find(source => source.genreNames.some(nameKey))?.genreNames ?? [];
  return composerName || genreNames.length ? { ...song, earlierCredits: { composerName, genreNames } } : song;
}

function titleIndex(songs: RankedSong[]) {
  const index = new Map<string, RankedSong[]>();
  for (const song of songs) {
    const title = canonical(song.name);
    const group = index.get(title);
    if (group) group.push(song);
    else index.set(title, [song]);
  }
  return index;
}

export function foldEarlierSongs(
  songs: RankedSong[], earlier?: RankedSong[], translate?: (artist: string) => string,
): Pick<ReplayDataset, 'songs' | 'earlierSongs'> {
  if (!earlier?.length) return { songs };
  const titled = songs.filter(hasSongTitle);
  const byId = new Map(titled.flatMap(song => song.catalogMatch ? [[song.catalogMatch.id, song] as const] : []));
  for (const song of titled) byId.set(song.id, song);
  const byTitle = titleIndex(titled);
  const earlierByTitle = titleIndex(earlier);
  const credited = new Map<RankedSong, RankedSong>();
  const earlierSongs = earlier.filter(song => {
    const title = canonical(song.name);
    const candidates = byTitle.get(title) ?? [];
    const match = byId.get(song.id) ?? (isCatalogId(song.id)
      ? candidates.find(other => !isCatalogId(other.id)
        && matchSong(other, earlierByTitle.get(title) ?? [], false, translate) === song)
      : matchSong(song, candidates, false, translate));
    if (!match) return true;
    credited.set(match, withEarlierCredits(credited.get(match) ?? match, song, song.earlierCredits));
    return false;
  });
  return { songs: songs.map(song => credited.get(song) ?? song), earlierSongs };
}

function enrichMonths(months: MonthlyHighlight[], songs: Map<string, RankedSong>) {
  return months.map(entry => {
    const track = entry.topSong && songs.get(entry.topSong.id);
    if (!track || !entry.topSong) return entry;
    const { id, name, artistName, albumName, appleMusicUrl } = track;
    const artwork = preferredArtwork(entry.topSong, track);
    return { ...entry, topSong: { ...entry.topSong, id, name, artistName, albumName, artwork, appleMusicUrl } };
  });
}

function matchedHistory(local: ReplayDataset, catalog: Chart, matches: Map<string, RankedSong>) {
  const songs = local.songs.map(song => {
    const match = matches.get(song.id);
    if (!match) return song;
    const enriched = withDetails(match, song);
    const sameTrack = isCatalogId(song.id) && match.id === song.id && !match.catalogMatch && !song.catalogMatch
      && canonical(song.name) === canonical(match.name);
    return {
      ...enriched, id: song.id, rank: song.rank, history: song.history,
      importedArtistName: song.importedArtistName ?? (sameTrack && song.artistName !== enriched.artistName ? song.artistName : undefined),
      catalogMatch: match.catalogMatch ?? song.catalogMatch,
      releaseYear: match.catalogMatch && song.releaseYear ? song.releaseYear : enriched.releaseYear,
      releaseDate: match.catalogMatch && song.releaseDate ? song.releaseDate : enriched.releaseDate,
      artwork: originalCover(enriched) ? enriched.artwork : song.artwork,
    };
  });
  const extended = local.extended && {
    ...local.extended,
    monthly: enrichMonths(local.extended.monthly, new Map(songs.map(song => [song.id, song]))),
  };
  return {
    ...local, songs, extended,
    ...historyCollections(songs, { albums: [...local.albums, ...catalog.albums], artists: [...local.artists, ...catalog.artists] }),
  };
}

export function enrichHistory(local: ReplayDataset, catalog: Chart) {
  const enriched = matchedHistory(local, catalog, new Map(catalog.songs.map(song => [song.id, song])));
  return { ...enriched, ...foldEarlierSongs(enriched.songs, enriched.earlierSongs) };
}

function combineRankings<T extends RankedArtist>(
  official: T[], local: T[], key: (item: T) => string, supplement?: (first: T, other: T) => Partial<T>,
) {
  const items = [...official];
  const byName = new Map(official.map((item, index) => [key(item), index]));
  const byId = new Map(official.map((item, index) => [item.id, index]));
  let rank = Math.max(0, ...official.map(item => item.rank));
  for (const item of local) {
    const label = key(item);
    const index = byId.get(item.id) ?? byName.get(label);
    if (index !== undefined) {
      const first = items[index];
      items[index] = {
        ...first, ...supplement?.(first, item),
        genreNames: first.genreNames.some(nameKey) ? first.genreNames : item.genreNames,
        artwork: preferredArtwork(first, item),
        appleMusicUrl: first.appleMusicUrl || item.appleMusicUrl,
      };
      continue;
    }
    byName.set(label, items.length);
    byId.set(item.id, items.length);
    items.push({ ...item, rank: ++rank });
  }
  return items;
}

function supplementFromHighlights(history: ReplayDataset, official: ReplayDataset) {
  if (!official.extended) return history;
  const { monthly, recentRotation } = official.extended;
  const tracks = new Map<string, Highlight>();
  for (const song of [...recentRotation, ...monthly.flatMap(entry => entry.topSong ?? [])]) {
    if (isCatalogId(song.id) && originalCover(song)) tracks.set(song.id, song);
  }
  if (!tracks.size) return history;
  const songs = history.songs.map(song => {
    const detail = tracks.get(song.id);
    if (!detail || originalCover(song)) return song;
    return {
      ...song, artwork: detail.artwork, appleMusicUrl: detail.appleMusicUrl || song.appleMusicUrl,
      albumName: song.albumName || detail.albumName,
      artistName: nameKey(song.artistName) ? song.artistName : detail.artistName,
    };
  });
  return { ...history, songs };
}

function restoreChartSongs(history: ReplayDataset, official: ReplayDataset) {
  if (!official.unavailableSongs?.length) return official;
  const byId = new Map(history.songs.filter(song => isCatalogId(song.id) && song.catalogMatch?.by !== 'title')
    .map(song => [song.id, song]));
  const songs = [...official.songs];
  const ranks = new Set(songs.map(song => song.rank));
  for (const song of songs) byId.delete(song.id);
  const unavailableSongs: typeof official.unavailableSongs = [];
  for (const entry of official.unavailableSongs) {
    const { id, rank } = entry;
    const song = id && byId.get(id);
    if (!song || !hasSongTitle(song) || ranks.has(rank)) {
      unavailableSongs.push(entry);
      continue;
    }
    songs.push({ ...song, rank });
    ranks.add(rank);
    byId.delete(song.id);
  }
  return { ...official, songs: songs.sort((a, b) => a.rank - b.rank), unavailableSongs };
}

function mergeHistory(history: ReplayDataset, replay: ReplayDataset) {
  const official = restoreChartSongs(history, replay);
  const translate = creditAliases(history.songs);
  const byId = new Map(official.songs.map(song => [song.id, song]));
  const matches = new Map<string, RankedSong>();
  const linked = new Map<string, RankedSong>();
  for (const song of history.songs) {
    const match = byId.get(song.id);
    if (match) {
      matches.set(song.id, match);
      linked.set(match.id, song);
    }
  }
  const equivalents = new Map<string, RankedSong | null>();
  for (const song of official.songs) {
    const alias = song.catalogMatch;
    if (alias?.by !== 'equivalent' || linked.has(song.id)) continue;
    equivalents.set(alias.id, equivalents.has(alias.id) ? null : song);
  }
  for (const song of history.songs) {
    const match = equivalents.get(song.id);
    if (!match || matches.has(song.id)) continue;
    matches.set(song.id, match);
    linked.set(match.id, song);
  }
  for (const song of history.songs) {
    if (matches.has(song.id) || (isCatalogId(song.id) && !song.catalogMatch)) continue;
    const match = song.catalogMatch ? byId.get(song.catalogMatch.id) : matchSong(song, official.songs, false, translate);
    if (!match || linked.has(match.id)) continue;
    matches.set(song.id, match);
    linked.set(match.id, song);
  }
  const local = matchedHistory(supplementFromHighlights(history, official), official, matches);
  const combined = official.songs.map((song): RankedSong => {
    const match = linked.get(song.id);
    return { ...(match ? withDetails(song, match) : song), appleRank: song.rank };
  });
  let rank = combined.reduce((max, song) => Math.max(max, song.rank), official.unavailableSongs?.at(-1)?.rank ?? 0);
  for (const song of local.songs) {
    if (!matches.has(song.id)) combined.push({ ...song, rank: ++rank });
  }
  const { songs, earlierSongs } = foldEarlierSongs(combined, history.earlierSongs, translate);
  const allSongs = new Map(songs.map(song => [song.id, song]));
  const months = new Map(local.extended?.monthly.map(entry => [entry.month, entry]));
  for (const entry of official.extended?.monthly ?? []) {
    const fallback = months.get(entry.month);
    months.set(entry.month, {
      ...entry, topSong: entry.topSong ?? fallback?.topSong, topArtist: entry.topArtist ?? fallback?.topArtist,
      topAlbum: entry.topAlbum ?? fallback?.topAlbum,
    });
  }
  const extra = official.extended ?? local.extended;
  const extended = extra && {
    ...extra,
    monthly: enrichMonths([...months.values()].sort((a, b) => a.month - b.month), allSongs),
  };
  const dataset = {
    ...official, songs, extended,
    ...(earlierSongs && { earlierSongs }),
    ...(history.insights && { insights: history.insights }),
    artists: combineRankings(official.artists, local.artists, artist => canonical(artist.name)),
    albums: combineRankings(official.albums, local.albums,
      album => `${canonical(album.artistName)}\0${canonical(album.name)}`,
      (first, other) => ({
        releaseDate: first.releaseDate || other.releaseDate,
        releaseYear: first.releaseYear || other.releaseYear,
        trackCount: first.trackCount ?? other.trackCount,
        recordLabel: first.recordLabel || other.recordLabel,
        editorialNotes: first.editorialNotes || other.editorialNotes,
      })),
  };
  const coverage = historyCoverage(local, song => matches.get(song.id)?.rank ?? allSongs.get(song.id)!.rank);
  return { ...coverage, dataset, shared: linked.size };
}

export function historySources(imported: PlayHistoryImportResult, live?: ReplayDataset) {
  const official = live?.source === 'apple-music' && live.year === imported.dataset.year
    && imported.dataset.source === 'local' && live.songs.length ? live : undefined;
  const combined = official && mergeHistory(imported.dataset, official);
  const { coverage, missingArtwork } = combined ?? historyCoverage(imported.dataset);
  const officialTotal = official && official.songs.length + (official.unavailableSongs?.length ?? 0);
  const chart = { ...coverage, shared: combined?.shared, officialTotal };
  return {
    imported, official, dataset: combined?.dataset ?? imported.dataset, missingArtwork,
    tierB: { ...imported.tierB, chart },
  };
}

import { canonical, creditAliases, isCatalogId } from '../catalog-name';
import { count } from '../count';
import { ribbonArtwork } from '../landing/ribbon-artwork';
import { enrichHistory, matchSong, originalCover, searchTerm } from '../history-merge';
import type { AppleMusicAlbumResource, RankedAlbum, RankedArtist, RankedSong, ReplayDataset } from '../types';
import { catalogAlbum, catalogBase, catalogSong, fetchMusicSummaries, isAppleMusicAuthError } from './apple-music';
import { fetchDeveloperToken, hasSavedAppleSession, rejectAppleSession, tryRestoreAppleSession } from './musickit';
import { rememberCovers } from './saved-apple-session';
import {
  catalogLimits, fetchCatalogBatch, optionalLookup, parallelRequests, requestOptions, type CatalogSong, type Lookup,
} from './song-catalog';

type Progress = (done: number, total: number) => void;

const extraFields = '&extend=audioVariants&include=artists,albums'
  + '&omit%5Bresource%3Aartists%5D=relationships&omit%5Bresource%3Aalbums%5D=relationships'
  + '&fields%5Bartists%5D=name,url,artwork,genreNames'
  + '&fields%5Balbums%5D=name,artistName,url,artwork,genreNames,trackCount,recordLabel,releaseDate';

function chartIds(dataset: ReplayDataset, missingOnly = false) {
  const items = [...dataset.songs, ...(dataset.extended?.monthly ?? []).flatMap(entry => entry.topSong ?? [])];
  const ids = items.filter(song => !missingOnly || !originalCover(song)).map(song => song.id);
  return [...new Set(ids.filter(isCatalogId))].sort();
}

function regionOf(dataset: ReplayDataset) {
  return /^[a-z]{2}$/.test(dataset.storefront) ? dataset.storefront : 'us';
}

function catalogResults() {
  const songs = new Map<string, RankedSong>();
  const albums = new Map<string, RankedAlbum>();
  const artists = new Map<string, RankedArtist>();

  function add(id: string, track: CatalogSong, storefront: string) {
    const attrs = track.attributes!;
    const album = track.relationships?.albums?.data?.[0];
    const ref = track.type === 'songs' ? { type: track.type, id: track.id, storefront } : undefined;
    const base = catalogBase(track.id, 0, attrs, ref);
    if (album?.type === 'albums' && album.attributes) {
      let details = albums.get(album.id);
      if (!details) {
        const record = catalogBase(album.id, 0, album.attributes, { type: 'albums', id: album.id, storefront });
        details = catalogAlbum(record, album.attributes);
        albums.set(album.id, details);
      }
      if (base.artwork.isPlaceholder) base.artwork = details.artwork;
    }
    for (const artist of track.relationships?.artists?.data ?? []) {
      if (artist.type !== 'artists' || !artist.attributes || artists.has(artist.id)) continue;
      artists.set(artist.id, catalogBase(artist.id, 0, artist.attributes, { type: 'artists', id: artist.id, storefront }));
    }
    const song: RankedSong = catalogSong(base, attrs, album?.id);
    if (track.type === 'music-videos') song.previewUrl = undefined;
    songs.set(id, id === track.id ? song : { ...song, id, catalogMatch: { id: track.id, by: 'equivalent' } });
  }

  function apply(dataset: ReplayDataset) {
    if (!songs.size) return dataset;
    return enrichHistory(dataset, { songs: [...songs.values()], albums: [...albums.values()], artists: [...artists.values()] });
  }
  return { add, apply };
}

async function lookup(
  region: string, ids: string[], token: string, signal: AbortSignal,
  add: (id: string, song: CatalogSong, storefront: string) => void, onProgress?: Progress,
) {
  let stopped = false;
  async function collect(storefront: string, pending: string[], mode: Lookup) {
    const limit = catalogLimits[mode === 'equivalents' ? 'songs' : mode];
    const missing: string[] = [];
    let offset = 0;
    let done = 0;
    async function run() {
      while (!signal.aborted && !stopped && offset < pending.length) {
        const batch = pending.slice(offset, offset + limit);
        offset += batch.length;
        const results = await fetchCatalogBatch(storefront, batch, token, signal, mode, extraFields).catch(() => undefined);
        if (signal.aborted) return;
        if (results === null) {
          stopped = true;
          return;
        }
        if (results) {
          results.forEach((song, id) => add(id, song, storefront));
          for (const id of batch) if (!results.has(id)) missing.push(id);
        }
        done += batch.length;
        if (pending === ids) onProgress?.(done, ids.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(parallelRequests, Math.ceil(pending.length / limit)) }, run));
    return missing.sort();
  }
  onProgress?.(0, ids.length);
  let missing = await collect(region, ids, 'songs');
  if (region !== 'us' && missing.length) missing = await collect('us', missing, 'songs');
  if (missing.length) missing = await collect(region, missing, 'equivalents');
  if (missing.length) missing = await collect(region, missing, 'music-videos');
  for (const fallback of ['us', 'jp']) {
    if (!missing.length || stopped || signal.aborted) break;
    if (fallback !== region) missing = await collect(fallback, missing, 'equivalents');
  }
}

async function withCatalog(
  dataset: ReplayDataset, endpoint: string, cancel: AbortSignal, timeout: number,
  action: (token: string, signal: AbortSignal) => Promise<void>,
) {
  if (dataset.source !== 'local') return;
  return optionalLookup(cancel, timeout, async signal => {
    const { developerToken } = await fetchDeveloperToken(endpoint);
    if (!signal.aborted) await action(developerToken, signal);
  });
}

export async function savedReplayForImport(year: number, endpoint: string, cancel: AbortSignal) {
  if (!hasSavedAppleSession()) return;
  return optionalLookup(cancel, 12000, async signal => {
    const session = await tryRestoreAppleSession(endpoint);
    if (!session || signal.aborted) return;
    const replay = await fetchMusicSummaries(session, year, (status, api_group) =>
      count({ event: 'api_error', status, api_group, impact: 'degraded' }), undefined, signal).catch(error => {
      if (isAppleMusicAuthError(error)) rejectAppleSession(session);
      throw error;
    });
    if (replay.year === year && replay.songs.length && !signal.aborted) {
      rememberCovers(session, ribbonArtwork(replay));
      return replay;
    }
  });
}

export async function hydrateHistory(dataset: ReplayDataset, endpoint: string, cancel: AbortSignal, onProgress?: Progress) {
  const ids = chartIds(dataset, true);
  if (!ids.length) return dataset;
  const results = catalogResults();
  const timeout = Math.min(120000, 12000 * Math.ceil(ids.length / (parallelRequests * catalogLimits.songs)));
  await withCatalog(dataset, endpoint, cancel, timeout, (token, signal) =>
    lookup(regionOf(dataset), ids, token, signal, results.add, onProgress));
  return cancel.aborted ? dataset : results.apply(dataset);
}

function searchAlbumId(track: CatalogSong) {
  const related = track.relationships?.albums?.data?.[0]?.id;
  if (isCatalogId(related)) return related;
  const url = track.attributes?.url ?? '';
  const id = /^https:\/\/music\.apple\.com\/[a-z]{2}\/album\/[^/?#]+\/(\d+)(?:[/?#]|$)/i.exec(url)?.[1];
  return isCatalogId(id) ? id : undefined;
}

function candidatesFrom(items: CatalogSong[], storefront: string, albumId?: string) {
  const tracks = new Map<string, RankedSong>();
  for (const track of items) {
    const attrs = track.attributes;
    if (track.type !== 'songs' || !isCatalogId(track.id) || !attrs?.name) continue;
    const base = catalogBase(track.id, 0, attrs, { type: 'songs', id: track.id, storefront });
    tracks.set(track.id, catalogSong(base, attrs, albumId ?? searchAlbumId(track)));
  }
  return [...tracks.values()];
}

async function search(term: string, region: string, options: RequestInit) {
  const params = new URLSearchParams({ term, types: 'songs', limit: '25' });
  const response = await fetch(`https://api.music.apple.com/v1/catalog/${region}/search?${params}`, options);
  if (!response.ok) throw new Error('search-unavailable');
  const body = await response.json() as { results?: { songs?: { data?: CatalogSong[] } } };
  return candidatesFrom(body.results?.songs?.data ?? [], region);
}

type AlbumTracks = Omit<AppleMusicAlbumResource, 'relationships'> & {
  relationships?: { tracks?: { data?: CatalogSong[]; next?: string } };
};

async function checkAlbumTracks(
  pending: Map<string, RankedSong[]>, region: string, options: RequestInit,
  match: (songs: RankedSong[], candidates: RankedSong[]) => void,
) {
  const ids = [...pending.keys()].sort();
  for (let i = 0; i < ids.length && !options.signal?.aborted; i += 20) {
    const batch = ids.slice(i, i + 20);
    const url = `https://api.music.apple.com/v1/catalog/${region}/albums?ids=${batch.join(',')}&include=tracks`;
    const response = await fetch(url, options);
    if (!response.ok) return;
    const body = await response.json() as { data?: AlbumTracks[] };
    for (const album of body.data ?? []) {
      const tracks = album.relationships?.tracks;
      if (album.type !== 'albums' || !batch.includes(album.id) || !tracks?.data || tracks.next) continue;
      const songs = pending.get(album.id)!.filter(song => canonical(song.albumName) === canonical(album.attributes?.name));
      match(songs, candidatesFrom(tracks.data, region, album.id));
    }
  }
}

export async function searchHistory(
  dataset: ReplayDataset, endpoint: string, cancel: AbortSignal,
  onProgress: Progress, missingArtwork?: ReadonlySet<string>,
) {
  const grouped = new Map<string, RankedSong[]>();
  const albumIds = new Set<string>();
  for (const song of dataset.songs) {
    if (missingArtwork && !missingArtwork.has(song.id)) continue;
    const term = searchTerm(song);
    if (!term) continue;
    if (isCatalogId(song.albumId)) albumIds.add(song.albumId);
    const group = grouped.get(term) ?? [];
    group.push(song);
    grouped.set(term, group);
  }
  const terms = [...grouped.keys()].sort();
  if (!terms.length) return dataset;
  const translate = creditAliases(dataset.songs);
  const matches = new Map<string, RankedSong>();
  const albums = new Map<string, { cover: RankedSong; titles: Set<string> } | null>();
  const region = regionOf(dataset);
  function match(songs: RankedSong[], candidates: RankedSong[]) {
    for (const song of songs) {
      if (matches.has(song.id)) continue;
      const found = matchSong(song, candidates, true, translate);
      if (found && originalCover(found)) matches.set(song.id, found);
    }
  }
  function albumFor(song: RankedSong) {
    const album = song.albumId && albums.get(song.albumId);
    if (album && canonical(song.albumName) === canonical(album.cover.albumName)) return album;
  }
  async function findMatches(term: string, options: RequestInit) {
    const songs = grouped.get(term)!;
    const stores = [region];
    const alternate = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term) ? 'jp' : 'tw';
    if (region !== alternate && songs.some(song =>
      /\p{Script=Han}/u.test(song.name) && /\p{Script=Han}/u.test(song.artistName))) stores.push(alternate);
    for (const store of stores) {
      if (options.signal?.aborted || songs.every(song => matches.has(song.id))) break;
      const candidates = await search(term, store, options);
      for (const candidate of candidates) {
        const { albumId, albumName, artwork } = candidate;
        if (!albumId || !albumIds.has(albumId) || !albumName || !originalCover(candidate)) continue;
        const previous = albums.get(albumId);
        if (previous === null) continue;
        if (previous === undefined) albums.set(albumId, { cover: candidate, titles: new Set([canonical(candidate.name)]) });
        else if (previous.cover.artwork.url !== artwork.url || canonical(previous.cover.albumName) !== canonical(albumName)) {
          albums.set(albumId, null);
        } else previous.titles.add(canonical(candidate.name));
      }
      match(songs, candidates);
    }
  }
  await withCatalog(dataset, endpoint, cancel, 45000, async (token, signal) => {
    const options = requestOptions(token, signal);
    onProgress(0, terms.length);
    for (let offset = 0; offset < terms.length && !signal.aborted; offset += parallelRequests) {
      const batch = terms.slice(offset, offset + parallelRequests);
      const pages = await Promise.allSettled(batch.map(term => findMatches(term, options)));
      if (signal.aborted) return;
      onProgress(offset + batch.length, terms.length);
      if (pages.some(page => page.status === 'rejected')) return;
    }
    const pending = new Map<string, RankedSong[]>();
    for (const group of grouped.values()) {
      for (const song of group) {
        if (matches.has(song.id) || !song.durationInMillis || song.estimatedDuration) continue;
        const album = albumFor(song);
        if (!album || album.titles.has(canonical(song.name))) continue;
        const id = album.cover.albumId!;
        const tracks = pending.get(id) ?? [];
        tracks.push(song);
        pending.set(id, tracks);
      }
    }
    await checkAlbumTracks(pending, region, options, match);
  });
  if (cancel.aborted) return dataset;
  const used = new Set(chartIds(dataset));
  const accepted = new Map<string, RankedSong>();
  const songs = dataset.songs.map(song => {
    if (missingArtwork && !missingArtwork.has(song.id)) return song;
    const match = matches.get(song.id);
    if (!match) {
      const album = albumFor(song);
      if (!album || originalCover(song)) return song;
      accepted.set(song.id, { ...song, artwork: album.cover.artwork });
      return song;
    }
    if (used.has(match.id) && match.id !== song.id) return song;
    used.add(match.id);
    const id = isCatalogId(song.id) ? song.id : match.id;
    accepted.set(song.id, { ...match, id, catalogMatch: { id: match.id, by: 'title' } });
    return id === song.id ? song : { ...song, id };
  });
  if (!accepted.size) return dataset;
  const extended = dataset.extended && {
    ...dataset.extended,
    monthly: dataset.extended.monthly.map(entry => {
      const track = entry.topSong && accepted.get(entry.topSong.id);
      return track && entry.topSong ? { ...entry, topSong: { ...entry.topSong, id: track.id } } : entry;
    }),
  };
  return enrichHistory({ ...dataset, songs, extended }, { songs: [...accepted.values()], albums: [], artists: [] });
}

import { isCatalogId } from '../history-collections';
import { enrichHistory, matchSong, searchTerm } from '../history-merge';
import type {
  AppleMusicAlbumResource, AppleMusicArtistResource, AppleMusicSongResource,
  RankedAlbum, RankedArtist, RankedSong, ReplayDataset,
} from '../types';
import { catalogAlbum, catalogBase, catalogSong } from './apple-music';
import { fetchDeveloperToken } from './musickit';

type CatalogSong = Omit<AppleMusicSongResource, 'relationships'> & {
  relationships?: {
    albums?: { data?: AppleMusicAlbumResource[] };
    artists?: { data?: AppleMusicArtistResource[] };
  };
};

const extraFields = '&extend=audioVariants&include=artists,albums'
  + '&fields%5Bartists%5D=name,url,artwork,genreNames'
  + '&fields%5Balbums%5D=name,artistName,url,artwork,genreNames,trackCount,recordLabel,releaseDate';

function chartIds(dataset: ReplayDataset) {
  const ids = [
    ...dataset.songs.map(song => song.id),
    ...(dataset.extended?.monthly ?? []).map(entry => entry.topSong?.id),
  ];
  return [...new Set(ids.filter(isCatalogId))].sort();
}

function requestOptions(token: string, signal: AbortSignal): RequestInit {
  return {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal,
  };
}

function regionOf(dataset: ReplayDataset) {
  return /^[a-z]{2}$/.test(dataset.storefront) ? dataset.storefront : 'us';
}

async function fetchBatch(storefront: string, ids: string[], token: string, signal: AbortSignal) {
  const url = `https://api.music.apple.com/v1/catalog/${storefront}/songs?ids=${ids.join(',')}`;
  const options = requestOptions(token, signal);
  let response = await fetch(url + extraFields, options);
  if (response.status === 400) response = await fetch(url, options);
  if (!response.ok) return [];
  const { data } = await response.json() as { data: CatalogSong[] };
  return data.filter(item => item.type === 'songs' && ids.includes(item.id) && item.attributes?.name);
}

async function lookup(dataset: ReplayDataset, ids: string[], developerToken: string, signal: AbortSignal) {
  const songs = new Map<string, RankedSong>();
  const albums = new Map<string, RankedAlbum>();
  const artists = new Map<string, RankedArtist>();
  for (const region of new Set([regionOf(dataset), 'us'])) {
    if (signal.aborted) break;
    const missing = ids.filter(id => !songs.has(id));
    if (!missing.length) break;
    const results = await fetchBatch(region, missing, developerToken, signal).catch(() => []);
    for (const track of results) {
      const attrs = track.attributes!;
      const album = track.relationships?.albums?.data?.[0];
      const base = catalogBase(track.id, 0, attrs);
      if (album?.attributes) {
        const details = catalogAlbum(catalogBase(album.id, 0, album.attributes), album.attributes);
        albums.set(album.id, details);
        if (base.artwork.isPlaceholder) base.artwork = details.artwork;
      }
      for (const artist of track.relationships?.artists?.data ?? []) {
        if (artist.attributes) artists.set(artist.id, catalogBase(artist.id, 0, artist.attributes));
      }
      songs.set(track.id, catalogSong(base, attrs, album?.id));
    }
  }
  if (!songs.size) return dataset;
  return enrichHistory(dataset, { songs: [...songs.values()], albums: [...albums.values()], artists: [...artists.values()] });
}

async function withCatalog(
  dataset: ReplayDataset, endpoint: string, cancel: AbortSignal, timeout: number,
  action: (token: string, signal: AbortSignal) => Promise<ReplayDataset>,
) {
  if (dataset.source !== 'local' || cancel.aborted) return dataset;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
  cancel.addEventListener('abort', abort, { once: true });
  try {
    return await Promise.race([
      fetchDeveloperToken(endpoint).then(({ developerToken }) =>
        controller.signal.aborted ? dataset : action(developerToken, controller.signal)),
      new Promise<ReplayDataset>(resolve => controller.signal.addEventListener('abort', () => resolve(dataset), { once: true })),
    ]);
  } catch {
    return dataset;
  } finally {
    clearTimeout(timer);
    cancel.removeEventListener('abort', abort);
  }
}

export async function hydrateHistory(dataset: ReplayDataset, endpoint: string, cancel: AbortSignal) {
  const ids = chartIds(dataset);
  if (!ids.length) return dataset;
  return withCatalog(dataset, endpoint, cancel, 12000, (token, signal) => lookup(dataset, ids, token, signal));
}

async function search(term: string, region: string, options: RequestInit) {
  const params = new URLSearchParams({ term, types: 'songs', limit: '25' });
  const response = await fetch(`https://api.music.apple.com/v1/catalog/${region}/search?${params}`, options);
  if (!response.ok) throw new Error('search-unavailable');
  const body = await response.json() as { results?: { songs?: { data?: CatalogSong[] } } };
  const tracks = new Map<string, RankedSong>();
  for (const track of body.results?.songs?.data ?? []) {
    const attrs = track.attributes;
    if (track.type !== 'songs' || !isCatalogId(track.id) || !attrs?.name) continue;
    tracks.set(track.id, catalogSong(catalogBase(track.id, 0, attrs), attrs, track.relationships?.albums?.data?.[0]?.id));
  }
  return [...tracks.values()];
}

export async function searchHistory(
  dataset: ReplayDataset, endpoint: string, cancel: AbortSignal,
  onProgress: (done: number, total: number) => void,
) {
  const charts = [...dataset.songs, ...(dataset.extended?.monthly ?? []).flatMap(month => month.topSong ?? [])];
  const terms = [...new Set(charts.map(searchTerm).filter((term): term is string => !!term))].sort();
  if (!terms.length) return dataset;
  const matches = new Map<string, RankedSong>();
  await withCatalog(dataset, endpoint, cancel, 45000, async (token, signal) => {
    const options = requestOptions(token, signal);
    onProgress(0, terms.length);
    for (let offset = 0; offset < terms.length && !signal.aborted; offset += 4) {
      const batch = terms.slice(offset, offset + 4);
      const pages = await Promise.allSettled(batch.map(term => search(term, regionOf(dataset), options)));
      if (signal.aborted) break;
      for (const [index, page] of pages.entries()) {
        if (page.status !== 'fulfilled') continue;
        for (const song of charts) {
          if (searchTerm(song) !== batch[index]) continue;
          const match = matchSong(song, page.value, true);
          if (match) matches.set(song.id, match);
        }
      }
      onProgress(offset + batch.length, terms.length);
      if (pages.some(page => page.status === 'rejected')) break;
    }
    return dataset;
  });
  if (cancel.aborted || !matches.size) return dataset;
  const used = new Set(chartIds(dataset));
  const songs = dataset.songs.map(song => {
    const match = matches.get(song.id);
    if (!match || used.has(match.id)) return song;
    used.add(match.id);
    return { ...song, id: match.id, history: song.history && { ...song.history, matchedByName: true } };
  });
  const extended = dataset.extended && {
    ...dataset.extended,
    monthly: dataset.extended.monthly.map(entry => {
      const track = entry.topSong && matches.get(entry.topSong.id);
      return track && entry.topSong ? { ...entry, topSong: { ...entry.topSong, id: track.id } } : entry;
    }),
  };
  const resolved = enrichHistory({ ...dataset, songs, extended }, { songs: [...matches.values()], albums: [], artists: [] });
  return hydrateHistory(resolved, endpoint, cancel);
}

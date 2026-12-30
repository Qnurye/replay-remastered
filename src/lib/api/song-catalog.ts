import { isCatalogId } from '../catalog-name';
import type { AppleMusicAlbumResource, AppleMusicArtistResource, AppleMusicSongResource } from '../types';

export type CatalogSong = Omit<AppleMusicSongResource, 'relationships' | 'type'> & {
  type: 'songs' | 'music-videos';
  relationships?: {
    albums?: { data?: AppleMusicAlbumResource[] };
    artists?: { data?: AppleMusicArtistResource[] };
  };
};

export function requestOptions(token: string, signal: AbortSignal): RequestInit {
  return {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store', signal,
  };
}

export type Lookup = 'songs' | 'equivalents' | 'music-videos';
export const batchSize = 300;
export const parallelRequests = 4;

interface CatalogResponse {
  data: CatalogSong[];
  meta?: { filters?: { equivalents?: Record<string, { type: string; id: string }[]> } };
}

export async function fetchCatalogBatch(
  storefront: string, ids: string[], token: string, signal: AbortSignal, mode: Lookup | { titleLanguage: string }, extraFields = '',
) {
  const key = mode === 'equivalents' ? 'filter%5Bequivalents%5D' : 'ids';
  const type = mode === 'music-videos' ? mode : 'songs';
  const titleFields = typeof mode === 'object' ? `&l=${encodeURIComponent(mode.titleLanguage)}&fields%5Bsongs%5D=name` : '';
  const url = `https://api.music.apple.com/v1/catalog/${storefront}/${type}?${key}=${ids.join(',')}${titleFields}`;
  const options = requestOptions(token, signal);
  let response = await fetch(type === 'songs' ? url + extraFields : url, options);
  if (response.status === 400 && type === 'songs' && extraFields) response = await fetch(url, options);
  if (response.status === 429 || response.status === 401 || response.status === 403) return null;
  if (!response.ok) return;
  const { data, meta } = await response.json() as CatalogResponse;
  const songs = new Map(data.filter(item => item?.type === type && isCatalogId(item.id)
    && typeof item.attributes?.name === 'string' && item.attributes.name.trim())
    .map(item => [item.id, item]));
  const result = new Map<string, CatalogSong>();
  for (const id of ids) {
    let target = id;
    if (mode === 'equivalents') {
      const candidates = meta?.filters?.equivalents?.[id];
      if (candidates?.length !== 1 || candidates[0].type !== 'songs') continue;
      target = candidates[0].id;
    }
    const song = songs.get(target);
    if (song) result.set(id, song);
  }
  return result;
}

export async function optionalLookup<T>(cancel: AbortSignal | undefined, timeout: number, run: (signal: AbortSignal) => Promise<T>) {
  if (cancel?.aborted) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeout);
  cancel?.addEventListener('abort', abort, { once: true });
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<undefined>(resolve => controller.signal.addEventListener('abort', () => resolve(undefined), { once: true })),
    ]);
  } catch {
    return;
  } finally {
    clearTimeout(timer);
    cancel?.removeEventListener('abort', abort);
  }
}

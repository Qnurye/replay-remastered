import { isCatalogId, rememberNames } from '../catalog-name';
import { DEFAULT_ARTWORK_ACCENT, normalizeHex, plainSleeve } from '../color';
import { count } from '../count';
import { getLocale } from '../i18n';
import { apiFailure, type ApiFailure, type ApiGroup } from '../metrics';
import { OVERVIEW_TRACKS, REPORT_YEAR } from '../season';
import type {
  AppleMusicAlbumAttributes,
  AppleMusicArtistAttributes,
  AppleMusicArtwork,
  AppleMusicResource,
  AppleMusicSongAttributes,
  AppleMusicSongResource,
  CatalogRef,
  ExtendedAppleData,
  MonthlyHighlight,
  MultiYearSnapshot,
  MusicSummaryPeriodItem,
  MusicSummaryResponse,
  MusicSummaryView,
  PreviousYearSummary,
  RecentlyAddedItem,
  RecentRotationItem,
  ReplayDataset,
  ResolvedArtwork,
} from '../types';
import type { MusicKitSession } from './musickit';
import { AppleAuthError, httpReason } from './auth-failure';
import { catalogLimits, fetchCatalogBatch, optionalLookup } from './song-catalog';
import { localizedCatalog } from './catalog-names';

type Resource = NonNullable<MusicSummaryResponse['included']>[number];
type ResourceType = Resource['type'];
type RecoveredSong = AppleMusicSongResource & { storefront?: string };
type Options = Pick<ReplayDataset, 'storefront' | 'expectedYear' | 'source' | 'personaId' | 'personaLabel'>;
type ViewPage = MusicSummaryView & { included?: Resource[] };

type Summary = MusicSummaryResponse['data'][number];
type RequestApple = <T>(path: string, group: ApiGroup) => Promise<T>;
type Rating = { id: string; attributes?: { value?: number } };
type RotationTrack = AppleMusicResource<'songs' | 'library-songs', AppleMusicSongAttributes & {
  playParams?: { catalogId?: string };
}>;
type LibraryItem = AppleMusicResource<string, {
  name: string;
  artistName?: string;
  dateAdded?: string;
  artwork?: AppleMusicArtwork;
  playParams?: { catalogId?: string };
}>;

const appleOrigin = 'https://api.music.apple.com';
const catalogChunkSize = 50;
const annualLimits = { songs: Infinity, artists: OVERVIEW_TRACKS, albums: OVERVIEW_TRACKS };
const monthlyLimits = { songs: 1, artists: 1, albums: 1 };

export class AppleMusicHttpError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(`Apple Music HTTP ${status}${detail ? `: ${detail}` : ''}`);
    this.status = status;
  }
}

export function isAppleMusicAuthError(error: unknown): error is AppleMusicHttpError & { status: 401 | 403 } {
  return error instanceof AppleMusicHttpError && (error.status === 401 || error.status === 403);
}

export async function withSessionRecovery<T>(
  session: MusicKitSession,
  request: (session: MusicKitSession, signal: AbortSignal) => Promise<T>,
  rejectSession: (session: MusicKitSession) => MusicKitSession | null,
  onReplacement: () => void,
  signal?: AbortSignal,
): Promise<T> {
  let current = session;
  for (;;) {
    if (signal?.aborted) throw signal.reason;
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(() => controller.abort(), 45_000);
    try {
      const value = await request(current, controller.signal);
      if (signal?.aborted) throw signal.reason;
      return value;
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (controller.signal.aborted) throw new AppleAuthError('apple-api', 'timeout', error);
      if (error instanceof AppleAuthError) throw error;
      if (!isAppleMusicAuthError(error)) {
        const reason = error instanceof AppleMusicHttpError ? httpReason(error.status)
          : error instanceof SyntaxError ? 'invalid-response' : 'unknown';
        throw new AppleAuthError('apple-api', reason, error);
      }
      const replacement = rejectSession(current);
      if (current !== session || !replacement || replacement.musicUserToken === current.musicUserToken) {
        throw new AppleAuthError('apple-api', httpReason(error.status), error);
      }
      current = replacement;
      onReplacement();
    } finally {
      signal?.removeEventListener('abort', cancel);
      clearTimeout(timeout);
    }
  }
}

function annualSummary(response: MusicSummaryResponse) {
  return response.data?.find((summary) => summary.attributes?.period === 'year');
}

function validateSummaries(response: MusicSummaryResponse) {
  if (!Array.isArray(response?.data)
    || response.data.some(item => !item?.attributes?.period)
    || (!response.data.length && 'errors' in response && Array.isArray(response.errors) && response.errors.length)
    || (response.included !== undefined && !Array.isArray(response.included))) {
    throw new AppleAuthError('apple-api', 'invalid-response');
  }
  const annual = annualSummary(response);
  const views = annual?.views;
  if (views !== undefined) {
    if (!views || typeof views !== 'object' || Array.isArray(views)) throw new AppleAuthError('apple-api', 'invalid-response');
    for (const key of ['top-songs', 'top-artists', 'top-albums'] as const) {
      const view = views[key];
      if (view !== undefined && !Array.isArray(view?.data)) throw new AppleAuthError('apple-api', 'invalid-response');
    }
  }
  return annual;
}

function directResource(item: MusicSummaryPeriodItem, type: ResourceType): Resource | undefined {
  const candidate = item as unknown as Resource;
  if (candidate.type === type && candidate.attributes && 'name' in candidate.attributes) {
    return candidate;
  }
  return undefined;
}

function related(item: MusicSummaryPeriodItem, type: ResourceType): Resource | undefined {
  const direct = directResource(item, type);
  if (direct) return direct;
  const relationships = item.relationships as Record<string, { data?: Resource[] }> | undefined;
  if (!relationships) return undefined;
  const singular = type.slice(0, -1);
  const resource = relationships[singular]?.data?.[0] ?? relationships[type]?.data?.[0];
  return resource?.type === type ? resource : undefined;
}

function ranked(view: MusicSummaryView | undefined) {
  return (view?.data ?? [])
    .map((item, index) => ({
      item,
      rank: item.attributes?.rank ?? index + 1,
    }))
    .sort((a, b) => a.rank - b.rank);
}

function chunkIds(ids: string[], size: number): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function canonical(text: string) {
  return text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function titleKey({ name, artistName }: { name: string; artistName: string }) {
  return `${canonical(name)}::${canonical(artistName)}`;
}

function monthOf(summary: Summary, year: number) {
  const attrs = summary.attributes;
  if (attrs?.period !== 'month' || (attrs.year && Number(attrs.year) !== year)) return;
  const startDate = 'startDate' in attrs ? String(attrs.startDate) : '';
  const date = (startDate || summary.id).match(/(\d{4})[-_/.:]?(\d{1,2})(?!\d)/);
  if (date && Number(date[1]) !== year) return;
  const month = Number(attrs.month ?? date?.[2] ?? summary.id.match(/(?:^|\D)(\d{1,2})$/)?.[1]);
  if (Number.isInteger(month) && month >= 1 && month <= 12) return month;
}

function monthlySummaries(response: MusicSummaryResponse, year: number) {
  const months = new Map<number, Summary>();
  for (const summary of response.data ?? []) {
    const month = monthOf(summary, year);
    if (month) months.set(month, summary);
  }
  return [...months].sort(([left], [right]) => left - right);
}

function annualRank(items: ReplayDataset['songs'] | ReplayDataset['albums']) {
  const byId = new Map(items.map(item => [item.id, item.rank]));
  const byTitle = new Map<string, number>();
  for (const item of items) {
    if (!item.name || !item.artistName) continue;
    const key = titleKey(item);
    if (!byTitle.has(key)) byTitle.set(key, item.rank);
  }
  return (id: string, key: string) => byId.get(id) ?? byTitle.get(key) ?? null;
}

function catalogId(item: LibraryItem) {
  return item.attributes?.playParams?.catalogId ?? item.relationships?.catalog?.data?.[0]?.id ?? item.id;
}

function recentTracks(tracks: RotationTrack[], songs: ReplayDataset['songs']) {
  const rank = annualRank(songs);
  const distinct = new Map<string, RecentRotationItem>();
  for (const track of tracks) {
    const attrs = track.attributes;
    if (track.type !== 'songs' && track.type !== 'library-songs') continue;
    if (!attrs?.name || !attrs.artistName) continue;
    const key = titleKey(attrs);
    if (distinct.has(key)) continue;
    const id = catalogId(track);
    distinct.set(key, {
      id,
      name: attrs.name,
      artistName: attrs.artistName,
      albumName: attrs.albumName ?? '',
      artwork: resolveArtwork(attrs.artwork),
      appleMusicUrl: attrs.url ?? '',
      inAnnualRank: rank(id, key),
    });
    if (distinct.size === 6) break;
  }
  return [...distinct.values()];
}

async function optional<T>(load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch {
    return fallback;
  }
}

function summariesPath(year: number | 'latest') {
  return `/v1/me/music-summaries?filter[year]=${year}&views=top-artists,top-albums,top-songs`;
}

async function summaries(request: RequestApple, year: number | 'latest') {
  const path = summariesPath(year);
  const group = year === 'latest' ? 'annual' : 'history';
  try {
    return await request<MusicSummaryResponse>(`${path}&include=songs,albums,artists`, group);
  } catch (error) {
    if (!(error instanceof AppleMusicHttpError) || error.status !== 400) throw error;
    return request<MusicSummaryResponse>(path, group);
  }
}

function appleUrl(path: string) {
  const url = new URL(path, appleOrigin);
  if (url.origin !== appleOrigin || !url.pathname.startsWith('/v1/')) {
    throw new Error('Invalid Apple Music cursor');
  }
  return url.href;
}

async function paginate(request: RequestApple, view: MusicSummaryView | undefined, included: Resource[], limit: number) {
  if (!view) return;
  const visited = new Set<string>();
  while (view.next && view.data.length < limit && !visited.has(view.next)) {
    const path = appleUrl(view.next);
    visited.add(view.next);
    const page = await optional(() => request<ViewPage>(path, 'pagination'), undefined);
    if (!page?.data?.length) break;
    if (page.included) included.push(...page.included);
    view.data.push(...page.data);
    view.next = page.next;
  }
}

function catalogEntries(summary: Summary | undefined, type: ResourceType, limit: number) {
  return ranked(summary?.views?.[`top-${type}`]).slice(0, limit).map(({ item, rank }) => {
    const link = related(item, type);
    const id = link?.id ?? (item.type === type ? item.id : undefined);
    return { id, rank, item, inline: link?.attributes?.name?.trim() ? link : undefined };
  });
}

function encodedIds(ids: string[]) {
  return ids.map(encodeURIComponent).join(',');
}

export function annualSnapshot({ year, songs, artists }: ReplayDataset): MultiYearSnapshot {
  const dated = songs.filter(song => song.releaseYear > 1900 && song.releaseYear <= year);
  return {
    year,
    topSongName: songs.find(song => song.rank === 1)?.name,
    topArtistName: artists.find(artist => artist.rank === 1)?.name,
    songCount: songs.length,
    averageYear: dated.length ? dated.reduce((sum, song) => sum + song.releaseYear, 0) / dated.length : null,
  };
}

export async function fetchMusicSummaries(
  session: MusicKitSession,
  expectedYear = REPORT_YEAR,
  onFailure: (status: ApiFailure, group: ApiGroup) => void = (status, api_group) =>
    count({ event: 'api_error', status, api_group, impact: api_group === 'annual' ? 'blocking' : 'degraded' }),
  onProgress?: (progress: { stage: 'summary' } | { stage: 'tracks'; hasPreviews: boolean }) => void,
  signal?: AbortSignal,
): Promise<ReplayDataset> {
  const recorded = new Set<string>();
  async function request<T>(path: string, group: ApiGroup): Promise<T> {
    const response = await fetch(appleUrl(path), {
      signal,
      headers: {
        Authorization: `Bearer ${session.developerToken}`,
        'Music-User-Token': session.musicUserToken,
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    }).catch(error => {
      if (signal?.aborted) throw signal.reason;
      throw new AppleAuthError('apple-api', 'network', error);
    });
    if (response.status !== 200) {
      const status = apiFailure(response.status);
      if (status && !recorded.has(group + status)) {
        recorded.add(group + status);
        onFailure(status, group);
      }
      const errorBody = (await response.json().catch(() => null)) as {
        errors?: Array<{ title?: string; detail?: string }>;
      } | null;
      const firstError = errorBody?.errors?.[0];
      const detail = firstError?.detail || firstError?.title || '';
      throw new AppleMusicHttpError(response.status, detail);
    }
    return response.json();
  }

  const storefront = encodeURIComponent(session.storefront || 'us');
  const locale = getLocale();
  const catalog = localizedCatalog(storefront, locale);
  const options: Options = { storefront: session.storefront || 'us', expectedYear, source: 'apple-music' };
  const recovered = new Map<string, RecoveredSong>();

  async function recoverSongs(ids: string[]) {
    if (!ids.length) return;
    await optionalLookup(signal, 3000, async cancel => {
      if (storefront !== 'us') {
        const exact = await fetchCatalogBatch('us', ids, session.developerToken, cancel, 'songs').catch(() => undefined);
        if (cancel.aborted || exact === null) return;
        exact?.forEach((song, id) => recovered.set(id, { ...song, type: 'songs', storefront: 'us' }));
      }
      const pending = ids.filter(id => !recovered.has(id));
      if (!pending.length || cancel.aborted) return;
      const matches = await fetchCatalogBatch(storefront, pending, session.developerToken, cancel, 'equivalents');
      if (cancel.aborted) return;
      matches?.forEach((song, id) => recovered.set(id, { ...song, type: 'songs' }));
    });
  }

  async function hydrate(items: Summary[], included: Resource[], type: ResourceType, limit: number, recover = false) {
    const known = new Set(included.filter(item => item.type === type && item.attributes?.name?.trim()).map(item => item.id));
    const missing = new Set<string>();
    if (type === 'songs') for (const id of recovered.keys()) known.add(id);
    for (const summary of items) {
      for (const { id, inline } of catalogEntries(summary, type, limit)) {
        if (id && !inline && !known.has(id)) missing.add(id);
      }
    }
    const size = Math.min(catalogChunkSize, catalogLimits[type]);
    await Promise.all(chunkIds([...missing], size).map(async batch => {
      const path = `/v1/catalog/${storefront}/${type}?ids=${encodedIds(batch)}`;
      const page = await request<{ data: Resource[] }>(path, 'catalog').catch(error => {
        if (signal?.aborted || isAppleMusicAuthError(error) || (error instanceof AppleMusicHttpError && error.status === 429)) return;
        return { data: [] };
      });
      if (!page) return;
      const resources = (page.data ?? []).filter(item => item.type === type && item.attributes?.name?.trim());
      included.push(...resources);
      if (!recover) return;
      const found = new Set(resources.map(item => item.id));
      await recoverSongs(batch.filter(id => isCatalogId(id) && !found.has(id)).sort());
    }));
  }

  async function loadAnnual(summary: Summary, included: Resource[], limits = annualLimits) {
    await Promise.all((Object.keys(limits) as ResourceType[]).map(async type => {
      if (!limits[type]) return;
      await paginate(request, summary.views?.[`top-${type}`], included, limits[type]);
      await hydrate([summary], included, type, limits[type], summary === annual && type === 'songs');
    }));
    return normalizeSummary(summary, included, options, limits, recovered);
  }

  const response = await summaries(request, 'latest');
  const annual = validateSummaries(response);
  if (!annual) return normalizeMusicSummaryResponse(response, options);
  onProgress?.({ stage: 'summary' });
  const currentMonths = monthlySummaries(response, Number(annual.attributes.year ?? expectedYear));
  for (const [, summary] of currentMonths) {
    for (const { inline } of catalogEntries(summary, 'songs', Infinity)) {
      if (inline?.type === 'songs' && isCatalogId(inline.id)) recovered.set(inline.id, inline);
    }
  }
  const included = response.included ?? [];
  const dataset = await loadAnnual(annual, included);
  const { year, songs } = dataset;
  if (songs.length) onProgress?.({ stage: 'tracks', hasPreviews: songs.some(song => !!song.previewUrl) });

  async function monthlyHighlights(): Promise<MonthlyHighlight[]> {
    let months = currentMonths;
    const resources = [...included];
    if (!months.length) {
      const current = await request<MusicSummaryResponse>(summariesPath(year), 'monthly');
      months = monthlySummaries(current, year);
      resources.push(...(current.included ?? []));
    }
    const items = months.map(([, summary]) => summary);
    await Promise.all((Object.keys(monthlyLimits) as ResourceType[]).map(type => hydrate(items, resources, type, monthlyLimits[type])));
    return months.map(([month, summary]) => {
      const result = normalizeSummary(summary, resources, options, monthlyLimits, recovered);
      const song = result.songs.find(item => item.rank === 1);
      const artist = result.artists.find(item => item.rank === 1);
      const album = result.albums.find(item => item.rank === 1);
      return {
        month,
        topSong: song && {
          id: song.id,
          catalogRef: song.catalogRef,
          name: song.name,
          artistName: song.artistName,
          albumName: song.albumName,
          artwork: song.artwork,
          appleMusicUrl: song.appleMusicUrl,
        },
        topArtist: artist && {
          id: artist.id, catalogRef: artist.catalogRef, name: artist.name, artwork: artist.artwork, appleMusicUrl: artist.appleMusicUrl,
        },
        topAlbum: album && {
          id: album.id, catalogRef: album.catalogRef, name: album.name, artistName: album.artistName,
          artwork: album.artwork, appleMusicUrl: album.appleMusicUrl,
        },
      };
    });
  }

  async function pastYear(targetYear: number) {
    const compare = targetYear === year - 1;
    const previous = compare ? await summaries(request, targetYear)
      : await request<MusicSummaryResponse>(summariesPath(targetYear), 'history');
    const summary = previous.data.find(item =>
      item.attributes?.period === 'year' && Number(item.attributes.year) === targetYear
    );
    if (!summary || !Object.values(summary.views ?? {}).some(view => view.data?.length)) return;
    const result = await loadAnnual(summary, previous.included ?? [], {
      songs: OVERVIEW_TRACKS, artists: compare ? 20 : 1, albums: compare ? 15 : 0,
    });
    const snapshot = annualSnapshot(result);
    if (!compare) return { snapshot };
    const previousYear: PreviousYearSummary = {
      year: targetYear,
      topSongIds: catalogEntries(summary, 'songs', OVERVIEW_TRACKS).flatMap(entry => entry.id ?? []),
      topSongKeys: result.songs.map(titleKey),
      topArtistNames: result.artists.slice(0, 20).map(artist => artist.name),
      topAlbumKeys: result.albums.slice(0, 15).map(titleKey),
      topSongName: snapshot.topSongName,
      topArtistName: snapshot.topArtistName,
    };
    return { snapshot, previousYear };
  }

  const songSignals: ExtendedAppleData['songSignals'] = {};
  const songsById = new Map(songs.map(song => [song.id, song]));
  const batches = chunkIds(songs.map(song => song.id), catalogChunkSize);

  async function fetchBatches(load: (ids: string) => Promise<boolean>) {
    const results = await Promise.all(batches.map(batch => optional(() => load(encodedIds(batch)), false)));
    return results.some(Boolean);
  }

  async function ratings(ids: string) {
    const { data } = await request<{ data: Rating[] }>(`/v1/me/ratings/songs?ids=${ids}`, 'ratings');
    for (const { id, attributes } of data ?? []) {
      const rating = attributes?.value;
      if (rating === 1 || rating === -1) songSignals[id] = { ...songSignals[id], rating };
    }
    return true;
  }

  async function library(ids: string, localized = catalog.storefront === storefront): Promise<boolean> {
    const path = `/v1/catalog/${storefront}/songs?ids=${ids}&relate=library`;
    let page;
    try {
      const url = localized ? `${path}&l=${catalog.language}` : path;
      page = await request<{ data: AppleMusicSongResource[] }>(url, 'library');
    } catch (error) {
      if (!localized || !(error instanceof AppleMusicHttpError) || error.status !== 400) throw error;
      return library(ids, false);
    }
    const resources = page.data?.filter(song => song.type === 'songs');
    if (!resources?.length) return false;
    for (const song of resources) {
      const inLibrary = Boolean(song.relationships?.library?.data?.length);
      songSignals[song.id] = { ...songSignals[song.id], inLibrary };
      const ranked = songsById.get(song.id);
      if (ranked) ranked.previewUrl ||= previewOf(song.attributes);
      if (localized && ranked?.catalogRef?.id === song.id && song.attributes) {
        rememberNames(ranked.catalogRef, locale, song.attributes);
      }
    }
    return true;
  }

  async function rotation() {
    const pages = await Promise.all([
      '/v1/me/recent/played/tracks?limit=25',
      '/v1/me/history/heavy-rotation?limit=10',
    ].map(path => optional(() => request<{ data: RotationTrack[] }>(path, 'rotation'), undefined)));
    return recentTracks(pages.flatMap(page => page?.data ?? []), songs);
  }

  async function libraryAdditions() {
    const { data } = await request<{ data: LibraryItem[] }>('/v1/me/library/recently-added?limit=12', 'library');
    const songRank = annualRank(songs);
    const albumRank = annualRank(dataset.albums);
    const items: RecentlyAddedItem[] = [];
    for (const item of data) {
      const attrs = item.attributes;
      if (!attrs?.name || !attrs.artistName) continue;
      const { name, artistName, dateAdded, artwork } = attrs;
      const rank = item.type === 'library-albums' || item.type === 'albums' ? albumRank
        : item.type === 'library-songs' || item.type === 'songs' ? songRank : undefined;
      items.push({
        id: item.id, name, artistName, dateAdded, artwork: resolveArtwork(artwork),
        inAnnualRank: rank?.(catalogId(item), titleKey({ name, artistName })) ?? null,
      });
      if (items.length === 6) break;
    }
    return items;
  }

  const [monthly, history, ratingsAvailable, libraryAvailable, recentRotation, recentlyAdded] = await Promise.all([
    optional(monthlyHighlights, []),
    Promise.all([year - 3, year - 2, year - 1].map(target => optional(() => pastYear(target), undefined))),
    fetchBatches(ratings),
    fetchBatches(library),
    optional(rotation, []),
    optional(libraryAdditions, []),
  ]);
  const multiYear = history.flatMap(item => item ? [item.snapshot] : []);
  multiYear.push(annualSnapshot(dataset));
  dataset.extended = {
    monthly, previousYear: history.at(-1)?.previousYear, multiYear, recentlyAdded,
    songSignals, ratingsAvailable, libraryAvailable, recentRotation,
  };
  return dataset;
}

function resolveArtwork(art?: AppleMusicArtwork): ResolvedArtwork {
  const hasSourceBg = Boolean(art?.bgColor && /^[0-9a-fA-F]{6}$/.test(art.bgColor.trim().replace(/^#/, '')));
  const bgColor = normalizeHex(art?.bgColor, '#161412');
  const url = art?.url?.trim().replaceAll('{w}', '1200').replaceAll('{h}', '1200').replaceAll('{f}', 'jpg');
  return {
    url: url || plainSleeve(bgColor),
    urlTemplate: art?.url,
    isPlaceholder: !url,
    hasSourceBg,
    bgColor,
    textColor1: normalizeHex(art?.textColor1, '#f4efe8'),
    textColor2: normalizeHex(art?.textColor2, '#cfc6ba'),
    textColor3: normalizeHex(art?.textColor3, DEFAULT_ARTWORK_ACCENT),
    textColor4: normalizeHex(art?.textColor4, '#999086'),
  };
}

function release(date = '') {
  return { releaseDate: date, releaseYear: Number(date.match(/^\d{4}/)?.[0] ?? 0) };
}

function seed(id: string) {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export function normalizeMusicSummaryResponse(response: MusicSummaryResponse, options: Options): ReplayDataset {
  return normalizeSummary(annualSummary(response), response.included ?? [], options);
}

function normalizeSummary(
  summary: Summary | undefined, included: Resource[], options: Options, limits = annualLimits,
  recovered?: Map<string, RecoveredSong>,
): ReplayDataset {
  const resources = new Map<string, Resource>();
  const unavailableSongs: NonNullable<ReplayDataset['unavailableSongs']> = [];
  for (const resource of included) {
    if (resource.attributes?.name?.trim()) resources.set(`${resource.type}:${resource.id}`, resource);
  }

  function entries<T extends ResourceType>(type: T) {
    return catalogEntries(summary, type, limits[type]).flatMap(({ item, rank, id, inline }) => {
      const fallback = type === 'songs' && id ? recovered?.get(id) : undefined;
      const resource = resources.get(`${type}:${id}`) ?? inline ?? fallback;
      const attrs = resource?.attributes as Extract<Resource, { type: T }>['attributes'] | undefined;
      if (!id || !resource || !attrs) {
        if (type === 'songs') unavailableSongs.push({ rank, id });
        return [];
      }
      const storefront = resource === fallback ? fallback.storefront ?? options.storefront : options.storefront;
      const ref = options.source === 'apple-music' ? { type, id: resource.id, storefront } : undefined;
      return [{ base: catalogBase(id, rank, attrs, ref), attrs, resource, item }];
    });
  }

  const songs = entries('songs').map(({ base, attrs, resource, item }) => ({
    ...catalogSong(base, attrs, resource.relationships?.albums?.data?.[0]?.id
      ?? resource.relationships?.album?.data?.[0]?.id ?? related(item, 'albums')?.id),
    ...(resource.id !== base.id && { catalogMatch: { id: resource.id, by: 'equivalent' as const } }),
    source: options.source,
  }));
  return {
    ...options,
    year: Number(summary?.attributes?.year ?? options.expectedYear),
    period: summary?.attributes?.period ?? 'year',
    songs,
    ...(unavailableSongs.length > 0 && { unavailableSongs }),
    albums: entries('albums').map(({ base, attrs }) => catalogAlbum(base, attrs)),
    artists: entries('artists').map(({ base }) => base),
  };
}

function previewOf(attrs?: AppleMusicSongAttributes) {
  return attrs?.previews?.[0]?.url;
}

export function catalogBase(id: string, rank: number, attrs: AppleMusicArtistAttributes, catalogRef?: CatalogRef) {
  return {
    id, rank, name: attrs.name, genreNames: attrs.genreNames ?? [],
    ...(catalogRef && isCatalogId(catalogRef.id) && { catalogRef }),
    artwork: resolveArtwork(attrs.artwork), appleMusicUrl: attrs.url ?? '',
  };
}

export function catalogSong(base: ReturnType<typeof catalogBase>, attrs: AppleMusicSongAttributes, albumId?: string) {
  return {
    ...base,
    ...release(attrs.releaseDate),
    artistName: attrs.artistName ?? '',
    albumName: attrs.albumName ?? '',
    albumId,
    composerName: attrs.composerName,
    durationInMillis: attrs.durationInMillis ?? 0,
    isrc: attrs.isrc,
    workName: attrs.workName,
    movementName: attrs.movementName,
    movementNumber: attrs.movementNumber,
    movementCount: attrs.movementCount,
    audioTraits: attrs.audioTraits ?? attrs.audioVariants,
    isAppleDigitalMaster: attrs.isAppleDigitalMaster,
    contentRating: attrs.contentRating,
    previewUrl: previewOf(attrs),
    audioSeed: seed(base.id),
  };
}

export function catalogAlbum(base: ReturnType<typeof catalogBase>, attrs: AppleMusicAlbumAttributes) {
  return {
    ...base,
    ...release(attrs.releaseDate),
    artistName: attrs.artistName,
    trackCount: attrs.trackCount,
    recordLabel: attrs.recordLabel,
    editorialNotes: attrs.editorialNotes?.short || attrs.editorialNotes?.standard,
  };
}

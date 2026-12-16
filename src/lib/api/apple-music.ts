import { normalizeHex } from '../color';
import type {
  AppleMusicArtwork,
  AppleMusicResource,
  AppleMusicSongAttributes,
  AppleMusicSongResource,
  ExtendedAppleData,
  MonthlyHighlight,
  MusicSummaryPeriodItem,
  MusicSummaryResponse,
  MusicSummaryView,
  PreviousYearSummary,
  RecentRotationItem,
  ReplayDataset,
  ResolvedArtwork,
} from '../types';
import type { MusicKitSession } from './musickit';

type Resource = NonNullable<MusicSummaryResponse['included']>[number];
type ResourceType = Resource['type'];
type Options = Pick<ReplayDataset, 'storefront' | 'expectedYear' | 'source' | 'personaId' | 'personaLabel'>;
type ViewPage = MusicSummaryView & { included?: Resource[] };

type Summary = MusicSummaryResponse['data'][number];
type RequestApple = <T>(path: string) => Promise<T>;
type Rating = { id: string; attributes?: { value?: number } };
type RotationTrack = AppleMusicResource<'songs' | 'library-songs', AppleMusicSongAttributes & {
  playParams?: { catalogId?: string };
}>;

const appleOrigin = 'https://api.music.apple.com';
const catalogChunkSize = 50;

export class AppleMusicHttpError extends Error {
  status: number;
  constructor(status: number, detail: string) {
    super(`Apple Music HTTP ${status}${detail ? `: ${detail}` : ''}`);
    this.status = status;
  }
}

export function isAppleMusicAuthError(error: unknown): boolean {
  return error instanceof AppleMusicHttpError && (error.status === 401 || error.status === 403);
}

function annualSummary(response: MusicSummaryResponse) {
  return response.data?.find((summary) => summary.attributes?.period === 'year');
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
  return (relationships[singular] ?? relationships[type])?.data?.[0];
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

function recentTracks(tracks: RotationTrack[], songs: ReplayDataset['songs']) {
  const byId = new Map(songs.map(song => [song.id, song.rank]));
  const byTitle = new Map<string, number>();
  for (const song of songs) {
    const key = titleKey(song);
    if (!byTitle.has(key)) byTitle.set(key, song.rank);
  }
  const distinct = new Map<string, RecentRotationItem>();
  for (const track of tracks) {
    const attrs = track.attributes;
    if (track.type !== 'songs' && track.type !== 'library-songs') continue;
    if (!attrs?.name || !attrs.artistName) continue;
    const key = titleKey(attrs);
    if (distinct.has(key)) continue;
    const id = attrs.playParams?.catalogId ?? track.relationships?.catalog?.data?.[0]?.id ?? track.id;
    distinct.set(key, {
      id,
      name: attrs.name,
      artistName: attrs.artistName,
      albumName: attrs.albumName ?? '',
      artwork: resolveArtwork(attrs.artwork),
      appleMusicUrl: attrs.url ?? '',
      inAnnualRank: byId.get(id) ?? byTitle.get(key) ?? null,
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
  try {
    return await request<MusicSummaryResponse>(`${path}&include=songs,albums,artists`);
  } catch (error) {
    if (!(error instanceof AppleMusicHttpError) || error.status !== 400) throw error;
    return request<MusicSummaryResponse>(path);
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
    const page = await optional(() => request<ViewPage>(path), undefined);
    if (!page?.data?.length) break;
    if (page.included) included.push(...page.included);
    view.data.push(...page.data);
    view.next = page.next;
  }
}

function catalogEntries(summary: Summary, type: ResourceType, limit: number) {
  return ranked(summary.views?.[`top-${type}`]).slice(0, limit).map(({ item }) => {
    const link = related(item, type);
    return { id: link?.id ?? item.id, attributes: link?.attributes };
  });
}

function encodedIds(ids: string[]) {
  return ids.map(encodeURIComponent).join(',');
}

export async function fetchMusicSummaries(
  session: MusicKitSession,
  expectedYear = 2026,
): Promise<ReplayDataset> {
  async function request<T>(path: string): Promise<T> {
    const response = await fetch(appleUrl(path), {
      headers: {
        Authorization: `Bearer ${session.developerToken}`,
        'Music-User-Token': session.musicUserToken,
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.status !== 200) {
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
  const options: Options = { storefront: session.storefront || 'us', expectedYear, source: 'apple-music' };

  async function hydrate(items: Summary[], included: Resource[], type: ResourceType, limit: number) {
    const known = new Set(included.filter(item => item.type === type && item.attributes).map(item => item.id));
    const missing = new Set<string>();
    for (const summary of items) {
      for (const entry of catalogEntries(summary, type, limit)) {
        if (!entry.attributes && !known.has(entry.id)) missing.add(entry.id);
      }
    }
    await Promise.all(chunkIds([...missing], catalogChunkSize).map(async batch => {
      const path = `/v1/catalog/${storefront}/${type}?ids=${encodedIds(batch)}`;
      const page = await optional(() => request<{ data: Resource[] }>(path), undefined);
      if (page?.data?.length) included.push(...page.data);
    }));
  }

  async function loadAnnual(summary: Summary, included: Resource[], artistLimit: number, albumLimit: number) {
    const limits = { songs: 100, artists: artistLimit, albums: albumLimit };
    await Promise.all((Object.keys(limits) as ResourceType[]).map(async type => {
      await paginate(request, summary.views?.[`top-${type}`], included, limits[type]);
      await hydrate([summary], included, type, limits[type]);
    }));
    return normalizeSummary(summary, included, options);
  }

  const response = await summaries(request, 'latest');
  const annual = annualSummary(response);
  if (!annual) return normalizeMusicSummaryResponse(response, options);
  const included = response.included ?? [];
  const dataset = await loadAnnual(annual, included, 100, 100);
  const { year, songs } = dataset;

  async function monthlyHighlights(): Promise<MonthlyHighlight[]> {
    let months = monthlySummaries(response, year);
    const resources = [...included];
    if (!months.length) {
      const current = await request<MusicSummaryResponse>(summariesPath(year));
      months = monthlySummaries(current, year);
      resources.push(...(current.included ?? []));
    }
    const items = months.map(([, summary]) => summary);
    await Promise.all([hydrate(items, resources, 'songs', 1), hydrate(items, resources, 'artists', 1)]);
    return months.map(([month, summary]) => {
      const result = normalizeSummary(summary, resources, options, 1);
      const song = result.songs.find(item => item.rank === 1);
      const artist = result.artists.find(item => item.rank === 1);
      return {
        month,
        topSong: song && {
          id: song.id,
          name: song.name,
          artistName: song.artistName,
          albumName: song.albumName,
          artwork: song.artwork,
          appleMusicUrl: song.appleMusicUrl,
        },
        topArtist: artist && { id: artist.id, name: artist.name },
      };
    });
  }

  async function previousYearSummary(): Promise<PreviousYearSummary | undefined> {
    const previous = await summaries(request, year - 1);
    const summary = previous.data.find(item =>
      item.attributes?.period === 'year' && Number(item.attributes.year) === year - 1
    );
    if (!summary) return;
    const result = await loadAnnual(summary, previous.included ?? [], 20, 15);
    return {
      year: year - 1,
      topSongIds: catalogEntries(summary, 'songs', 100).map(entry => entry.id),
      topSongKeys: result.songs.map(titleKey),
      topArtistNames: result.artists.slice(0, 20).map(artist => artist.name),
      topAlbumKeys: result.albums.slice(0, 15).map(titleKey),
      topSongName: result.songs.find(song => song.rank === 1)?.name,
      topArtistName: result.artists.find(artist => artist.rank === 1)?.name,
    };
  }

  const songSignals: ExtendedAppleData['songSignals'] = {};
  const batches = chunkIds(songs.map(song => song.id), catalogChunkSize);

  async function fetchBatches(load: (ids: string) => Promise<boolean>) {
    const results = await Promise.all(batches.map(batch => optional(() => load(encodedIds(batch)), false)));
    return results.some(Boolean);
  }

  async function ratings(ids: string) {
    const { data } = await request<{ data: Rating[] }>(`/v1/me/ratings/songs?ids=${ids}`);
    for (const { id, attributes } of data ?? []) {
      const rating = attributes?.value;
      if (rating === 1 || rating === -1) songSignals[id] = { ...songSignals[id], rating };
    }
    return true;
  }

  async function library(ids: string) {
    const path = `/v1/catalog/${storefront}/songs?ids=${ids}&relate=library`;
    const { data } = await request<{ data: AppleMusicSongResource[] }>(path);
    const resources = data?.filter(song => song.type === 'songs');
    if (!resources?.length) return false;
    for (const song of resources) {
      const inLibrary = Boolean(song.relationships?.library?.data?.length);
      songSignals[song.id] = { ...songSignals[song.id], inLibrary };
    }
    return true;
  }

  async function rotation() {
    const pages = await Promise.all([
      '/v1/me/recent/played/tracks?limit=25',
      '/v1/me/history/heavy-rotation?limit=10',
    ].map(path => optional(() => request<{ data: RotationTrack[] }>(path), undefined)));
    return recentTracks(pages.flatMap(page => page?.data ?? []), songs);
  }

  const [monthly, previousYear, ratingsAvailable, libraryAvailable, recentRotation] = await Promise.all([
    optional(monthlyHighlights, []),
    optional(previousYearSummary, undefined),
    fetchBatches(ratings),
    fetchBatches(library),
    optional(rotation, []),
  ]);
  dataset.extended = { monthly, previousYear, songSignals, ratingsAvailable, libraryAvailable, recentRotation };
  return dataset;
}

function resolveArtwork(art?: AppleMusicArtwork): ResolvedArtwork {
  const hasSourceBg = Boolean(art?.bgColor && /^[0-9a-fA-F]{6}$/.test(art.bgColor.trim().replace(/^#/, '')));
  return {
    url: (art?.url ?? '').replaceAll('{w}', '1200').replaceAll('{h}', '1200').replaceAll('{f}', 'jpg'),
    urlTemplate: art?.url,
    hasSourceBg,
    bgColor: normalizeHex(art?.bgColor, '#161412'),
    textColor1: normalizeHex(art?.textColor1, '#f4efe8'),
    textColor2: normalizeHex(art?.textColor2, '#cfc6ba'),
    textColor3: normalizeHex(art?.textColor3, '#d9a066'),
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

function normalizeSummary(summary: Summary | undefined, included: Resource[], options: Options, limit = 100): ReplayDataset {
  const views = summary?.views;
  const resources = new Map<string, Resource>();
  for (const resource of included) {
    if (resource.attributes) resources.set(`${resource.type}:${resource.id}`, resource);
  }

  function entries<T extends ResourceType>(type: T) {
    return ranked(views?.[`top-${type}`])
      .slice(0, limit)
      .flatMap(({ item, rank }) => {
        const link = related(item, type);
        const id = link?.id ?? item.id;
        const resource = resources.get(`${type}:${id}`) ?? link;
        const attrs = resource?.attributes as Extract<Resource, { type: T }>['attributes'] | undefined;
        if (!attrs) return [];
        const base = {
          id,
          rank,
          name: attrs.name,
          genreNames: attrs.genreNames ?? [],
          artwork: resolveArtwork(attrs.artwork),
          appleMusicUrl: attrs.url ?? '',
        };
        return [{ base, attrs, resource, item }];
      });
  }

  return {
    ...options,
    year: Number(summary?.attributes?.year ?? options.expectedYear),
    period: summary?.attributes?.period ?? 'year',
    songs: entries('songs').map(({ base, attrs, resource, item }) => ({
      ...base,
      source: options.source,
      ...release(attrs.releaseDate),
      artistName: attrs.artistName,
      albumName: attrs.albumName,
      albumId:
        resource?.relationships?.albums?.data?.[0]?.id ??
        resource?.relationships?.album?.data?.[0]?.id ??
        related(item, 'albums')?.id,
      composerName: attrs.composerName,
      durationInMillis: attrs.durationInMillis ?? 0,
      isrc: attrs.isrc,
      previewUrl: attrs.previews?.[0]?.url,
      audioSeed: seed(base.id),
    })),
    albums: entries('albums').map(({ base, attrs }) => ({
      ...base,
      ...release(attrs.releaseDate),
      artistName: attrs.artistName,
      trackCount: attrs.trackCount,
    })),
    artists: entries('artists').map(({ base }) => base),
  };
}

import { normalizeHex } from '../color';
import type {
  AppleMusicAlbumResource,
  AppleMusicArtistResource,
  AppleMusicArtwork,
  AppleMusicSongResource,
  MusicSummaryPeriodItem,
  MusicSummaryResponse,
  MusicSummaryView,
  ReplayDataset,
  ResolvedArtwork,
} from '../types';
import type { MusicKitSession } from './musickit';

type Resource = NonNullable<MusicSummaryResponse['included']>[number];
type ResourceType = Resource['type'];
type Options = Pick<ReplayDataset, 'storefront' | 'expectedYear' | 'source' | 'personaId' | 'personaLabel'>;
type ViewKey = keyof NonNullable<MusicSummaryResponse['data'][number]['views']>;
type ViewPage = MusicSummaryView & { included?: Resource[] };

const appleOrigin = 'https://api.music.apple.com';
const summariesBasePath = '/v1/me/music-summaries?filter[year]=latest&views=top-artists,top-albums,top-songs';
const summariesWithIncludePath = `${summariesBasePath}&include=songs,albums,artists`;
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

export async function fetchMusicSummaries(
  session: MusicKitSession,
  expectedYear = 2026,
): Promise<ReplayDataset> {
  async function request<T>(path: string): Promise<T> {
    const url = new URL(path, appleOrigin);
    if (url.origin !== appleOrigin || !url.pathname.startsWith('/v1/')) {
      throw new Error('Invalid Apple Music cursor');
    }
    const response = await fetch(url.href, {
      headers: {
        Authorization: `Bearer ${session.developerToken}`,
        'Music-User-Token': session.musicUserToken,
      },
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
    });
    if (!response.ok) {
      const errorBody = (await response.json().catch(() => null)) as {
        errors?: Array<{ title?: string; detail?: string }>;
      } | null;
      const firstError = errorBody?.errors?.[0];
      const detail = firstError?.detail || firstError?.title || '';
      throw new AppleMusicHttpError(response.status, detail);
    }
    return response.json();
  }

  let response: MusicSummaryResponse;
  try {
    response = await request<MusicSummaryResponse>(summariesWithIncludePath);
  } catch (error) {
    if (error instanceof AppleMusicHttpError && error.status === 400) {
      response = await request<MusicSummaryResponse>(summariesBasePath);
    } else {
      throw error;
    }
  }

  const views = annualSummary(response)?.views;
  const included = response.included ?? [];
  response.included = included;

  async function paginate(key: ViewKey) {
    const view = views?.[key];
    if (!view) return;
    const visited = new Set<string>();
    while (view.next && view.data.length < 100 && !visited.has(view.next)) {
      visited.add(view.next);
      const page = await request<ViewPage>(view.next);
      if (page.included) included.push(...page.included);
      if (!page.data?.length) break;
      view.data.push(...page.data);
      view.next = page.next;
    }
  }

  await Promise.all([paginate('top-songs'), paginate('top-albums'), paginate('top-artists')]);

  async function hydrateMissing<T extends AppleMusicSongResource | AppleMusicAlbumResource | AppleMusicArtistResource>(
    type: T['type'],
    viewKey: ViewKey,
  ) {
    const known = new Set(
      included.filter((item) => item.type === type && item.attributes).map((item) => item.id),
    );
    const missing = new Set<string>();
    for (const { item } of ranked(views?.[viewKey]).slice(0, 100)) {
      const link = related(item, type);
      const id = link?.id ?? item.id;
      if (!link?.attributes && !known.has(id)) {
        missing.add(id);
      }
    }
    if (!missing.size) return;
    const storefront = encodeURIComponent(session.storefront || 'us');
    for (const batch of chunkIds([...missing], catalogChunkSize)) {
      const ids = batch.map(encodeURIComponent).join(',');
      try {
        const catalog = await request<{ data?: T[] }>(`/v1/catalog/${storefront}/${type}?ids=${ids}`);
        if (catalog.data?.length) {
          included.push(...catalog.data);
        }
      } catch {
        continue;
      }
    }
  }

  await Promise.all([
    hydrateMissing<AppleMusicSongResource>('songs', 'top-songs'),
    hydrateMissing<AppleMusicAlbumResource>('albums', 'top-albums'),
    hydrateMissing<AppleMusicArtistResource>('artists', 'top-artists'),
  ]);

  return normalizeMusicSummaryResponse(response, {
    storefront: session.storefront || 'us',
    expectedYear,
    source: 'apple-music',
  });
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
  const summary = annualSummary(response);
  const views = summary?.views;
  const resources = new Map<string, Resource>();
  for (const resource of response.included ?? []) {
    if (resource.attributes) resources.set(`${resource.type}:${resource.id}`, resource);
  }

  function entries<T extends ResourceType>(type: T) {
    return ranked(views?.[`top-${type}`])
      .slice(0, 100)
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

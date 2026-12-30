import { cachedNames } from './catalog-name';
import type { Locale } from './i18n';
import { primaryGenre } from './listening-preference';
import type { CatalogRef, MonthlyAlbum, MonthlyArtist, RankedSong, ReplayDataset } from './types';

type Labels = Partial<Pick<RankedSong, 'name' | 'artistName' | 'albumName' | 'composerName' | 'localizedGenre'>>;

function catalogSources({ songs, albums, artists, extended }: ReplayDataset) {
  const tracks = new Map<string, CatalogRef>();
  const sources = new Set<CatalogRef>();
  for (const item of [...artists, ...albums]) {
    if (item.catalogRef) sources.add(item.catalogRef);
  }
  for (const { topSong, topArtist, topAlbum } of extended?.monthly ?? []) {
    if (topSong?.catalogRef) tracks.set(topSong.id, topSong.catalogRef);
    if (topArtist?.catalogRef) sources.add(topArtist.catalogRef);
    if (topAlbum?.catalogRef) sources.add(topAlbum.catalogRef);
  }
  for (const song of songs) {
    if (song.catalogRef) tracks.set(song.id, song.catalogRef);
  }
  for (const ref of tracks.values()) sources.add(ref);
  return { tracks, sources };
}

function localizedDataset(dataset: ReplayDataset, tracks: Map<string, CatalogRef>, locale: Locale) {
  let changed = false;
  function rename<T extends Labels>(item: T, labels: Labels): T {
    let result = item;
    for (const key of Object.keys(labels) as (keyof Labels)[]) {
      const value = labels[key];
      if (!value || value === item[key]) continue;
      if (result === item) result = { ...item, original: item };
      result[key] = value;
      changed = true;
    }
    return result;
  }

  function song<T extends Labels & { id?: string; genreNames?: string[] }>(item: T): T {
    const ref = item.id && tracks.get(item.id);
    const names = ref && cachedNames(ref, locale);
    if (!names) return item;
    const { name, artistName, albumName, composerName, genreNames } = names;
    const labels: Labels = { name, artistName, albumName };
    if (item.composerName) labels.composerName = composerName;
    if (genreNames && item.genreNames && primaryGenre(item.genreNames)) labels.localizedGenre = primaryGenre(genreNames);
    return rename(item, labels);
  }

  function artist<T extends MonthlyArtist>(item: T): T {
    const ref = item.catalogRef ?? (item.songId && tracks.get(item.songId));
    if (!ref) return item;
    const names = cachedNames(ref, locale);
    const name = ref.type === 'songs' ? names?.artistName : names?.name;
    return rename(item, { name });
  }

  function album<T extends MonthlyAlbum>(item: T): T {
    const ref = item.catalogRef;
    if (!ref) return item;
    const names = cachedNames(ref, locale);
    const name = ref.type === 'songs' ? names?.albumName : names?.name;
    return rename(item, { name, artistName: names?.artistName });
  }

  const { extended, insights } = dataset;
  const result = {
    ...dataset,
    songs: dataset.songs.map(song),
    artists: dataset.artists.map(artist),
    albums: dataset.albums.map(album),
    extended: extended && {
      ...extended,
      monthly: extended.monthly.map(entry => ({
        ...entry,
        topSong: entry.topSong && song(entry.topSong),
        topArtist: entry.topArtist && artist(entry.topArtist),
        topAlbum: entry.topAlbum && album(entry.topAlbum),
      })),
      recentRotation: extended.recentRotation.map(song),
    },
    insights: insights && { ...insights, clockSongs: insights.clockSongs?.map(song) },
  };
  return changed ? result : dataset;
}

export function reportNames(source: ReplayDataset, locale: Locale) {
  const { sources, tracks } = catalogSources(source);
  let dataset = $state.raw(sources.size ? localizedDataset(source, tracks, locale) : source);

  function load(endpoint: string) {
    if (source.source === 'demo' || !sources.size) return;
    const controller = new AbortController();
    const { signal } = controller;
    void import('./api/catalog-names').then(async ({ loadCatalogNames }) => {
      if (await loadCatalogNames(sources, locale, endpoint, signal) && !signal.aborted) {
        dataset = localizedDataset(source, tracks, locale);
      }
    }).catch(() => {});
    return () => controller.abort();
  }

  return { get dataset() { return dataset; }, load };
}

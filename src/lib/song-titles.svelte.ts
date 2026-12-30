import { cachedTitle } from './catalog-name';
import type { Locale } from './i18n';
import type { CatalogTitle, ReplayDataset } from './types';

function titleSources({ songs, extended }: ReplayDataset) {
  const sources = new Map<string, CatalogTitle>();
  for (const { topSong } of extended?.monthly ?? []) {
    if (topSong?.catalogTitle) sources.set(topSong.id, topSong.catalogTitle);
  }
  for (const song of songs) {
    if (song.catalogTitle) sources.set(song.id, song.catalogTitle);
  }
  return sources;
}

function localizedSongs(dataset: ReplayDataset, sources: Map<string, CatalogTitle>, locale: Locale) {
  if (!sources.size) return dataset;
  let changed = false;
  function localize<T extends { id?: string; name: string }>(song: T) {
    const source = song.id && sources.get(song.id);
    const name = source && cachedTitle(source, locale);
    if (!name || name === song.name) return song;
    changed = true;
    return { ...song, name, originalName: song.name };
  }
  const { extended, insights } = dataset;
  const result = {
    ...dataset,
    songs: dataset.songs.map(localize),
    extended: extended && {
      ...extended,
      monthly: extended.monthly.map(entry => entry.topSong ? { ...entry, topSong: localize(entry.topSong) } : entry),
      recentRotation: extended.recentRotation.map(localize),
    },
    insights: insights && { ...insights, clockSongs: insights.clockSongs?.map(localize) },
  };
  return changed ? result : dataset;
}

export function reportSongs(source: ReplayDataset, locale: Locale) {
  const sources = titleSources(source);
  let dataset = $state.raw(localizedSongs(source, sources, locale));

  function load(endpoint: string) {
    if (source.source === 'demo' || !sources.size) return;
    const controller = new AbortController();
    const { signal } = controller;
    void import('./api/song-titles').then(async ({ loadSongTitles }) => {
      if (await loadSongTitles(sources.values(), locale, endpoint, signal) && !signal.aborted) {
        dataset = localizedSongs(source, sources, locale);
      }
    }).catch(() => {});
    return () => controller.abort();
  }

  return { get dataset() { return dataset; }, load };
}

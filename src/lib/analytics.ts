import { OVERVIEW_TRACKS, RIBBON_ALBUMS } from './season';
import { hasSongTitle, original } from './catalog-name';
import { getLocale, t, type Locale } from './i18n';
import { buildSlidePalette, coverSwatch, hexToRgb, normalizeHex, rgbToHsl } from './color';
import { sanitizeDisplayText } from './copy/zh';
import { trackAt } from './report-tracks';
import {
  analysisPortrait, buildPortrait, composerCoverage, localizeGenres, rankedTracks, songLibrary, visibleSlides,
} from './portrait';
import { factsSummaryCopy } from './i18n/facts-summary';
import { genreBands, genreLead, genreSeasons, genreShift, peakHour } from './listening-insights';
import type {
  ColorRibbonStop, GenreCell, GenreSeasons, IdentityAxis, ListeningInsights, Portrait, PortraitCue, RankedSong, ReplayDataset,
  ReplayReport, ReportState, SlidePalette, SlideId, SongLibrary, TierBEnrichment, TreemapRect,
} from './types';

export { reportNames } from './report-names.svelte';

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
const byRank = (a: { rank: number }, b: { rank: number }) => a.rank - b.rank;
const canonical = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

function groupSongs<Key>(songs: RankedSong[], keyFor: (song: RankedSong) => Key) {
  const groups = new Map<Key, RankedSong[]>();
  for (const song of songs) {
    const key = keyFor(song);
    const group = groups.get(key);
    if (group) group.push(song);
    else groups.set(key, [song]);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}

function sourceColor(song: RankedSong) {
  return song.artwork.hasSourceBg !== false && !song.artwork.isPlaceholder
    ? coverSwatch(song.artwork) : '';
}

function similarColors(left: string, right: string) {
  const a = hexToRgb(left);
  const b = hexToRgb(right);
  const redMean = (a.r + b.r) / 510;
  const distance = (2 + redMean) * (a.r - b.r) ** 2 + 4 * (a.g - b.g) ** 2 + (3 - redMean) * (a.b - b.b) ** 2;
  return distance < 32 ** 2;
}

export function buildColorRibbon(rankedSongs: RankedSong[]): ColorRibbonStop[] {
  const albums = new Map<string, { first: RankedSong; cover: RankedSong; color: string; ranks: number[]; weight: number }>();
  for (const song of rankedSongs) {
    const { albumName, artistName } = original(song);
    const key = song.albumId ? `id:${song.albumId}` : albumName.trim()
      ? `album:${canonical(artistName)}\n${canonical(albumName)}` : `song:${song.id}`;
    let album = albums.get(key);
    if (!album) {
      if (albums.size >= RIBBON_ALBUMS) continue;
      album = { first: song, cover: song, color: sourceColor(song), ranks: [], weight: 0 };
      albums.set(key, album);
    } else if (!album.color && sourceColor(song)) {
      album.cover = song;
      album.color = sourceColor(song);
    }
    album.ranks.push(song.rank);
    album.weight += song.history?.plays || 1 / Math.sqrt(song.rank);
  }

  const groups: { stop: ColorRibbonStop; weight: number }[] = [];
  for (const album of albums.values()) {
    const { bgColor, isPlaceholder } = album.cover.artwork;
    const hex = album.color || (isPlaceholder ? '#808080' : normalizeHex(bgColor, '#808080'));
    const previous = groups.at(-1);
    if (previous && previous.stop.hasSourceBg === Boolean(album.color) && similarColors(previous.stop.hex, hex)) {
      previous.weight += album.weight;
      for (const rank of album.ranks) previous.stop.ranks.push(rank);
      continue;
    }
    groups.push({
      weight: album.weight,
      stop: {
        rank: album.first.rank, songId: album.first.id, ranks: album.ranks,
        artworkUrl: album.cover.artwork.url, hex, hasSourceBg: Boolean(album.color), start: 0, end: 0,
      },
    });
  }
  const minimumWidth = 0.02;
  const flexibleWidth = 1 - minimumWidth * groups.length;
  const weight = groups.reduce((sum, group) => sum + group.weight, 0);
  let edge = 0;
  return groups.map((group, index) => {
    const start = edge;
    edge += minimumWidth + flexibleWidth * group.weight / weight;
    return { ...group.stop, start, end: index === groups.length - 1 ? 1 : edge };
  });
}

export function ribbonPosition(stops: ColorRibbonStop[], rank: number) {
  const stop = stops.find(segment => segment.ranks.includes(rank)) ?? stops.at(-1);
  return stop ? (stop.start + stop.end) / 2 : null;
}

export function ribbonGradient(bands: ColorRibbonStop[]) {
  if (!bands.length) return null;
  const colors = bands.map(band => `${band.hex} ${(100 * band.start).toFixed(3)}% ${(100 * band.end).toFixed(3)}%`);
  return `linear-gradient(to right, ${colors.join(', ')})`;
}

export function ribbonSongStops(bands: ColorRibbonStop[]) {
  return bands.flatMap(({ ranks, start, end }) => {
    const width = (end - start) / ranks.length;
    return ranks.map((rank, index) => ({
      rank,
      start: start + index * width,
      end: index === ranks.length - 1 ? end : start + (index + 1) * width,
    }));
  });
}

function ribbon(songs: RankedSong[], locale: Locale) {
  const colorRibbon = buildColorRibbon(songs);
  let count = 0;
  let warmth = 0;
  let lightnessSum = 0;
  for (const stop of colorRibbon) {
    if (!stop.hasSourceBg) continue;
    const { h, s, l } = rgbToHsl(hexToRgb(stop.hex));
    count++;
    warmth += s * Math.cos((h - 30) * Math.PI / 180);
    lightnessSum += l;
  }
  const averageLightness = lightnessSum / (count || 1);
  const [missing, warm, cool, neutral, dark, bright, balanced] = locale === 'en'
    ? ['Unavailable', 'Warm', 'Cool', 'Neutral', 'Dark', 'Bright', 'Balanced']
    : ['暂无', '暖调', '冷调', '中性', '低明度', '明亮', '均衡'];
  const temperatureLabel = !count ? missing : warmth / count > 0.1 ? warm : warmth / count < -0.1 ? cool : neutral;
  const dominantTone = !count ? missing : averageLightness < 0.35 ? dark : averageLightness > 0.65 ? bright : balanced;
  return {
    colorRibbon,
    ribbonVerdict: {
      temperatureLabel, dominantTone, averageLightness,
      headline: locale === 'en' ? (count ? `${temperatureLabel}, ${dominantTone.toLowerCase()}` : 'No cover colors')
        : count ? `${temperatureLabel}，${dominantTone}` : '暂无封面底色',
      detail: locale === 'en' ? `${count} ${count === 1 ? 'cover has' : 'covers have'} original colors.` : `${count} 张封面带有原始底色。`,
    },
  };
}

function albumComparison({ tracks, overlap, verdict, cues }: Portrait, dataset: ReplayDataset, locale: Locale) {
  const albums = [...dataset.albums].sort(byRank).map(item => localizeGenres(item, locale));
  const artists = [...dataset.artists].sort(byRank).map(item => localizeGenres(item, locale));
  const topFive = new Set(albums.slice(0, 5).map(album => album.rank));
  const top10InTop5Albums = overlap.byAlbum.filter(album => topFive.has(album.albumRank))
    .flatMap(album => album.songRanks).filter(rank => rank <= 10).length;
  const chapter = cues['artists-albums'];
  return {
    albums, artists, top10InTop5Albums, top50InTop10Albums: overlap.hits.length,
    overlapRatio: verdict.format.ratio, isAlbumListener: verdict.format.ratio >= 0.45,
    headline: chapter?.line ?? (locale === 'en' ? 'No album chart' : '本期缺少专辑榜'),
    judgment: chapter?.proof ?? chapter?.line ?? (locale === 'en' ? 'No album chart to compare with your songs.' : '本期没有专辑榜，暂时无法对照歌曲的出处。'),
    palette: buildSlidePalette(albums[0]?.artwork ?? tracks[0].artwork),
  };
}

function releaseEra(dated: RankedSong[], fallback: RankedSong, locale: Locale): ReplayReport['releaseEra'] {
  const timeline = [...dated].sort((a, b) => a.releaseYear - b.releaseYear || byRank(a, b));
  const count = timeline.length;
  const oldestSong = timeline[0] ?? fallback;
  const newestSong = dated.find(song => song.releaseYear === timeline.at(-1)?.releaseYear) ?? fallback;
  const averageYear = timeline.reduce((sum, song) => sum + song.releaseYear, 0) / (count || 1);
  const medianYear = count
    ? (timeline[Math.floor((count - 1) / 2)].releaseYear + timeline[Math.floor(count / 2)].releaseYear) / 2
    : 0;
  const years = groupSongs(dated, song => song.releaseYear);
  const [year, peak] = years[0] ?? [0, []];
  const [decade, tracks] = groupSongs(dated, song => `${Math.floor(song.releaseYear / 10) * 10}s`)[0] ?? [locale === 'en' ? 'Unavailable' : '暂无', []];
  const buckets = years.map(([year, group]) => ({
    year, count: group.length, share: group.length / count, topSong: group[0], songs: group,
  })).sort((a, b) => a.year - b.year);
  return {
    averageYear, medianYear, oldestSong, newestSong, buckets,
    peakYear: { year, count: peak.length },
    peakDecade: { decade, count: tracks.length, share: tracks.length / (count || 1) },
    headline: locale === 'en'
      ? count ? `Average release year ${Math.round(averageYear)}` : 'No release years'
      : count ? `你今年最常听的音乐，平均发行于 ${Math.round(averageYear)} 年` : '这期榜单没有发行年份',
    judgment: locale === 'en'
      ? count ? `${year} leads with ${peak.length} of ${count} tracks (${percent(peak.length / count)}).` : 'Release dates are missing from the catalog.'
      : count ? `${year} 年发行的歌最多，共 ${peak.length} 首，占 ${percent(peak.length / count)}。`
      : '曲库暂未提供这些歌曲的发行日期。',
    palette: buildSlidePalette((peak[0] ?? fallback).artwork),
  };
}

function recency(dated: RankedSong[], year: number, portrait: Portrait, locale: Locale): ReplayReport['newVsOld'] {
  const current = dated.filter(song => song.releaseYear === year);
  const recent = dated.filter(song => song.releaseYear >= year - 4 && song.releaseYear < year);
  const catalog = dated.filter(song => song.releaseYear < year - 4);
  const count = dated.length || 1;
  const currentYearShare = current.length / count;
  const stance = portrait.split.stance ?? 'balanced';
  const stanceLabel = locale === 'en'
    ? { fresh: 'New releases', archival: 'Catalog', balanced: 'Mixed eras' }
    : { fresh: '常听新歌', archival: '往年歌曲为主', balanced: '新旧歌都听' };
  const representativeNew = current[0] ?? recent[0];
  const representativeOld = catalog[0];
  return {
    currentYearCount: current.length, currentYearShare,
    recentFiveYearsCount: recent.length, recentFiveYearsShare: recent.length / count,
    catalogCount: catalog.length, catalogShare: catalog.length / count,
    stance, stanceLabel: stanceLabel[stance], representativeNew, representativeOld,
    headline: locale === 'en'
      ? dated.length ? `${percent(currentYearShare)} came out in ${year}` : 'No release dates to compare'
      : dated.length ? `${year} 年的新歌占 ${percent(currentYearShare)}` : '暂时无法区分新歌与旧歌',
    judgment: locale === 'en'
      ? dated.length ? `${recent.length} from the previous four years, ${catalog.length} from earlier years.` : 'These tracks have no usable release years.'
      : dated.length
      ? `另有 ${recent.length} 首来自此前四年，${catalog.length} 首发行得更早。`
      : '这些歌曲都缺少可用的发行年份。',
    palette: buildSlidePalette((representativeNew ?? representativeOld ?? portrait.tracks[0]).artwork),
  };
}

function composerRanking(
  { tracks, credits }: SongLibrary, enabled: boolean, cue: PortraitCue | undefined,
  bySongRank: Map<number, RankedSong>, locale: Locale,
): ReplayReport['composers'] {
  const coveredCount = composerCoverage(credits);
  const items = credits.map(({ name, ranks, artists }, index) => {
    const songs = ranks.map(rank => bySongRank.get(rank)!);
    const albums = new Set(songs.map(song => song.albumId || canonical(original(song).albumName)).filter(Boolean));
    return {
      name, rank: index + 1, songCount: ranks.length, score: ranks.length, albumCount: albums.size,
      topSongs: songs.slice(0, 3), artwork: songs[0].artwork,
      artists: artists.map(artist => ({
        name: artist.name, songCount: artist.ranks.length, topSong: bySongRank.get(artist.ranks[0])!,
      })),
    };
  });
  return {
    enabled, coveredCount, coverageRatio: coveredCount / tracks.length, totalCount: tracks.length, items,
    headline: cue?.line ?? (enabled ? sanitizeDisplayText(items[0].name) : locale === 'en' ? 'Too few composer credits' : '作曲署名不足'),
    judgment: cue?.proof ?? (locale === 'en' ? `${coveredCount} ${coveredCount === 1 ? 'track has' : 'tracks have'} composer credits.` : `${coveredCount} 首歌有作曲署名。`),
    palette: buildSlidePalette(items[0]?.artwork ?? tracks[0].artwork),
  };
}

function squarify(weights: number[]): TreemapRect[] {
  const rectangles: TreemapRect[] = [];
  let x = 0;
  let y = 0;
  let remaining = weights.reduce((sum, weight) => sum + weight, 0);
  while (rectangles.length < weights.length) {
    const start = rectangles.length;
    const width = 100 - x;
    const height = 100 - y;
    const vertical = width >= height;
    const side = Math.min(width, height);
    const unitArea = width * height / remaining;
    let rowWeight = 0;
    let worst = Infinity;
    let end = start;
    while (end < weights.length) {
      const nextWeight = rowWeight + weights[end];
      const thickness = nextWeight * unitArea / side;
      const aspect = Math.max(
        weights[start] * unitArea / thickness ** 2,
        thickness ** 2 / (weights[end] * unitArea),
      );
      if (aspect > worst) break;
      rowWeight = nextWeight;
      worst = aspect;
      end++;
    }
    const fraction = rowWeight / remaining;
    const nextX = vertical && end < weights.length ? x + width * fraction : 100;
    const nextY = !vertical && end < weights.length ? y + height * fraction : 100;
    let cursor = vertical ? y : x;
    for (let i = start; i < end; i++) {
      const edge = i === end - 1 ? 100 : cursor + side * weights[i] / rowWeight;
      rectangles.push(vertical
        ? { x, y: cursor, w: nextX - x, h: edge - cursor }
        : { x: cursor, y, w: edge - cursor, h: nextY - y });
      cursor = edge;
    }
    if (vertical) x = nextX;
    else y = nextY;
    remaining -= rowWeight;
  }
  return rectangles;
}

function genreMap({ tracks: songs, territories }: SongLibrary, bySongRank: Map<number, RankedSong>, locale: Locale): ReplayReport['genreMap'] {
  const { groups, unknown } = territories;
  const main = groups.slice(0, 6);
  const tail = groups.slice(6).flatMap(group => group.ranks).concat(unknown);
  if (tail.length) main.push({ name: locale === 'en' ? 'Other' : '其他', ranks: tail.sort((a, b) => a - b) });
  const rects = squarify(main.map(group => group.ranks.length));
  const genres: GenreCell[] = main.map(({ name, ranks }, index) => {
    const tracks = ranks.map(rank => bySongRank.get(rank)!);
    const palette = buildSlidePalette(tracks[0].artwork);
    return {
      name, count: tracks.length, share: tracks.length / songs.length, songs: tracks,
      dominantColor: palette.bg, textColor: palette.textPrimary, rect: rects[index],
    };
  });
  const first = genres[0];
  return {
    genres,
    headline: locale === 'en'
      ? groups.length ? sanitizeDisplayText(`${first.name} accounts for ${percent(first.share)}`) : 'Genre mix'
      : first.name === '其他' ? '曲风分布' : sanitizeDisplayText(`${first.name} 占了 ${percent(first.share)}`),
    judgment: locale === 'en'
      ? groups.length ? sanitizeDisplayText(`${first.count} ${first.name} ${first.count === 1 ? 'track' : 'tracks'}`) : 'No genre tags.'
      : groups.length ? sanitizeDisplayText(`「${first.name}」来了 ${first.count} 首。`) : '暂无流派标注。',
    palette: buildSlidePalette(first.songs[0].artwork),
  };
}

function axis(
  locale: Locale, id: IdentityAxis['id'], leftLabel: string, rightLabel: string,
  score: number, threshold: number, metric: string,
): IdentityAxis {
  return {
    id, leftLabel, rightLabel, score, threshold,
    chosenLabel: score >= threshold ? leftLabel : rightLabel,
    metricText: `${metric} ${percent(score)}`,
    formulaText: locale === 'en'
      ? `${leftLabel} at ${percent(threshold)} or more, ${rightLabel.toLowerCase()} below.`
      : `${metric} ≥ ${percent(threshold)} 为${leftLabel}，低于则为${rightLabel}`,
  };
}

function identity({ verdict, tracks, split }: Portrait, locale: Locale): ReplayReport['identity'] {
  const { format, recency, focus, title, aside } = verdict;
  const axes = locale === 'en' ? [
    axis(locale, 'format', 'Albums', 'Singles', format.ratio, 0.45, 'Top 50 tracks from your top ten albums'),
    {
      ...axis(locale, 'recency', 'New releases', 'Catalog', recency.ratio, 0.35, 'New releases among dated tracks'),
      chosenLabel: split.stance === 'fresh' ? 'New releases' : split.stance === 'archival' ? 'Catalog' : 'Mixed eras',
      formulaText: 'Catalog up to 15%, new releases from 35%, mixed eras in between.',
    },
    axis(locale, 'focus', 'Regulars', 'Wide mix', focus.ratio, 0.35, 'Tracks by your five most frequent artists'),
  ] : [
    axis(locale, 'format', '偏爱专辑', '偏爱单曲', format.ratio, 0.45, '前 50 名中来自前 10 张专辑的比例'),
    {
      ...axis(locale, 'recency', '常听新歌', '往年歌曲为主', recency.ratio, 0.35, '有发行年份的歌中当年新歌的比例'),
      chosenLabel: split.stance === 'fresh' ? '常听新歌' : split.stance === 'archival' ? '往年歌曲为主' : '新旧歌都听',
      formulaText: '当年新歌占比不超过 15% 时以往年歌曲为主，达到 35% 时常听新歌，介于两者之间时新旧歌都听。',
    },
    axis(locale, 'focus', '集中', '分散', focus.ratio, 0.35, '曲数前五组艺人合计的曲目比例'),
  ];
  return {
    axes, label: title, subtitle: aside,
    ruleSummary: factsSummaryCopy[locale].chapters.identity,
    palette: buildSlidePalette((trackAt({ tracks }, verdict.recordRanks?.[0]) ?? tracks[0]).artwork),
  };
}

function personaName({ personaId, personaLabel }: ReplayDataset, locale: Locale, title: string) {
  if (personaId === 'curator-2026') return t('landing.personaCurator', undefined, locale);
  if (personaId === 'classical-archivist') return t('landing.personaClassical', undefined, locale);
  if (personaId === 'singles-chaser') return t('landing.personaSingles', undefined, locale);
  if (personaId === 'catalog-favorites') return t('landing.personaOldies', undefined, locale);
  if (personaId && !personaId.startsWith('edge-')) return title;
  if (locale === 'en') {
    switch (personaId) {
      case 'edge-sparse': return 'Short chart';
      case 'edge-outdated-year': return 'Previous year';
    }
  }
  return personaLabel && sanitizeDisplayText(personaLabel);
}

function charts(portrait: Portrait, library: SongLibrary, slides: SlideId[], year: number, locale: Locale) {
  const { tracks } = portrait;
  const bySongRank = new Map(library.tracks.map(song => [song.rank, song]));
  const cue = library === portrait ? portrait.cues.composers : undefined;
  const dated = tracks.filter(song => song.releaseYear > 1900 && song.releaseYear <= year);
  return {
    analysis: portrait,
    library,
    releaseEra: releaseEra(dated, tracks[0], locale),
    newVsOld: recency(dated, year, portrait, locale),
    composers: composerRanking(library, slides.includes('composers'), cue, bySongRank, locale),
    genreMap: genreMap(library, bySongRank, locale),
  };
}

function seasonsView(bands: GenreSeasons, slides: SlideId[], fallback: SlidePalette): ReplayReport['genreSeasons'] {
  if (!slides.includes('genre-seasons')) return null;
  const lead = genreShift(bands)?.to ?? genreLead(bands)?.genre;
  return { bands, palette: lead?.cover ? buildSlidePalette(lead.cover) : fallback };
}

function clockView(insights: ListeningInsights | undefined, slides: SlideId[], palettes: SlidePalette[]): ReplayReport['listeningClock'] {
  const hour = insights && peakHour(insights);
  if (hour === undefined || hour === null || !slides.includes('listening-clock')) return null;
  const night = hour < 6 || hour >= 18;
  return { peakHour: hour, palette: palettes.slice(1).find(palette => palette.isDark === night) ?? palettes[0] };
}

export function buildReplayReport(dataset: ReplayDataset, tierB?: TierBEnrichment, locale: Locale = getLocale()): ReplayReport {
  const { year, expectedYear, source } = dataset;
  if (!dataset.songs.some(hasSongTitle)) throw new RangeError(t('edge.emptyTitle', undefined, locale));
  const allTracks = dataset.songs.length > OVERVIEW_TRACKS ? rankedTracks(dataset) : undefined;
  const chart = allTracks ? { ...dataset, songs: allTracks.slice(0, OVERVIEW_TRACKS) } : dataset;
  const ranked = allTracks ?? rankedTracks(dataset);
  const bands = genreBands(genreSeasons(ranked));
  const portrait = buildPortrait(chart, undefined, tierB, locale, bands);
  const { tracks: songs, cues } = portrait;
  const analysis = allTracks ? analysisPortrait(portrait, allTracks, year, locale) : portrait;
  const library = songLibrary(analysis, ranked, dataset, locale);
  const { insights } = dataset;
  const slides = visibleSlides(analysis, !!dataset.albums.length, {
    insights, seasons: bands, library, imported: source === 'local' || !!tierB,
  });
  const front = songs.slice(0, 10).map(song => ({ ...song, palette: buildSlidePalette(song.artwork) }));
  const first = front[0];
  const topSongs = front.filter(song => portrait.mix.ranks.includes(song.rank));
  return {
    year, expectedYear, isOutdatedYear: year < expectedYear, source, personaLabel: personaName(dataset, locale, portrait.verdict.title),
    summaryCounts: { songs: analysis.tracks.length, artists: dataset.artists.length, albums: dataset.albums.length },
    masterPalette: first.palette, sharePalette: first.palette,
    ...ribbon(analysis.tracks, locale),
    ribbonFocusIndex: Math.max(0, songs.findIndex(song => song.rank === portrait.light.focusRank)),
    topSong: { ...first, judgment: cues['top-song']!.line },
    topSongs, topSongsVerdict: cues['top-songs']?.line ?? cues['top-song']!.line,
    artistsAndAlbums: albumComparison(portrait, dataset, locale),
    ...charts(analysis, library, slides, year, locale),
    identity: identity(portrait, locale), slides, portrait, tierB,
    ...(insights && { insights }),
    genreSeasons: seasonsView(bands, slides, first.palette),
    listeningClock: clockView(insights, slides, front.map(song => song.palette)),
  };
}

export function buildReportState(dataset: ReplayDataset, tierB?: TierBEnrichment, locale: Locale = getLocale()): ReportState {
  const { year, expectedYear } = dataset;
  if (!dataset.songs.some(hasSongTitle)) {
    return {
      kind: 'empty', year,
      message: t('edge.emptyTitle', undefined, locale),
      detail: t('edge.emptyDetail', undefined, locale),
    };
  }
  const report = buildReplayReport(dataset, tierB, locale);
  const { songs } = report.summaryCounts;
  if (songs < 10) {
    return {
      kind: 'sparse', report, songCount: songs,
      message: t('report.shortChart', { year, count: songs }, locale),
    };
  }
  if (report.isOutdatedYear) {
    return {
      kind: 'ready', report,
      warning: {
        kind: 'outdated-year', reportedYear: year, expectedYear,
        message: t('report.previousYear', { expected: expectedYear, year }, locale),
      },
    };
  }
  return { kind: 'ready', report };
}

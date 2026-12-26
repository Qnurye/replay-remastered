import { formatNumber, isZhLocale, quoteTitle, t, type Locale } from '../../i18n';
import { missingSongNotice } from '../../coverage';
import { trackAt } from '../../report-tracks';
import type { ColorRibbonStop, RankedSong, ResolvedArtwork } from '../../types';
import { posterCaption, type PageText, type PosterPage } from '../page';

function centered(page: PosterPage, value: string, top: number, size: number, options: PageText = {}) {
  page.text(value, 72, top, 936, size, { align: 'center', ...options });
}

function caption(page: PosterPage, title: string, artist: string, top: number) {
  centered(page, title, top, 74, { catalogContext: artist, family: 'display', lines: 2, height: 176 });
  if (artist) centered(page, artist, top + 180, 48, { catalogContext: title, color: page.palette.textSecondary });
}

function coverFan(page: PosterPage, tracks: RankedSong[], center: number) {
  const active = tracks[center];
  const seen = new Set([active.artwork.url]);
  const sides: RankedSong[] = [];
  for (let distance = 1; distance < tracks.length && sides.length < 4; distance++) {
    for (const song of [tracks[center - distance], tracks[center + distance]]) {
      if (!song || seen.has(song.artwork.url) || sides.length === 4) continue;
      seen.add(song.artwork.url);
      sides.push(song);
    }
  }
  for (let i = sides.length - 1; i >= 0; i--) {
    const { artwork, rank } = sides[i];
    const side = i % 2 ? 1 : -1;
    const outer = i >= 2;
    const size = outer ? 424 : 492;
    const x = 540 - size / 2 + side * (outer ? 206 : 132);
    page.cover(artwork, x, outer ? 780 : 716, size, { rank, rotation: side * (outer ? 0.21 : 0.105), shadow: true });
  }
  page.cover(active.artwork, 240, 630, 600, { rank: active.rank, shadow: true });
}

interface RibbonStory {
  tracks: RankedSong[];
  center: number;
  bands: ColorRibbonStop[];
  minutes?: string;
  minuteUnit: string;
  words: string[];
}

export function colorRibbonPoster(page: PosterPage, { tracks, center, bands, minutes, minuteUnit, words }: RibbonStory) {
  const secondary = page.palette.textSecondary;
  if (minutes !== undefined) {
    centered(page, t('poster.totalTime', undefined, page.locale), 210, 52, { color: secondary });
    centered(page, minutes, 280, 182, { family: 'display' });
    centered(page, minuteUnit, 500, 54, { color: secondary });
  } else {
    centered(page, words[0], 230, 126, { family: 'display' });
    centered(page, words[1], 390, 112, { family: 'display', color: secondary });
  }

  coverFan(page, tracks, center);
  const active = tracks[center];
  page.text(t('poster.songRank', { rank: active.rank }, page.locale), 72, 1286, 936, 36, { color: secondary });
  page.text(active.name, 72, 1342, 936, 74, { catalogContext: active.artistName, family: 'display', lines: 2, height: 176 });
  if (active.artistName) page.text(active.artistName, 72, 1532, 936, 46, { catalogContext: active.name, color: secondary });

  const stripes = bands.map(({ hex, start, end }) => ({
    hex, left: Math.round(start * 936), right: Math.round(end * 936),
  }));
  page.draw(ctx => {
    for (const { hex, left, right } of stripes) {
      ctx.fillStyle = hex;
      ctx.fillRect(72 + left, 1648, right - left, 64);
    }
  });
}

export function topSongPoster(page: PosterPage, song: RankedSong, rankLabel: string, tripleFirst: boolean) {
  const { locale, palette } = page;
  page.cover(song.artwork, 104, 216, 872, { rank: song.rank, shadow: true });
  if (tripleFirst) {
    const accolades = [
      t('slide02.tripleSong', undefined, locale),
      t('slide02.tripleAlbum', undefined, locale),
      t('slide02.tripleArtist', undefined, locale),
    ];
    centered(page, song.artistName, 1136, 108, { catalogContext: song.name, family: 'display', lines: 2, height: 254 });
    centered(page, posterCaption(...accolades), 1410, 40, { color: palette.textSecondary, minSize: 24 });
    centered(page, quoteTitle(song.name, locale), 1500, 66, { catalogContext: song.artistName, lines: 2 });
  } else {
    centered(page, rankLabel, 1160, 50, { color: palette.textSecondary });
    centered(page, song.name, 1250, 108, { catalogContext: song.artistName, family: 'display', lines: 2, height: 254 });
    centered(page, song.artistName, 1524, 60, { catalogContext: song.name, lines: 2, color: palette.textSecondary });
  }
}

interface LineupStory {
  songs: RankedSong[];
  active: RankedSong;
  timedCount: number;
  extremes: { longest: RankedSong; shortest: RankedSong } | null;
  seconds: (song: RankedSong) => string;
}

function durationComparison({ report }: PosterPage, { extremes }: LineupStory) {
  const history = report.tierB?.chart?.durationComparison;
  if (!history) return extremes;
  const longest = trackAt(report.analysis, history.longestRank);
  const shortest = trackAt(report.analysis, history.shortestRank);
  return longest && shortest ? { longest, shortest } : extremes;
}

function songLength(song: RankedSong, locale: Locale, seconds: LineupStory['seconds']) {
  if (!isZhLocale(locale)) return seconds(song);
  const total = Math.round(song.durationInMillis / 1000);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const length = !minutes ? `${rest} 秒` : rest ? `${minutes} 分 ${rest} 秒` : `${minutes} ${t('slide01.heroUnit', undefined, locale)}`;
  return (song.estimatedDuration ? '≈' : '') + length;
}

export function topSongsPoster(page: PosterPage, story: LineupStory) {
  const { songs, active, timedCount, seconds } = story;
  const { locale, palette } = page;
  const missing = missingSongNotice(page.report, 'top-songs', locale);
  const comparison = missing ? null : durationComparison(page, story);
  const extra = comparison && !songs.some(song => song.id === comparison.longest.id) ? comparison.longest : null;
  if (comparison) {
    const { longest, shortest } = comparison;
    const fits = Math.floor(longest.durationInMillis / shortest.durationInMillis);
    centered(page, t('poster.longestSong', undefined, locale), 194, 40, { color: palette.textSecondary });
    centered(page, songLength(longest, locale, seconds), 260, 96, { family: 'display' });
    if (fits >= 2) {
      const duration = songLength(shortest, locale, seconds);
      const count = (longest.estimatedDuration || shortest.estimatedDuration ? '≈' : '') + formatNumber(fits, locale);
      centered(page, t('slide03.fitsTimes', { duration, count }, locale), 410, 42);
    }
  } else {
    const chartSize = songs.length + (page.report.portrait.mix.missingRanks?.length ?? 0);
    page.headline(`${timedCount} / ${chartSize}`, t('slide03.timed', undefined, locale));
    if (missing) centered(page, missing, 460, 32, { color: palette.textSecondary, minSize: 22 });
  }

  const rows = extra ? [...songs, extra] : songs;
  const separation = extra ? 32 : 0;
  const height = Math.min(156, Math.floor((1210 - separation) / rows.length));
  const gap = 1210 - rows.length * height - separation;
  const size = Math.min(720, gap - 88);
  const showCover = size >= 240;
  if (showCover) {
    page.cover(active.artwork, 540 - size / 2, 524 + (gap - size) / 2, size, { rank: active.rank, shadow: true });
  }
  const top = 524 + (showCover ? gap : gap / 2);
  rows.forEach((song, index) => page.row({
    leading: String(song.rank).padStart(2, '0'),
    artwork: song.artwork,
    title: song.name,
    detail: song.artistName || song.albumName,
    trailing: seconds(song),
    highlight: song.id === active.id,
  }, top + index * height + (song === extra ? separation : 0), height));
}

interface CollectionStory {
  kicker: string;
  countUnit: string;
  artwork?: ResolvedArtwork;
  title: string;
  artist: string;
  tracks: RankedSong[];
  focus?: number;
  outlier: RankedSong | null;
}

export function artistsAlbumsPoster(page: PosterPage, story: CollectionStory) {
  const { kicker, countUnit, artwork, title, artist, tracks, focus, outlier } = story;
  const secondary = page.palette.textSecondary;
  centered(page, kicker, 184, 46, { lines: 2, height: 110, color: secondary });
  const unit = tracks.length === 1 ? countUnit.replace(/s$/, '') : countUnit;
  centered(page, `${tracks.length} ${unit}`.trim(), 300, 118, { family: 'display' });
  if (outlier) centered(page, t('slide04.onlyOneException', undefined, page.locale), 450, 36, { color: secondary });

  const start = Math.max(0, Math.min((focus ?? 0) - 1, tracks.length - 3));
  const rows = tracks.slice(start, start + 3);
  const size = 540 + (3 - rows.length) * 92;
  const back = tracks.filter((_, index) => index !== (focus ?? 0)).slice(0, 3);
  const x = (1080 - size - back.length * 66) / 2;
  for (let index = back.length - 1; index >= 0; index--) {
    const distance = index + 1;
    const song = back[index];
    page.cover(song.artwork, x + distance * 66, 548, size, {
      rank: song.rank, rotation: distance * 0.049, shadow: true,
    });
  }
  if (artwork) page.cover(artwork, x, 548, size, { rank: tracks[focus ?? 0]?.rank, shadow: true });

  caption(page, title, artist, 594 + size);
  rows.forEach((song, index) => page.row({
    leading: String(song.rank).padStart(2, '0'),
    title: song.name,
    detail: artist ? undefined : song.albumName,
    catalogContext: song.artistName,
    highlight: start + index === focus,
  }, 866 + size + index * 112, 112));
}

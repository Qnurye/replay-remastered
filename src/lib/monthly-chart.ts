import { nameKey } from './catalog-name';
import { formatMonth, getLocaleMeta, type Locale } from './i18n';
import { hasYearShape, monthlySongs } from './listening-insights';
import { monthlyWinners } from './monthly-leaders';
import { monthlySpotlights, type MonthlySpotlight } from './monthly-spotlight';
import type { ReplayReport } from './types';

export interface MonthRow {
  month: number;
  label: string;
  pick?: MonthlySpotlight;
  fraction: number;
  hours: string;
  portrait: boolean;
  link?: string;
}

export function monthlyChart(report: ReplayReport, locale: Locale): MonthRow[] {
  const { tracks } = report.analysis;
  const { monthly } = report.portrait.pulse;
  const shape = hasYearShape(report.insights) ? report.insights : undefined;
  const songs = monthlySongs(monthly, tracks, shape);
  const leaders = monthlyWinners(tracks, monthly);
  const { artists, albums } = report.artistsAndAlbums;
  const max = shape ? Math.max(...shape.monthlyMs) : 0;
  const number = new Intl.NumberFormat(getLocaleMeta(locale).intl, { maximumFractionDigits: 1 });
  const rows: MonthRow[] = [];
  for (const [month, pick] of monthlySpotlights(leaders, songs).entries()) {
    const ms = shape?.monthlyMs[month] ?? 0;
    if (!pick && !ms) continue;
    const hours = ms / 3600000;
    const artistId = monthly.find(entry => entry.month === month + 1)?.topArtist?.id;
    const artist = pick?.kind === 'artist'
      ? artists.find(item => artistId && item.id === artistId) ?? artists.find(item => nameKey(item.name) === nameKey(pick.name))
      : undefined;
    const album = pick?.kind === 'album' ? albums.find(item => item.id === pick.albumKey) : undefined;
    const portrait = !!artist?.artwork.url && !artist.artwork.isPlaceholder;
    const link = pick?.kind === 'song' ? songs.get(month)?.appleMusicUrl : (artist ?? album)?.appleMusicUrl;
    rows.push({
      month, label: formatMonth(month + 1, locale),
      pick: portrait && pick ? { ...pick, artwork: artist.artwork } : pick,
      fraction: max > 0 ? ms / max : 0,
      hours: hours ? `${hours < 0.1 ? '<' + number.format(0.1) : number.format(hours)} h` : '',
      portrait, link,
    });
  }
  return rows;
}

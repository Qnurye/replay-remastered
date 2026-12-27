import { nameKey } from './catalog-name';
import { formatMonth, getLocaleMeta, type Locale } from './i18n';
import { hasYearShape } from './listening-insights';
import { monthlyArtists } from './monthly-leaders';
import type { MonthlyArtist, ReplayReport } from './types';

export interface MonthRow {
  month: number;
  label: string;
  artist?: MonthlyArtist;
  fraction: number;
  hours: string;
}

export function monthlyChart(report: ReplayReport, locale: Locale): MonthRow[] {
  const { tracks } = report.analysis;
  const { monthly } = report.portrait.pulse;
  const shape = hasYearShape(report.insights) ? report.insights : undefined;
  const { artists } = report.artistsAndAlbums;
  const max = shape ? Math.max(...shape.monthlyMs) : 0;
  const number = new Intl.NumberFormat(getLocaleMeta(locale).intl, { maximumFractionDigits: 1 });
  const rows: MonthRow[] = [];
  for (const [month, winner] of monthlyArtists(tracks, monthly).entries()) {
    const ms = shape?.monthlyMs[month] ?? 0;
    if (!winner && !ms) continue;
    const hours = ms / 3600000;
    const key = nameKey(winner?.name);
    const artist = winner && (artists.find(item => winner.id && item.id === winner.id)
      ?? artists.find(item => nameKey(item.name) === key));
    const artwork = winner?.artwork?.url && !winner.artwork.isPlaceholder ? winner.artwork : artist?.artwork;
    rows.push({
      month, label: formatMonth(month + 1, locale),
      artist: winner && { name: winner.name, artwork, appleMusicUrl: winner.appleMusicUrl || artist?.appleMusicUrl },
      fraction: max > 0 ? ms / max : 0,
      hours: hours ? `${hours < 0.1 ? '<' + number.format(0.1) : number.format(hours)} h` : '',
    });
  }
  return rows;
}

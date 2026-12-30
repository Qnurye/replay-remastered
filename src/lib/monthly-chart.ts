import { nameKey } from './catalog-name';
import { formatMonth, getLocaleMeta, type Locale } from './i18n';
import { tabs } from './interaction-fields';
import { hasYearShape } from './listening-insights';
import { albumLabel, monthlyAlbums, monthlyArtists, monthlySongs } from './monthly-leaders';
import type { MonthlyAlbum, MonthlyArtist, RankedArtist, ReplayReport } from './types';

export type MonthlyViewKind = typeof tabs['year-pulse'][number];
export type MonthLeader = MonthlyArtist & Partial<Pick<MonthlyAlbum, 'artistName'>>;

export interface MonthTime {
  fraction: number;
  hours: string;
}

export interface MonthRow {
  month: number;
  label: string;
  time?: MonthTime;
  leader?: MonthLeader;
}

export interface MonthlyView {
  kind: MonthlyViewKind;
  rows: MonthRow[];
}

export function leaderCover(leader?: MonthLeader) {
  return leader?.artwork?.url && !leader.artwork.isPlaceholder ? leader.artwork : undefined;
}

function monthTimes({ insights }: ReplayReport, locale: Locale) {
  if (!hasYearShape(insights)) return [];
  const max = Math.max(...insights.monthlyMs);
  const number = new Intl.NumberFormat(getLocaleMeta(locale).intl, { maximumFractionDigits: 1 });
  return insights.monthlyMs.map((ms): MonthTime | undefined => {
    const hours = ms / 3600000;
    return ms > 0 ? { fraction: ms / max, hours: `${hours < 0.1 ? '<' + number.format(0.1) : number.format(hours)} h` } : undefined;
  });
}

function withDetails<L extends MonthlyArtist, D extends RankedArtist>(
  leaders: (L | undefined)[], details: D[], keyOf: (item: L | D) => string,
) {
  return leaders.map(leader => {
    if (!leader) return;
    const key = keyOf(leader);
    const match = details.find(item => leader.id && item.id === leader.id) ?? details.find(item => keyOf(item) === key);
    return {
      ...leader,
      artwork: leaderCover(leader) ?? match?.artwork,
      appleMusicUrl: leader.appleMusicUrl || match?.appleMusicUrl,
    };
  });
}

export function monthlyViews(report: ReplayReport, locale: Locale): MonthlyView[] {
  const { tracks } = report.analysis;
  const { monthly } = report.portrait.pulse;
  const { artists, albums } = report.artistsAndAlbums;
  const times = monthTimes(report, locale);
  const leaders: Record<Exclude<MonthlyViewKind, 'time'>, (MonthLeader | undefined)[]> = {
    artists: withDetails(monthlyArtists(tracks, monthly), artists, item => nameKey((item.original ?? item).name)),
    songs: monthlySongs(tracks, monthly),
    albums: withDetails(monthlyAlbums(tracks, monthly, albums), albums, item => albumLabel(item.original ?? item)),
  };
  const columns = [times, ...Object.values(leaders)];
  const months = Array.from({ length: 12 }, (_, month) => month);
  const recorded = months.filter(month => columns.some(values => values[month]));
  const span = months.slice(recorded[0], recorded[recorded.length - 1] + 1);
  return tabs['year-pulse'].flatMap(kind => {
    const values = kind === 'time' ? times : leaders[kind];
    if (!values.some(Boolean)) return [];
    return [{
      kind,
      rows: span.map(month => ({
        month, label: formatMonth(month + 1, locale),
        ...(kind === 'time' ? { time: times[month] } : { leader: leaders[kind][month] }),
      })),
    }];
  });
}

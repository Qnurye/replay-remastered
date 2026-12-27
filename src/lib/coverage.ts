import { formatMonth, getLocaleMeta, t, type Locale } from './i18n';
import type { ReplayReport, SlideId } from './types';

export function chapterLabel(report: ReplayReport, slide: SlideId, locale: Locale) {
  if (slide === 'top-song' && report.topSong.rank !== 1) {
    return t('pulse.annualRank', { rank: report.topSong.rank }, locale);
  }
  if (slide === 'top-songs' && report.portrait.mix.totalSeconds === null) {
    return t('slide03.chart', undefined, locale);
  }
  return t(`chapter.${slide}`, undefined, locale);
}

function localDates({ tierB, year }: ReplayReport, locale: Locale) {
  if (!tierB?.firstPlayDate || !tierB.lastPlayDate) return;
  const { firstPlayDate, lastPlayDate } = tierB;
  const valid = (date: string) => {
    if (!date.startsWith(`${year}-`) || date.length !== 10) return false;
    const parsed = new Date(`${date}T00:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  };
  if (firstPlayDate > lastPlayDate || !valid(firstPlayDate) || !valid(lastPlayDate)) return;
  const formatter = new Intl.DateTimeFormat(getLocaleMeta(locale).intl, {
    month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  const format = (date: string) => formatter.format(new Date(`${date}T00:00:00Z`));
  return firstPlayDate === lastPlayDate ? format(firstPlayDate) : `${format(firstPlayDate)}–${format(lastPlayDate)}`;
}

export function monthCoverage(report: ReplayReport, locale: Locale) {
  const months = [...new Set(report.portrait.pulse.monthly.map(entry => entry.month))].sort((a, b) => a - b);
  if (!months.length) return '';
  const first = months[0];
  const last = months[months.length - 1];
  if (first === last) return formatMonth(first, locale);
  if (last - first + 1 !== months.length) return t('coverage.months', { n: months.length }, locale);
  return `${formatMonth(first, locale)}–${formatMonth(last, locale)}`;
}

export function reportCoverage(report: ReplayReport, locale: Locale) {
  const label = (key: Parameters<typeof t>[0]) => t(key, undefined, locale);
  if (report.source === 'demo') {
    const range = monthCoverage(report, locale) || label('coverage.sample');
    return { source: label('common.demo'), range, imprint: label('poster.demoTag') };
  }
  const local = localDates(report, locale);
  if (report.source === 'local') {
    const range = local ?? label('coverage.unknown');
    return { source: label('common.localSource'), range, imprint: '' };
  }
  const source = local ? `Apple + ${label('coverage.local')}` : label('common.appleMusic');
  const range = local ?? label('coverage.unknown');
  return { source, range, imprint: '' };
}

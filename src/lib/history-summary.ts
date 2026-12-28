import { formatNumber, formatPercent, getLocaleMeta, isZhLocale, t, type Locale } from './i18n';
import type { FactsSheetRow, HistoryCoverage, TierBEnrichment } from './types';

const countLabels = {
  plays: 'facts.totalPlays',
  activity: 'facts.segments',
  tracks: 'facts.trackRecords',
  recent: 'facts.recentPlays',
} as const;

export function historyCountLabel(history: TierBEnrichment, locale: Locale) {
  return t(countLabels[history.recordKind], undefined, locale);
}

function dayCount(value: number, locale: Locale) {
  if (locale === 'en' || locale === 'es' || locale === 'fr') {
    return new Intl.NumberFormat(getLocaleMeta(locale).intl, { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(value);
  }
  return t('facts.daysUnit', { value: formatNumber(value, locale) }, locale);
}

export function historyDates(history: HistoryCoverage, locale: Locale) {
  return {
    from: history.firstPlayDate,
    to: history.lastPlayDate,
    days: dayCount(history.activeDays, locale),
    streak: dayCount(history.longestStreakDays, locale),
  };
}

export function historySpan({ firstPlayDate, lastPlayDate }: HistoryCoverage, locale: Locale) {
  return new Intl.DateTimeFormat(getLocaleMeta(locale).intl, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  }).formatRange(new Date(firstPlayDate), new Date(lastPlayDate));
}

export function historyNote(history: TierBEnrichment, locale: Locale) {
  if (history.recordKind !== 'plays') return t(`tierB.${history.recordKind}Note`, undefined, locale);
  const { recentExtension, activityCoverage } = history;
  const notes = [];
  if (recentExtension) notes.push(t('tierB.recentExtension', {
    date: recentExtension.dailyEnd, n: formatNumber(recentExtension.plays, locale),
  }, locale));
  if (activityCoverage) notes.push(t('tierB.activityCoverage', historyDates(activityCoverage, locale), locale));
  return notes.join(isZhLocale(locale) || locale === 'ja' ? '' : ' ');
}

export function historyHint(history: TierBEnrichment | undefined | null, locale: Locale, includeFile = false) {
  if (!history) return t('tierB.menuHintEmpty', undefined, locale);
  const plays = formatNumber(history.totalPlays, locale);
  if (history.recordKind !== 'plays') {
    const count = `${historyCountLabel(history, locale)} ${plays}`;
    return includeFile ? `${history.sourceFileName} (${count})` : count;
  }
  if (history.totalMinutes === null) {
    const count = t('facts.playsUnit', { value: plays }, locale);
    return includeFile ? `${history.sourceFileName} (${count})` : count;
  }
  const minutes = formatNumber(history.totalMinutes, locale);
  return includeFile
    ? t('tierB.summary', { file: history.sourceFileName, plays, minutes }, locale)
    : t('tierB.menuHintLoaded', { plays, minutes }, locale);
}

export function historyStats(history: TierBEnrichment, locale: Locale): FactsSheetRow[] {
  const { totalPlays, totalMinutes, timedPlays, skipRate, playsWithSkipData, longestStreakDays } = history;
  const gap = (n: number) => n < totalPlays
    ? t('facts.missingPlays', { n: formatNumber(totalPlays - n, locale) }, locale) : undefined;
  return [
    {
      label: t('facts.totalMinutes', undefined, locale),
      value: totalMinutes === null ? '-' : t('facts.minutesUnit', { value: formatNumber(totalMinutes, locale) }, locale),
      detail: gap(timedPlays),
    },
    { label: historyCountLabel(history, locale), value: formatNumber(totalPlays, locale) },
    skipRate === null && history.skipCount !== undefined ? {
      label: t('facts.skipCount', undefined, locale),
      value: formatNumber(history.skipCount, locale),
    } : {
      label: t('facts.skipRate', undefined, locale),
      value: skipRate === null ? '-' : formatPercent(skipRate, locale),
      detail: gap(playsWithSkipData),
    },
    busiestDayFact(history, locale),
    { label: t('facts.activeDays', undefined, locale), value: dayCount(history.activeDays, locale) },
    { label: t('facts.longestStreak', undefined, locale), value: dayCount(longestStreakDays, locale) },
  ];
}

export function busiestDayFact({ busiestDay: day }: TierBEnrichment, locale: Locale): FactsSheetRow {
  return {
    label: t(day.minutes === null ? 'facts.frequentDay' : 'facts.busiestDay', undefined, locale),
    value: day.date,
    detail: [
      day.minutes === null ? '' : t('facts.minutesUnit', { value: formatNumber(day.minutes, locale) }, locale),
      t('facts.playsUnit', { value: formatNumber(day.plays, locale) }, locale),
      day.topTrack,
    ].filter(Boolean).join(isZhLocale(locale) ? '，' : ', '),
  };
}

import { formatNumber, formatPercent, isZhLocale, t, type Locale } from './i18n';
import type { FactsSheetRow, TierBEnrichment } from './types';

export function historyHint(history: TierBEnrichment | undefined | null, locale: Locale, includeFile = false) {
  if (!history) return t('tierB.menuHintEmpty', undefined, locale);
  const plays = formatNumber(history.totalPlays, locale);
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
  const unit = (key: 'facts.minutesUnit' | 'facts.playsUnit' | 'facts.daysUnit', n: number) =>
    t(key, { value: formatNumber(n, locale) }, locale);
  const gap = (n: number) => n < totalPlays
    ? t('facts.missingPlays', { n: formatNumber(totalPlays - n, locale) }, locale) : undefined;
  return [
    {
      label: t('facts.totalMinutes', undefined, locale),
      value: totalMinutes === null ? '-' : unit('facts.minutesUnit', totalMinutes),
      detail: gap(timedPlays),
    },
    { label: t('facts.totalPlays', undefined, locale), value: unit('facts.playsUnit', totalPlays) },
    {
      label: t('facts.skipRate', undefined, locale),
      value: skipRate === null ? '-' : formatPercent(skipRate, locale),
      detail: gap(playsWithSkipData),
    },
    { label: t('facts.longestStreak', undefined, locale), value: unit('facts.daysUnit', longestStreakDays) },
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

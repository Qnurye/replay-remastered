import { t } from './index';
import type { Locale } from './messages';

interface ReleaseSummary {
  count: number;
  from: number | null;
  to: number | null;
  boundary?: { rank: number; isNew: boolean };
}

const releaseNouns: Partial<Record<Locale, [string, string]>> = {
  en: ['new release', 'new releases'],
  fr: ['nouveauté', 'nouveautés'],
  es: ['novedad', 'novedades'],
};

export function releaseSummary(locale: Locale, { count, from, to, boundary }: ReleaseSummary) {
  const hasRange = from !== null && to !== null && from < to;
  if (!count) return hasRange ? t('slide06.spanSummary', { from, to }, locale) : null;
  const nouns = releaseNouns[locale];
  const quantity = nouns ? `${count} ${nouns[count === 1 ? 0 : 1]}` : count;
  if (!boundary || !hasRange) return t('slide06.currentSummary', { count: quantity }, locale);
  const key = boundary.isNew ? 'slide06.firstNew' : 'slide06.firstEarlier';
  return t(key, { from, to, count: quantity, rank: boundary.rank }, locale);
}

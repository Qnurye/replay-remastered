import { t, type Locale } from './index';

export function formatRecordRank(locale: Locale, appleRank?: number) {
  return appleRank === undefined ? '' : t('poster.songRank', { rank: appleRank }, locale);
}

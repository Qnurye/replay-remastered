import {
  formatMonth,
  formatNumber,
  formatPercent,
  getLocale,
  getLocaleMeta,
  isZhLocale,
  LOCALE_LIST,
  quoteTitle,
  setLocale,
  subscribeLocale,
  t,
  type Locale,
  type MessageKey,
} from './index';

let active = $state<Locale>(getLocale());

subscribeLocale((next) => {
  active = next;
});

export const i18n = {
  get locale(): Locale {
    return active;
  },
  get meta() {
    return getLocaleMeta(active);
  },
  get locales() {
    return LOCALE_LIST;
  },
  get isZh() {
    return isZhLocale(active);
  },
  setLocale(next: Locale) {
    setLocale(next);
  },
  t(key: MessageKey, params?: Record<string, string | number>): string {
    return t(key, params, active);
  },
  number(value: number): string {
    return formatNumber(value, active);
  },
  percent(value: number): string {
    return formatPercent(value, active);
  },
  month(month: number): string {
    return formatMonth(month, active);
  },
  quote(title: string): string {
    return quoteTitle(title, active);
  },
};

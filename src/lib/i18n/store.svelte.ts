import { formatMonth, formatNumber, formatPercent, getLocale, setLocale, subscribeLocale, t, type Locale, type MessageKey } from './index';

let active = $state<Locale>(getLocale());

subscribeLocale((next) => {
  active = next;
});

export const i18n = {
  get locale(): Locale {
    return active;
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
};

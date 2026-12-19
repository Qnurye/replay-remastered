import { MESSAGES, type Locale, type MessageKey } from './messages';

export type { Locale, MessageKey };

const STORAGE_KEY = 'replay-rewritten:locale:v1';

export function detectLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'zh' || saved === 'en') return saved;
    } catch {}
    const lang = window.navigator?.language?.toLowerCase() ?? '';
    if (lang && !lang.startsWith('zh')) return 'en';
  }
  return 'zh';
}

let currentLocale: Locale = detectLocale();
const listeners = new Set<(locale: Locale) => void>();

export function getLocale(): Locale {
  return currentLocale;
}

function updateDocument(next: Locale) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
    document.title = MESSAGES[next]['app.title'];
  }
}

updateDocument(currentLocale);

export function setLocale(next: Locale): void {
  updateDocument(next);
  const changed = next !== currentLocale;
  currentLocale = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }
  if (!changed) return;
  for (const listener of listeners) listener(next);
}

export function subscribeLocale(listener: (locale: Locale) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function t(key: MessageKey, params?: Record<string, string | number>, locale: Locale = currentLocale): string {
  const template: string = MESSAGES[locale][key] ?? MESSAGES.zh[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`,
  );
}

export function formatNumber(value: number, locale: Locale = currentLocale): string {
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US').format(value);
}

export function formatPercent(value: number, locale: Locale = currentLocale): string {
  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    style: 'percent',
    maximumFractionDigits: 1,
  }).format(value);
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(month: number, locale: Locale = currentLocale): string {
  const index = Math.max(1, Math.min(12, Math.round(month)));
  return locale === 'zh' ? `${index} 月` : EN_MONTHS[index - 1];
}

const regions = new Map<Locale, Intl.DisplayNames>();

export function formatCountryName(code: string, locale: Locale = currentLocale): string {
  const region = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) return code;
  let names = regions.get(locale);
  if (!names) {
    names = new Intl.DisplayNames([locale === 'zh' ? 'zh-Hans' : 'en'], { type: 'region' });
    regions.set(locale, names);
  }
  return names.of(region) ?? region;
}

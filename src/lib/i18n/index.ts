import { importWithRetry } from '../asset-recovery';
import { fontFamilies } from '../styles/font-stacks';
import { chineseLocale } from './chinese';
import { LOCALE_LIST, STARTUP_MESSAGES, type ConnectionMessages, type Locale, type LocaleMeta, type MessageKey, type ReportMessages } from './messages';

export { LOCALE_LIST };
export type { Locale, LocaleMeta, MessageKey };

const reportLoaders: Record<Locale, () => Promise<{ default: ReportMessages }>> = {
  zh: () => import('./report/zh'),
  'zh-TW': () => import('./report/zh-TW'),
  en: () => import('./report/en'),
  ja: () => import('./report/ja'),
  ko: () => import('./report/ko'),
  fr: () => import('./report/fr'),
  es: () => import('./report/es'),
};

const reports: Partial<Record<Locale, ReportMessages>> = {};
let connections: ConnectionMessages | undefined;

export function registerConnectionMessages(messages: ConnectionMessages) {
  connections = messages;
}

export async function loadReportMessages(locale: Locale): Promise<ReportMessages> {
  const cached = reports[locale];
  if (cached) return cached;
  const { default: messages } = await importWithRetry(reportLoaders[locale]);
  reports[locale] = messages;
  return messages;
}

const STORAGE_KEY = 'replay-rewritten:locale:v1';
const VALID_LOCALES = new Set<string>(LOCALE_LIST.map((item) => item.value));
const LOCALE_META = new Map<Locale, LocaleMeta>(LOCALE_LIST.map((item) => [item.value, item]));

export function isLocale(value: string | null | undefined): value is Locale {
  return Boolean(value && VALID_LOCALES.has(value));
}

export function getLocaleMeta(locale: Locale = currentLocale): LocaleMeta {
  return LOCALE_META.get(locale) ?? LOCALE_LIST[0];
}

export function isZhLocale(locale: Locale = currentLocale): boolean {
  return locale === 'zh' || locale === 'zh-TW';
}

export function detectLocale(): Locale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isLocale(saved)) return saved;
    } catch {}
    const lang = (window.navigator?.language || window.navigator?.languages?.[0] || '').toLowerCase();
    const chinese = chineseLocale(lang);
    if (chinese) return chinese;
    if (lang.startsWith('ja')) return 'ja';
    if (lang.startsWith('ko')) return 'ko';
    if (lang.startsWith('fr')) return 'fr';
    if (lang.startsWith('es')) return 'es';
    if (lang) return 'en';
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
    document.documentElement.lang = getLocaleMeta(next).htmlLang;
    for (const [name, family] of Object.entries(fontFamilies(next))) {
      document.documentElement.style.setProperty(`--font-${name}`, family);
    }
    document.title = STARTUP_MESSAGES[next]['page.title'];
  }
}

if (typeof document !== 'undefined') {
  const traditional = fontFamilies('zh-TW', 'catalog');
  for (const name of ['body', 'ui', 'display', 'heavy', 'mono'] as const) {
    document.documentElement.style.setProperty(`--font-tc-${name}`, traditional[name]);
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
  const startup: Partial<Record<MessageKey, string>> = STARTUP_MESSAGES[locale];
  const report: Partial<Record<MessageKey, string>> | undefined = reports[locale];
  const connection: Partial<Record<MessageKey, string>> | undefined = connections?.[locale];
  const template = startup[key] ?? connection?.[key] ?? report?.[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`,
  );
}

export function formatNumber(value: number, locale: Locale = currentLocale): string {
  return new Intl.NumberFormat(getLocaleMeta(locale).intl).format(value);
}

export function formatPercent(value: number, locale: Locale = currentLocale, withUnit = true): string {
  const small = value > 0 && value < 0.001;
  const large = value < 1 && value > 0.999;
  const fraction = small ? 0.001 : large ? 0.999 : value;
  const number = new Intl.NumberFormat(getLocaleMeta(locale).intl, {
    style: withUnit ? 'percent' : 'decimal',
    maximumFractionDigits: 1,
  }).format(withUnit ? fraction : fraction * 100);
  return (small ? '<' : large ? '>' : '') + number;
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(month: number, locale: Locale = currentLocale): string {
  const index = Math.max(1, Math.min(12, Math.round(month)));
  if (locale === 'zh' || locale === 'zh-TW') return `${index} 月`;
  if (locale === 'ja') return `${index}月`;
  if (locale === 'ko') return `${index}월`;
  if (locale === 'en') return EN_MONTHS[index - 1];
  try {
    return new Intl.DateTimeFormat(getLocaleMeta(locale).intl, { month: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, index - 1, 1)),
    );
  } catch {
    return EN_MONTHS[index - 1];
  }
}

const regions = new Map<Locale, Intl.DisplayNames>();

export function formatCountryName(code: string, locale: Locale = currentLocale): string {
  const region = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(region)) return code;
  let names = regions.get(locale);
  if (!names) {
    const tag = locale === 'zh' ? 'zh-Hans' : locale === 'zh-TW' ? 'zh-Hant' : getLocaleMeta(locale).htmlLang;
    names = new Intl.DisplayNames([tag], { type: 'region' });
    regions.set(locale, names);
  }
  return names.of(region) ?? region;
}

export function quoteTitle(title: string, locale: Locale = currentLocale): string {
  return getLocaleMeta(locale).usesBookQuotes ? `《${title}》` : title;
}

import { genreLead, genreShift, peakHour, peakMonth } from '../listening-insights';
import { isListeningGenre } from '../listening-preference';
import type { GenreSeason, GenreSeasons, ListeningGenre, ListeningInsights, PortraitCue } from '../types';
import { formatMonth, getLocaleMeta, t } from './index';
import { genreLabels } from './listener-notes';
import type { Locale } from './messages';

const chineseClock = {
  zh: {
    numbers: ['十二', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十', '十一'],
    periods: ['半夜', '凌晨', '早上', '上午', '中午', '下午', '晚上'],
    unit: '点',
  },
  'zh-TW': {
    numbers: ['十二', '一', '兩', '三', '四', '五', '六', '七', '八', '九', '十', '十一'],
    periods: ['半夜', '凌晨', '早上', '上午', '中午', '下午', '晚上'],
    unit: '點',
  },
};

export function chinesePeriod(hour: number, locale: keyof typeof chineseClock) {
  const period = [1, 6, 9, 12, 13, 18, 24].findIndex(end => hour < end);
  return chineseClock[locale].periods[period];
}

function chineseHour(hour: number, locale: keyof typeof chineseClock) {
  const { numbers, unit } = chineseClock[locale];
  return `${chinesePeriod(hour, locale)}${numbers[hour % 12]}${unit}`;
}

function spanishHour(hour: number) {
  if (hour === 0) return 'a medianoche';
  if (hour === 12) return 'a mediodía';
  const twelve = hour % 12;
  const period = hour < 6 ? 'de la madrugada' : hour < 12 ? 'de la mañana' : hour < 21 ? 'de la tarde' : 'de la noche';
  return `${twelve === 1 ? 'a la' : 'a las'} ${twelve} ${period}`;
}

const hours: Record<Locale, (hour: number) => string> = {
  zh: hour => chineseHour(hour, 'zh'),
  'zh-TW': hour => chineseHour(hour, 'zh-TW'),
  en: hour => hour === 0 ? 'at midnight' : hour === 12 ? 'at noon' : `at ${hour % 12} ${hour < 12 ? 'a.m.' : 'p.m.'}`,
  ja: hour => hour === 12 ? '正午' : `${hour < 12 ? '午前' : '午後'}${hour % 12}時`,
  ko: hour => hour === 0 ? '자정' : hour === 12 ? '정오' : `${hour < 12 ? '오전' : '오후'} ${hour % 12}시`,
  fr: hour => hour === 0 ? 'à minuit' : hour === 12 ? 'à midi' : `à ${hour} h`,
  es: spanishHour,
};

export function hourPhrase(hour: number, locale: Locale) {
  return hours[locale](hour);
}

export function monthName(month: number, locale: Locale) {
  if (locale === 'zh' || locale === 'zh-TW' || locale === 'ja' || locale === 'ko') return formatMonth(month + 1, locale);
  return new Intl.DateTimeFormat(getLocaleMeta(locale).intl, { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2026, month, 1)));
}

const articled: Partial<Record<Locale, Record<ListeningGenre, string>>> = {
  fr: {
    blues: 'le blues', reggae: 'le reggae', latin: 'la musique latine', alternative: 'la musique alternative', soul: 'la soul',
    classical: 'le classique', jazz: 'le jazz', rock: 'le rock', metal: 'le métal', hipHop: 'le rap',
    electronic: 'l’électro', dance: 'la dance', pop: 'la pop', rnb: 'le R&B', folk: 'la folk',
    country: 'la country', soundtrack: 'la musique de film', ambient: 'l’ambient',
  },
  es: {
    blues: 'el blues', reggae: 'el reggae', latin: 'la música latina', alternative: 'la música alternativa', soul: 'el soul',
    classical: 'la música clásica', jazz: 'el jazz', rock: 'el rock', metal: 'el metal', hipHop: 'el rap',
    electronic: 'la electrónica', dance: 'el dance', pop: 'el pop', rnb: 'el R&B', folk: 'el folk',
    country: 'el country', soundtrack: 'la música de cine', ambient: 'el ambient',
  },
};

function capitalize(text: string, locale: Locale) {
  return locale === 'en' || locale === 'fr' || locale === 'es' ? text.charAt(0).toLocaleUpperCase(locale) + text.slice(1) : text;
}

export function genreLabel({ key, name }: GenreSeason, locale: Locale) {
  if (!isListeningGenre(key)) return name;
  const label = genreLabels[locale][key];
  return capitalize(locale === 'en' ? label.replace(/ music$/, '') : label, locale);
}

function genrePhrase({ key, name }: GenreSeason, locale: Locale) {
  if (!isListeningGenre(key)) return name;
  return articled[locale]?.[key] ?? genreLabels[locale][key];
}

export function pulseHeadline(month: number, locale: Locale) {
  return capitalize(t('pulse.peak', { month: monthName(month, locale) }, locale), locale);
}

export function clockHeadline(hour: number, locale: Locale) {
  return capitalize(t('clock.peak', { hour: hourPhrase(hour, locale) }, locale), locale);
}

export function seasonsHeadline(bands: GenreSeasons, locale: Locale) {
  const shift = genreShift(bands);
  if (shift) {
    return capitalize(t('seasons.shift', {
      month: monthName(shift.month, locale), from: genrePhrase(shift.from, locale), to: genrePhrase(shift.to, locale),
    }, locale), locale);
  }
  const lead = genreLead(bands);
  if (!lead) return t('chapter.genre-seasons', undefined, locale);
  return capitalize(t(lead.allYear ? 'seasons.steady' : 'seasons.mostly', { genre: genrePhrase(lead.genre, locale) }, locale), locale);
}

export function listeningChapters(locale: Locale, insights?: ListeningInsights, bands?: GenreSeasons) {
  const cue = (line: string): PortraitCue => ({ line, proof: null, ranks: [], reveal: null });
  return {
    'genre-seasons': () => cue(bands ? seasonsHeadline(bands, locale) : t('chapter.genre-seasons', undefined, locale)),
    'year-pulse': () => {
      const month = insights && peakMonth(insights);
      return cue(month == null ? t('pulse.monthlyTitle', undefined, locale) : pulseHeadline(month, locale));
    },
    'listening-clock': () => {
      const hour = insights && peakHour(insights);
      return cue(hour == null ? t('chapter.listening-clock', undefined, locale) : clockHeadline(hour, locale));
    },
  };
}

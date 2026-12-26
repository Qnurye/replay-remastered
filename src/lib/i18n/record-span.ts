import type { Locale } from './messages';

type SpanFormatter = (yearA: number, yearB: number, gap: number) => string;

const APART: Record<Locale, SpanFormatter> = {
  zh: (yearA, yearB, gap) => `A 面 ${yearA} 年与 B 面 ${yearB} 年相隔 ${gap} 年`,
  'zh-TW': (yearA, yearB, gap) => `A 面 ${yearA} 年與 B 面 ${yearB} 年相隔 ${gap} 年`,
  en: (yearA, yearB, gap) => `Side A (${yearA}) and Side B (${yearB}) are ${gap} ${gap === 1 ? 'year' : 'years'} apart`,
  ja: (yearA, yearB, gap) => `A面（${yearA}年）と B面（${yearB}年）は ${gap} 年差`,
  ko: (yearA, yearB, gap) => `A면(${yearA}년)과 B면(${yearB}년)은 ${gap}년 차이`,
  fr: (yearA, yearB, gap) => `Face A (${yearA}) et Face B (${yearB}) : ${gap} ${gap === 1 ? 'an' : 'ans'} d’écart`,
  es: (yearA, yearB, gap) => `Cara A (${yearA}) y Cara B (${yearB}): ${gap} ${gap === 1 ? 'año' : 'años'} de diferencia`,
};

const SAME_YEAR: Record<Locale, (year: number) => string> = {
  zh: (year) => `A 面与 B 面均发行于 ${year} 年`,
  'zh-TW': (year) => `A 面與 B 面均發行於 ${year} 年`,
  en: (year) => `Both Side A and Side B come from ${year}`,
  ja: (year) => `A面も B面も ${year} 年のリリース`,
  ko: (year) => `A면과 B면 모두 ${year}년 발매`,
  fr: (year) => `Face A et Face B sont toutes deux de ${year}`,
  es: (year) => `Tanto la Cara A como la Cara B son de ${year}`,
};

export function formatRecordSpan(locale: Locale, yearA: number, yearB: number, gap: number): string {
  return gap > 0 ? APART[locale](yearA, yearB, gap) : SAME_YEAR[locale](yearA);
}

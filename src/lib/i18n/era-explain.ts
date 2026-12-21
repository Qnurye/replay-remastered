import type { Locale } from './messages';

export type EraFace = 'a' | 'b';
export type EraOrigin = 'composition' | 'release';

interface EraExplain {
  mostPlayed: (title: string, year: number) => string;
  released: (title: string, year: number) => string;
  composed: (title: string, year: number) => string;
}

const guillemets = (title: string) => `«\u202f${title}\u202f»`;

const explain: Record<Locale, EraExplain> = {
  zh: {
    mostPlayed: (title, year) => `其中听得最多的是来自 ${year} 年的《${title}》`,
    released: (title, year) => `其中最能代表你音乐年龄的是来自 ${year} 年的《${title}》`,
    composed: (title, year) => `其中最能代表你音乐年龄的是来自 ${year} 年的《${title}》`,
  },
  'zh-TW': {
    mostPlayed: (title, year) => `其中聽得最多的是來自 ${year} 年的《${title}》`,
    released: (title, year) => `其中最能代表你音樂年齡的是來自 ${year} 年的《${title}》`,
    composed: (title, year) => `其中最能代表你音樂年齡的是來自 ${year} 年的《${title}》`,
  },
  en: {
    mostPlayed: (title, year) => `Your most played track is “${title}” from ${year}.`,
    released: (title, year) => `The closest match for your listening age is “${title}” from ${year}.`,
    composed: (title, year) => `The closest match for your listening age is “${title}” from ${year}.`,
  },
  ja: {
    mostPlayed: (title, year) => `いちばん聴いたのは${year}年の「${title}」`,
    released: (title, year) => `あなたの音楽年齢にいちばん近いのは${year}年の「${title}」`,
    composed: (title, year) => `あなたの音楽年齢にいちばん近いのは${year}年の「${title}」`,
  },
  ko: {
    mostPlayed: (title, year) => `가장 많이 들은 곡은 ${year}년의 ‘${title}’`,
    released: (title, year) => `음악 나이와 가장 잘 맞는 곡은 ${year}년의 ‘${title}’`,
    composed: (title, year) => `음악 나이와 가장 잘 맞는 곡은 ${year}년의 ‘${title}’`,
  },
  fr: {
    mostPlayed: (title, year) => `Votre titre le plus écouté est ${guillemets(title)} (${year}).`,
    released: (title, year) => `Le titre qui correspond le mieux à votre âge musical est ${guillemets(title)} (${year}).`,
    composed: (title, year) => `Le titre qui correspond le mieux à votre âge musical est ${guillemets(title)} (${year}).`,
  },
  es: {
    mostPlayed: (title, year) => `Tu canción más escuchada es «${title}», de ${year}.`,
    released: (title, year) => `La canción que mejor refleja tu edad musical es «${title}», de ${year}.`,
    composed: (title, year) => `La canción que mejor refleja tu edad musical es «${title}», de ${year}.`,
  },
};

export function eraExplain(locale: Locale, face: EraFace, origin: EraOrigin, title: string, year: number): string {
  const copy = explain[locale];
  if (face === 'a') return copy.mostPlayed(title, year);
  return origin === 'composition' ? copy.composed(title, year) : copy.released(title, year);
}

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
    mostPlayed: (title, year) => `其中最常听的是《${title}》，${year} 年`,
    released: (title, year) => `其中《${title}》发行于 ${year} 年，最能代表你的音乐年龄`,
    composed: (title, year) => `其中《${title}》创作于 ${year} 年，最能代表你的音乐年龄`,
  },
  'zh-TW': {
    mostPlayed: (title, year) => `其中最常聽的是《${title}》，${year} 年`,
    released: (title, year) => `其中《${title}》發行於 ${year} 年，最能代表你的音樂年齡`,
    composed: (title, year) => `其中《${title}》創作於 ${year} 年，最能代表你的音樂年齡`,
  },
  en: {
    mostPlayed: (title, year) => `Your most played track is “${title}” from ${year}.`,
    released: (title, year) => `“${title}” came out in ${year} and sits closest to your listening age.`,
    composed: (title, year) => `“${title}” was written in ${year} and sits closest to your listening age.`,
  },
  ja: {
    mostPlayed: (title, year) => `いちばん聴いたのは${year}年の「${title}」`,
    released: (title, year) => `${year}年リリースの「${title}」が、あなたの音楽年齢にいちばん近い曲`,
    composed: (title, year) => `${year}年に書かれた「${title}」が、あなたの音楽年齢にいちばん近い曲`,
  },
  ko: {
    mostPlayed: (title, year) => `가장 많이 들은 곡은 ${year}년의 ‘${title}’`,
    released: (title, year) => `${year}년에 나온 ‘${title}’, 음악 나이에 가장 가까운 곡이에요`,
    composed: (title, year) => `${year}년에 쓰인 ‘${title}’, 음악 나이에 가장 가까운 곡이에요`,
  },
  fr: {
    mostPlayed: (title, year) => `Ton titre le plus écouté\u00a0: ${guillemets(title)}, sorti en ${year}.`,
    released: (title, year) => `${guillemets(title)}, sorti en ${year}, est le plus proche de ton âge musical.`,
    composed: (title, year) => `${guillemets(title)}, écrit en ${year}, est le plus proche de ton âge musical.`,
  },
  es: {
    mostPlayed: (title, year) => `Tu canción más escuchada es «${title}», de ${year}.`,
    released: (title, year) => `«${title}», de ${year}, es la que más se acerca a tu edad musical.`,
    composed: (title, year) => `«${title}», compuesta en ${year}, es la que más se acerca a tu edad musical.`,
  },
};

export function eraExplain(locale: Locale, face: EraFace, origin: EraOrigin, title: string, year: number): string {
  const copy = explain[locale];
  if (face === 'a') return copy.mostPlayed(title, year);
  return origin === 'composition' ? copy.composed(title, year) : copy.released(title, year);
}

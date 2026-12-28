import { formatNumber } from './index';
import type { Locale } from './messages';

export type CreditDetail = 'tracks' | 'performers';

export interface CreditPhrase {
  text: string;
  detail?: CreditDetail;
}

interface CreditCopy {
  tracks: (count: string, one: boolean) => string;
  performers: (count: string, one: boolean) => string;
  full: (one: boolean) => string;
  empty: string;
}

const copy: Record<Locale, CreditCopy> = {
  zh: {
    tracks: n => `${n} 首作品`,
    performers: n => `${n} 组演奏者`,
    full: () => '由 {performers}演绎的 {tracks}',
    empty: '暂无作品',
  },
  'zh-TW': {
    tracks: n => `${n} 首作品`,
    performers: n => `${n} 組演奏者`,
    full: () => '由 {performers}演繹的 {tracks}',
    empty: '暫無作品',
  },
  en: {
    tracks: (n, one) => `${n} ${one ? 'track' : 'tracks'}`,
    performers: (n, one) => `${n} ${one ? 'artist' : 'artists'}`,
    full: () => '{tracks} performed by {performers}',
    empty: 'No tracks',
  },
  ja: {
    tracks: n => `${n} 曲`,
    performers: n => `${n} 組`,
    full: () => '{performers}が演奏した {tracks}',
    empty: '曲なし',
  },
  ko: {
    tracks: n => `${n}곡`,
    performers: n => `연주자 ${n}팀`,
    full: () => '{performers}이 연주한 {tracks}',
    empty: '곡 없음',
  },
  fr: {
    tracks: (n, one) => `${n} ${one ? 'titre' : 'titres'}`,
    performers: (n, one) => `${n} ${one ? 'artiste' : 'artistes'}`,
    full: one => `{tracks} ${one ? 'interprété' : 'interprétés'} par {performers}`,
    empty: 'Aucun titre',
  },
  es: {
    tracks: (n, one) => `${n} ${one ? 'tema' : 'temas'}`,
    performers: (n, one) => `${n} ${one ? 'artista' : 'artistas'}`,
    full: one => `{tracks} ${one ? 'interpretado' : 'interpretados'} por {performers}`,
    empty: 'Ningún tema',
  },
};

export function creditPhrases(tracks: number, performers: number, locale: Locale): CreditPhrase[] {
  const { full, empty, ...labels } = copy[locale];
  if (tracks < 1) return [{ text: empty }];
  const counts = { tracks, performers };
  const sentence = performers < 1 ? '{tracks}' : full(tracks === 1);
  return sentence.split(/\{(tracks|performers)\}/).flatMap((text, index): CreditPhrase[] => {
    if (index % 2 === 0) return text ? [{ text }] : [];
    const detail = text as CreditDetail;
    return [{ text: labels[detail](formatNumber(counts[detail], locale), counts[detail] === 1), detail }];
  });
}

export function creditLine(tracks: number, performers: number, locale: Locale): string {
  return creditPhrases(tracks, performers, locale).map(({ text }) => text).join('');
}

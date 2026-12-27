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
  solo: string;
  empty: string;
}

const copy: Record<Locale, CreditCopy> = {
  zh: {
    tracks: n => `${n} 首作品`,
    performers: n => `${n} 组演奏者`,
    full: () => '榜上有 {tracks}，由 {performers}演绎。',
    solo: '榜上有 {tracks}。',
    empty: '榜上暂无作品。',
  },
  'zh-TW': {
    tracks: n => `${n} 首作品`,
    performers: n => `${n} 組演奏者`,
    full: () => '榜上有 {tracks}，由 {performers}演繹。',
    solo: '榜上有 {tracks}。',
    empty: '榜上暫無作品。',
  },
  en: {
    tracks: (n, one) => `${n} ${one ? 'track' : 'tracks'}`,
    performers: (n, one) => `${n} ${one ? 'artist' : 'artists'}`,
    full: () => '{tracks} on your chart, performed by {performers}.',
    solo: '{tracks} on your chart.',
    empty: 'No tracks on your chart.',
  },
  ja: {
    tracks: n => `${n} 曲`,
    performers: n => `${n} 組`,
    full: () => 'チャートに {tracks}、演奏は {performers}。',
    solo: 'チャートに {tracks}。',
    empty: 'チャートイン曲なし。',
  },
  ko: {
    tracks: n => `${n}곡`,
    performers: n => `연주자 ${n}팀`,
    full: () => '차트에 오른 {tracks}, {performers}의 연주.',
    solo: '차트에 오른 {tracks}.',
    empty: '차트에 오른 곡 없음.',
  },
  fr: {
    tracks: (n, one) => `${n} ${one ? 'titre' : 'titres'}`,
    performers: (n, one) => `${n} ${one ? 'artiste' : 'artistes'}`,
    full: one => `{tracks} au classement, ${one ? 'interprété' : 'interprétés'} par {performers}.`,
    solo: '{tracks} au classement.',
    empty: 'Aucun titre au classement.',
  },
  es: {
    tracks: (n, one) => `${n} ${one ? 'tema' : 'temas'}`,
    performers: (n, one) => `${n} ${one ? 'artista' : 'artistas'}`,
    full: one => `{tracks} en tu lista, ${one ? 'interpretado' : 'interpretados'} por {performers}.`,
    solo: '{tracks} en tu lista.',
    empty: 'Ningún tema en tu lista.',
  },
};

export function creditPhrases(tracks: number, performers: number, locale: Locale): CreditPhrase[] {
  const { full, solo, empty, ...labels } = copy[locale];
  if (tracks < 1) return [{ text: empty }];
  const counts = { tracks, performers };
  const sentence = performers < 1 ? solo : full(tracks === 1);
  return sentence.split(/\{(tracks|performers)\}/).flatMap((text, index): CreditPhrase[] => {
    if (index % 2 === 0) return text ? [{ text }] : [];
    const detail = text as CreditDetail;
    return [{ text: labels[detail](formatNumber(counts[detail], locale), counts[detail] === 1), detail }];
  });
}

export function creditLine(tracks: number, performers: number, locale: Locale): string {
  return creditPhrases(tracks, performers, locale).map(({ text }) => text).join('');
}

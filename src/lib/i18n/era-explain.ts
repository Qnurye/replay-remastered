import { finishSentence } from '../copy/display-text';
import type { Locale } from './messages';

export type EraFace = 'a' | 'b';

const explain: Record<Locale, Record<EraFace, string>> = {
  zh: { a: '听得最多的一首', b: '最能代表你音乐年龄的一首' },
  'zh-TW': { a: '聽得最多的一首', b: '最能代表你音樂年齡的一首' },
  en: { a: 'Your most played track', b: 'The closest match for your listening age' },
  ja: { a: 'いちばん聴いた曲', b: 'あなたの音楽年齢にいちばん近い曲' },
  ko: { a: '가장 많이 들은 곡', b: '음악 나이와 가장 잘 맞는 곡' },
  fr: { a: 'Votre titre le plus écouté', b: 'Le titre qui correspond le mieux à votre âge musical' },
  es: { a: 'Tu canción más escuchada', b: 'La canción que mejor refleja tu edad musical' },
};

const guillemets = (title: string) => `«\u202f${title}\u202f»`;

export function eraExplain(locale: Locale, face: EraFace) {
  return explain[locale][face];
}

interface EraHighlight {
  role: 'top' | 'representative' | 'rank' | 'year';
  title: string;
  artist: string;
  year: number;
  rank: number;
  origin: 'release' | 'composition' | 'recording-title';
}

export function eraPosterLine(locale: Locale, { role, title, artist, year, rank, origin }: EraHighlight) {
  const date = year > 0 ? ` (${year})` : '';
  switch (locale) {
    case 'zh':
    case 'zh-TW': {
      const traditional = locale === 'zh-TW';
      const credit = artist.replace(/^[\p{Script=Latin}\d]/u, ' $&').replace(/[\p{Script=Latin}\d]$/u, '$& ');
      const track = `${credit ? credit + '的' : ''}《${title}》`;
      const lead = {
        top: '播放最多的是',
        representative: traditional ? '最能代表你音樂年齡的是' : '最能代表你音乐年龄的是',
        rank: traditional ? `年度單曲榜第 ${rank} 名是` : `年度单曲榜第 ${rank} 名是`,
        year: traditional ? `${year} 年的歌裡，你聽得最多的是` : `${year} 年的歌里，你听得最多的是`,
      }[role];
      if (year <= 0 || role === 'year') return `${lead}${track}。`;
      if (origin === 'composition') return `${lead}${track}，${traditional ? '作品寫於' : '作品写于'} ${year} 年。`;
      const verb = origin === 'recording-title' ? (traditional ? '錄製' : '录制') : (traditional ? '發行' : '发行');
      return `${lead}${credit}在 ${year} 年${verb}的《${title}》。`;
    }
    case 'en': {
      const lead = {
        top: 'Your most played song was', representative: 'Your listening age sounds like',
        rank: `Your #${rank} song was`, year: `Your most played song from ${year} was`,
      }[role];
      return finishSentence(`${lead} “${title}”${artist ? ' by ' + artist : ''}${role === 'year' ? '' : date}`);
    }
    case 'ja': {
      const lead = {
        top: 'いちばん聴いたのは', representative: '音楽年齢にいちばん近いのは',
        rank: `年間${rank}位は`, year: `${year}年の曲でいちばん聴いたのは`,
      }[role];
      return `${lead}${artist ? artist + 'の' : ''}「${title}」${role === 'year' ? '' : date}。`;
    }
    case 'ko': {
      const lead = {
        top: '가장 많이 들은 곡은', representative: '음악 나이와 가장 잘 맞는 곡은',
        rank: `연간 ${rank}위는`, year: `${year}년 곡 중 가장 많이 들은 곡은`,
      }[role];
      return `${lead} ${artist ? artist + '의 ' : ''}‘${title}’${role === 'year' ? '' : date}입니다.`;
    }
    case 'fr': {
      const lead = {
        top: 'Votre titre le plus écouté est', representative: 'Le titre qui reflète votre âge musical est',
        rank: `Votre numéro ${rank} est`, year: `Votre titre le plus écouté parmi les sorties de ${year} est`,
      }[role];
      return finishSentence(`${lead} ${guillemets(title)}${artist ? ' de ' + artist : ''}${role === 'year' ? '' : date}`);
    }
    case 'es': {
      const lead = {
        top: 'Tu canción más escuchada fue', representative: 'La canción que refleja tu edad musical es',
        rank: `Tu número ${rank} fue`, year: `La canción de ${year} que más escuchaste fue`,
      }[role];
      return finishSentence(`${lead} «${title}»${artist ? ' de ' + artist : ''}${role === 'year' ? '' : date}`);
    }
  }
}

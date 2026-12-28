import { canonical, hasSongTitle, validDuration } from '../catalog-name';
import { catalogLabel } from '../copy/display-text';
import { clock } from '../report-tracks';
import type { RankedSong } from '../types';
import { formatNumber, type Locale } from './index';

interface ComparisonCopy {
  length: (seconds: number) => string;
  line: (longest: string, length: string, count: string, shortest: string) => DurationComparison;
}

export type DurationComparison = readonly [
  longest: string,
  verb: string,
  length: string,
  lead: string,
  shortest: string,
  plays: string,
  ending: string,
];

const LAST_WORD = /(?:^[^\p{L}\p{N}]*)?(?:[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{1,2}|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+)[^\p{L}\p{N}]*$/u;

function spelledLength([hour, minute, second]: readonly string[], separator: string, wholeMinute = minute) {
  return (total: number) => {
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total % 3600 / 60);
    const seconds = total % 60;
    return [
      hours && `${hours}${hour}`,
      minutes && `${minutes}${hours || seconds ? minute : wholeMinute}`,
      seconds && `${seconds}${second}`,
    ].filter(Boolean).join(separator);
  };
}

const copy: Record<Locale, ComparisonCopy> = {
  zh: {
    length: spelledLength(['\u00a0小时', '\u00a0分', '\u00a0秒'], '\u00a0', '\u00a0分钟'),
    line: (longest, length, count, shortest) => [`《${longest}》`, '', `${length}，`, '可以循环', `《${shortest}》`, `${count}\u00a0次。`, ''],
  },
  'zh-TW': {
    length: spelledLength(['\u00a0小時', '\u00a0分', '\u00a0秒'], '\u00a0', '\u00a0分鐘'),
    line: (longest, length, count, shortest) => [`《${longest}》`, '', `${length}，`, '可以循環', `《${shortest}》`, `${count}\u00a0次。`, ''],
  },
  en: {
    length: clock,
    line: (longest, length, count, shortest) => [`“${longest}”`, ' runs ', `${length},`, ' long enough to play ', `“${shortest}”`, ` ${count} times.`, ''],
  },
  ja: {
    length: spelledLength(['時間', '分', '秒'], ''),
    line: (longest, length, count, shortest) => [`「${longest}」`, 'は', `${length}、`, '', `「${shortest}」`, `を${count}回`, '聴ける長さ。'],
  },
  ko: {
    length: spelledLength(['시간', '분', '초'], '\u00a0'),
    line: (longest, length, count, shortest) => [`‘${longest}’`, ' ', `${length},`, ' ', `‘${shortest}’`, ` ${count}번`, ' 들을 수 있는 시간.'],
  },
  fr: {
    length: clock,
    line: (longest, length, count, shortest) => [`«\u202f${longest}\u202f»`, ' dure ', `${length},`, ' de quoi écouter ', `«\u202f${shortest}\u202f»`, ` ${count} fois.`, ''],
  },
  es: {
    length: clock,
    line: (longest, length, count, shortest) => [`«${longest}»`, ' dura ', `${length},`, ' suficiente para escuchar ', `«${shortest}»`, ` ${count} veces.`, ''],
  },
};

export function durationComparison(longest: RankedSong, shortest: RankedSong, locale: Locale): DurationComparison | null {
  if (![longest, shortest].every(song => hasSongTitle(song) && validDuration(song))) return null;
  const [longestName, shortestName] = [longest, shortest].map(song => catalogLabel(song.name).trim());
  if (longest.id === shortest.id || canonical(longestName) === canonical(shortestName)) return null;
  const plays = Math.floor(longest.durationInMillis / shortest.durationInMillis);
  if (plays < 2) return null;
  const { length, line } = copy[locale];
  const spelled = length(Math.max(1, Math.round(longest.durationInMillis / 1000)));
  const [open, verb, runs, lead, quoted, repeats, ending] = line(
    longestName,
    (longest.estimatedDuration ? '≈' : '') + spelled,
    (longest.estimatedDuration || shortest.estimatedDuration ? '≈' : '') + formatNumber(plays, locale),
    shortestName,
  );
  const lastWord = quoted.search(LAST_WORD);
  return [open, verb, runs, lead, quoted.slice(0, lastWord), quoted.slice(lastWord) + repeats, ending];
}

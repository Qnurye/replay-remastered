import type { Locale } from './messages';
import { chinesePeriod } from './listening-copy';

interface ClockLabels {
  keyboard: string;
  empty: string;
  unknown: string;
  songs: string;
  day: string;
  midnight?: string;
  between?: string;
  nextDay?: string;
}

export const clockLabels = {
  zh: {
    keyboard: '方向键选小时，按住 Shift 扩选时段',
    empty: '这个时段没有收听记录',
    unknown: '这个时段的记录里没有足够的歌曲信息',
    songs: '这个时段听得最久的歌',
    day: '全天',
    midnight: '午夜',
    between: '至',
  },
  'zh-TW': {
    keyboard: '方向鍵選小時，按住 Shift 擴大選取範圍',
    empty: '這個時段沒有聆聽紀錄',
    unknown: '這個時段的紀錄裡沒有足夠的歌曲資訊',
    songs: '這個時段聽得最久的歌',
    day: '全天',
    midnight: '午夜',
    between: '至',
  },
  en: {
    keyboard: 'Use arrow keys to pick an hour. Hold Shift to extend.',
    empty: 'No listening recorded at this time',
    unknown: 'Too little track information for this time range',
    songs: 'Songs you spent the most time with',
    day: 'All day',
    midnight: 'midnight',
  },
  ja: {
    keyboard: '矢印キーで時刻を選択、Shift キーを押しながら範囲を指定',
    empty: 'この時間帯の再生記録はありません',
    unknown: 'この時間帯は曲の情報が不足しています',
    songs: 'この時間帯に長く聴いた曲',
    day: '終日',
    between: '〜',
    nextDay: '時〜翌',
  },
  ko: {
    keyboard: '방향키로 시간을 선택하고 Shift 키로 범위를 넓히세요',
    empty: '이 시간대에는 재생 기록이 없어요',
    unknown: '이 시간대에는 곡 정보가 부족해요',
    songs: '이 시간대에 가장 오래 들은 곡',
    day: '하루 종일',
    midnight: '자정',
  },
  fr: {
    keyboard: 'Flèches pour choisir une heure, Maj pour étendre la sélection',
    empty: 'Aucune écoute enregistrée à cette heure',
    unknown: 'Trop peu d’informations sur les titres de cette plage horaire',
    songs: 'Titres écoutés le plus longtemps',
    day: 'Journée',
  },
  es: {
    keyboard: 'Elige la hora con las flechas y amplía el intervalo con Mayús.',
    empty: 'No hay escuchas registradas en este horario',
    unknown: 'Faltan datos de las canciones de este horario',
    songs: 'Canciones que escuchaste durante más tiempo',
    day: 'Todo el día',
  },
} satisfies Record<Locale, ClockLabels>;

export function clockRangeLabel(hours: readonly number[], locale: Locale) {
  if (hours.length === 24) return clockLabels[locale].day;
  const start = hours[0];
  const end = (hours.at(-1)! + 1) % 24;
  const from = start % 12 || 12;
  const to = end % 12 || 12;
  const sameHalf = start < end && (start < 12) === (end < 12);
  if (locale === 'zh' || locale === 'zh-TW') {
    const { midnight, between } = clockLabels[locale];
    const unit = locale === 'zh' ? '点' : '點';
    const a = chinesePeriod(start, locale);
    const b = chinesePeriod(end, locale);
    if (sameHalf && a === b) return `${a} ${from} ${between} ${to} ${unit}`;
    const left = start ? `${a}${from}${unit}` : midnight;
    const right = end ? `${b}${to}${unit}` : midnight;
    return `${left}${between}${right}`;
  }
  if (locale === 'en') {
    const { midnight } = clockLabels.en;
    const period = end < 12 ? 'AM' : 'PM';
    const left = start ? `${from} ${start < 12 ? 'AM' : 'PM'}` : midnight;
    if (sameHalf && start) return `${from}–${to} ${period}`;
    return `${left}–${end ? `${to} ${period}` : midnight}`;
  }
  if (locale === 'ja') {
    const { between, nextDay } = clockLabels.ja;
    return `${start}${end && end < start ? nextDay : between}${end || 24}時`;
  }
  if (locale === 'ko') {
    if (sameHalf && start) return `${start < 12 ? '오전' : '오후'} ${from}~${to}시`;
    const { midnight } = clockLabels.ko;
    const hour = (h: number) => h ? `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시` : midnight;
    return `${hour(start)}~${hour(end)}`;
  }
  return `${start}–${end || 24} h`;
}

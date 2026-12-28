import type { Locale } from './messages';
import { chinesePeriod } from './listening-copy';

interface ClockLabels {
  start: string;
  end: string;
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
    start: '开始时间',
    end: '结束时间',
    empty: '这个时段没有收听记录',
    unknown: '这个时段的记录里没有足够的歌曲信息',
    songs: '该时段最常听',
    day: '全天',
    midnight: '午夜',
    between: '至',
  },
  'zh-TW': {
    start: '開始時間',
    end: '結束時間',
    empty: '這個時段沒有聆聽紀錄',
    unknown: '這個時段的紀錄裡沒有足夠的歌曲資訊',
    songs: '該時段最常聽',
    day: '全天',
    midnight: '午夜',
    between: '至',
  },
  en: {
    start: 'Start time',
    end: 'End time',
    empty: 'No listening recorded at this time',
    unknown: 'Too little track information for this time range',
    songs: 'Top songs by listening time',
    day: 'All day',
    midnight: 'midnight',
  },
  ja: {
    start: '開始時刻',
    end: '終了時刻',
    empty: 'この時間帯の再生記録はありません',
    unknown: 'この時間帯は曲の情報が不足しています',
    songs: 'この時間帯によく聴いた曲',
    day: '終日',
    between: '〜',
    nextDay: '時〜翌',
  },
  ko: {
    start: '시작 시각',
    end: '종료 시각',
    empty: '이 시간대에는 재생 기록이 없어요',
    unknown: '이 시간대에는 곡 정보가 부족해요',
    songs: '이 시간대에 가장 많이 들은 곡',
    day: '하루 종일',
    midnight: '자정',
  },
  fr: {
    start: 'Heure de début',
    end: 'Heure de fin',
    empty: 'Aucune écoute enregistrée à cette heure',
    unknown: 'Trop peu d’informations sur les titres de cette plage horaire',
    songs: 'Les plus écoutés sur cette plage horaire',
    day: 'Journée',
  },
  es: {
    start: 'Hora de inicio',
    end: 'Hora de fin',
    empty: 'No hay escuchas registradas en este horario',
    unknown: 'Faltan datos de las canciones de este horario',
    songs: 'Lo más escuchado en este horario',
    day: 'Todo el día',
  },
} satisfies Record<Locale, ClockLabels>;

export function clockHourLabel(hour: number, locale: Locale) {
  const twelve = hour % 12 || 12;
  if (locale === 'zh' || locale === 'zh-TW') {
    return hour ? `${chinesePeriod(hour, locale)}${twelve}${locale === 'zh' ? '点' : '點'}` : clockLabels[locale].midnight;
  }
  if (locale === 'en') return hour ? `${twelve} ${hour < 12 ? 'AM' : 'PM'}` : clockLabels.en.midnight;
  if (locale === 'ko') return hour ? `${hour < 12 ? '오전' : '오후'} ${twelve}시` : clockLabels.ko.midnight;
  return locale === 'ja' ? `${hour}時` : `${hour} h`;
}

export function clockRangeLabel(hours: readonly number[], locale: Locale) {
  if (hours.length === 24) return clockLabels[locale].day;
  const start = hours[0];
  const end = (hours.at(-1)! + 1) % 24;
  const from = start % 12 || 12;
  const to = end % 12 || 12;
  const sameHalf = start < end && (start < 12) === (end < 12);
  if (locale === 'zh' || locale === 'zh-TW') {
    const { between } = clockLabels[locale];
    const unit = locale === 'zh' ? '点' : '點';
    const a = chinesePeriod(start, locale);
    const b = chinesePeriod(end, locale);
    if (sameHalf && a === b) return `${a} ${from} ${between} ${to} ${unit}`;
    return `${clockHourLabel(start, locale)}${between}${clockHourLabel(end, locale)}`;
  }
  if (locale === 'en') {
    if (sameHalf && start) return `${from}–${to} ${end < 12 ? 'AM' : 'PM'}`;
    return `${clockHourLabel(start, locale)}–${clockHourLabel(end, locale)}`;
  }
  if (locale === 'ja') {
    const { between, nextDay } = clockLabels.ja;
    return `${start}${end && end < start ? nextDay : between}${end || 24}時`;
  }
  if (locale === 'ko') {
    if (sameHalf && start) return `${start < 12 ? '오전' : '오후'} ${from}~${to}시`;
    return `${clockHourLabel(start, locale)}~${clockHourLabel(end, locale)}`;
  }
  return `${start}–${end || 24} h`;
}

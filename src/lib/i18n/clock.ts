import type { Locale } from './messages';

interface ClockLabels {
  hint: string;
  keyboard: string;
  empty: string;
  unknown: string;
  songs: string;
  day: string;
}

export const clockLabels = {
  zh: {
    hint: '当地时间 · 轻点选一小时，沿表盘拖选时段',
    keyboard: '方向键选小时，按住 Shift 扩选时段',
    empty: '这个时段没有收听记录',
    unknown: '这个时段的记录里没有足够的歌曲信息',
    songs: '这个时段听得最久的歌',
    day: '全天',
  },
  'zh-TW': {
    hint: '當地時間 · 輕點選一小時，沿錶盤拖曳選擇時段',
    keyboard: '方向鍵選小時，按住 Shift 擴大選取範圍',
    empty: '這個時段沒有聆聽紀錄',
    unknown: '這個時段的紀錄裡沒有足夠的歌曲資訊',
    songs: '這個時段聽得最久的歌',
    day: '全天',
  },
  en: {
    hint: 'Local time · Tap an hour or drag around the dial',
    keyboard: 'Use arrow keys to pick an hour. Hold Shift to extend.',
    empty: 'No listening recorded at this time',
    unknown: 'Too little track information for this time range',
    songs: 'Songs you spent the most time with',
    day: 'All day',
  },
  ja: {
    hint: '現地時刻 · タップで選択、ドラッグで範囲指定',
    keyboard: '矢印キーで時刻を選択、Shift キーを押しながら範囲を指定',
    empty: 'この時間帯の再生記録はありません',
    unknown: 'この時間帯は曲の情報が不足しています',
    songs: 'この時間帯に長く聴いた曲',
    day: '終日',
  },
  ko: {
    hint: '현지 시각 · 탭하거나 시계판을 따라 드래그하세요',
    keyboard: '방향키로 시간을 선택하고 Shift 키로 범위를 넓히세요',
    empty: '이 시간대에는 재생 기록이 없어요',
    unknown: '이 시간대에는 곡 정보가 부족해요',
    songs: '이 시간대에 가장 오래 들은 곡',
    day: '하루 종일',
  },
  fr: {
    hint: 'Heure locale · Touchez une heure ou glissez sur le cadran',
    keyboard: 'Flèches pour choisir une heure, Maj pour étendre la sélection',
    empty: 'Aucune écoute enregistrée à cette heure',
    unknown: 'Trop peu d’informations sur les titres de cette plage horaire',
    songs: 'Titres écoutés le plus longtemps',
    day: 'Journée',
  },
  es: {
    hint: 'Hora local · Toca una hora o desliza por la esfera',
    keyboard: 'Elige la hora con las flechas y amplía el intervalo con Mayús.',
    empty: 'No hay escuchas registradas en este horario',
    unknown: 'Faltan datos de las canciones de este horario',
    songs: 'Canciones que escuchaste durante más tiempo',
    day: 'Todo el día',
  },
} satisfies Record<Locale, ClockLabels>;

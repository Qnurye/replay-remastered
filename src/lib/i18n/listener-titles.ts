import type { Locale } from './messages';
import type { Portrait, PortraitArchetypeKey } from '../types';

export const listenerTitles = {
  zh: {
    'album-archival-loyal': '旧唱片的长期租客',
    'album-archival-open': '旧唱片寻宝人',
    'album-balanced-loyal': '熟人唱片店掌柜',
    'album-balanced-open': '唱片架的两面',
    'album-fresh-loyal': '首发日排队的人',
    'album-fresh-open': '新碟试音员',
    'single-archival-loyal': '老朋友的点歌台',
    'single-archival-open': '旧歌拾遗人',
    'single-balanced-loyal': '熟人点歌台',
    'single-balanced-open': '跨年歌单选曲人',
    'single-fresh-loyal': '新歌里的老熟人',
    'single-fresh-open': '新歌榜常客',
  },
  'zh-TW': {
    'album-archival-loyal': '老唱片的長住客',
    'album-archival-open': '老唱片尋寶人',
    'album-balanced-loyal': '熟客唱片行老闆',
    'album-balanced-open': '唱片架的兩面',
    'album-fresh-loyal': '首發日排隊的人',
    'album-fresh-open': '新碟試聽員',
    'single-archival-loyal': '老朋友的點歌機',
    'single-archival-open': '老歌拾遺人',
    'single-balanced-loyal': '熟客點歌台',
    'single-balanced-open': '跨年歌單選曲人',
    'single-fresh-loyal': '新歌裡的老熟人',
    'single-fresh-open': '新歌榜常客',
  },
  en: {
    'album-archival-loyal': 'Vinyl Lifer',
    'album-archival-open': 'Crate Archivist',
    'album-balanced-loyal': 'Record Shop Regular',
    'album-balanced-open': 'All-Era Collector',
    'album-fresh-loyal': 'First in Line',
    'album-fresh-open': 'Fresh Press Hunter',
    'single-archival-loyal': 'Jukebox Regular',
    'single-archival-open': 'B-Side Sleuth',
    'single-balanced-loyal': 'Fan Club DJ',
    'single-balanced-open': 'Time-Hop DJ',
    'single-fresh-loyal': 'Release Day Regular',
    'single-fresh-open': 'Singles Scout',
  },
  ja: {
    'album-archival-loyal': '名盤の常連',
    'album-archival-open': '廃盤ハンター',
    'album-balanced-loyal': '馴染みのレコード店',
    'album-balanced-open': '時代を巡る収集家',
    'album-fresh-loyal': '発売日の一番乗り',
    'album-fresh-open': '新譜の目利き',
    'single-archival-loyal': '懐かしの一曲派',
    'single-archival-open': '隠れた名曲探し',
    'single-balanced-loyal': '推し曲の選曲家',
    'single-balanced-open': '時をかける選曲家',
    'single-fresh-loyal': '推しの新曲番',
    'single-fresh-open': '新曲の発掘人',
  },
  ko: {
    'album-archival-loyal': '명반 단골손님',
    'album-archival-open': '옛 음반 수집가',
    'album-balanced-loyal': '레코드숍 단골',
    'album-balanced-open': '시대를 넘는 수집가',
    'album-fresh-loyal': '발매일 첫 손님',
    'album-fresh-open': '새 음반 감별사',
    'single-archival-loyal': '추억의 신청곡',
    'single-archival-open': '숨은 명곡 수집가',
    'single-balanced-loyal': '단골 선곡가',
    'single-balanced-open': '시대를 잇는 선곡가',
    'single-fresh-loyal': '최애 신곡 지킴이',
    'single-fresh-open': '신곡 탐험가',
  },
  fr: {
    'album-archival-loyal': 'Fidèle aux vinyles',
    'album-archival-open': 'Pépites des bacs',
    'album-balanced-loyal': 'Chez le disquaire',
    'album-balanced-open': 'Toutes les époques',
    'album-fresh-loyal': 'Au premier rang',
    'album-fresh-open': 'Nouveaux sillons',
    'single-archival-loyal': 'Le vieux juke-box',
    'single-archival-open': 'Trésors oubliés',
    'single-balanced-loyal': 'DJ du fan-club',
    'single-balanced-open': 'DJ hors du temps',
    'single-fresh-loyal': 'Fidèle aux sorties',
    'single-fresh-open': 'À l’affût des singles',
  },
  es: {
    'album-archival-loyal': 'Fiel al vinilo',
    'album-archival-open': 'Joyas de archivo',
    'album-balanced-loyal': 'De la casa',
    'album-balanced-open': 'Discos sin época',
    'album-fresh-loyal': 'En primera fila',
    'album-fresh-open': 'Cazaestrenos',
    'single-archival-loyal': 'La vieja rocola',
    'single-archival-open': 'Joyas olvidadas',
    'single-balanced-loyal': 'DJ del club de fans',
    'single-balanced-open': 'DJ en el tiempo',
    'single-fresh-loyal': 'Fiel a los estrenos',
    'single-fresh-open': 'Oído para lo nuevo',
  },
} satisfies Record<Locale, Record<PortraitArchetypeKey, string>>;

const popTitles = {
  zh: { album: '流行专辑派', single: '流行单曲派' },
  'zh-TW': { album: '流行專輯派', single: '流行單曲派' },
  en: { album: 'Pop Album Collector', single: 'Pop Singles Collector' },
  ja: { album: 'ポップスのアルバム派', single: 'ポップスのシングル派' },
  ko: { album: '팝 앨범 수집가', single: '팝 싱글 수집가' },
  fr: { album: 'Fan d’albums pop', single: 'Fan de singles pop' },
  es: { album: 'Coleccionista de álbumes pop', single: 'Coleccionista de sencillos pop' },
} satisfies Record<Locale, { album: string; single: string }>;

export function listenerType(key: PortraitArchetypeKey, repertoire: Portrait['repertoire']) {
  if (repertoire === 'recent-pop' && key.includes('-archival-')) {
    return key.startsWith('album-') ? 'album-pop' : 'single-pop';
  }
  return key;
}

export function listenerTitle(locale: Locale, key: PortraitArchetypeKey, repertoire: Portrait['repertoire']) {
  const type = listenerType(key, repertoire);
  if (type === 'album-pop') return popTitles[locale].album;
  if (type === 'single-pop') return popTitles[locale].single;
  return listenerTitles[locale][type];
}

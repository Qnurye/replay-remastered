import type { ListeningPreference } from '../types';
import type { Locale } from './messages';

export const listenerTitles = {
  zh: {
    classical: '古典乐迷', jazz: '爱听爵士', rock: '爱听摇滚', metal: '爱听金属乐',
    hipHop: '爱听说唱', electronic: '爱听电子乐', dance: '爱听舞曲', pop: '爱听流行乐',
    rnb: '爱听 R&B', folk: '爱听民谣', country: '爱听乡村音乐', soundtrack: '爱听原声带', ambient: '爱听氛围音乐',
    fresh: '爱听新歌', older: '爱听老歌', mixed: '什么都听', albums: '偏爱专辑',
    favorites: '偏爱几位歌手', artists: '各种歌手都听',
  },
  'zh-TW': {
    classical: '古典樂迷', jazz: '愛聽爵士', rock: '愛聽搖滾', metal: '愛聽金屬樂',
    hipHop: '愛聽饒舌', electronic: '愛聽電子樂', dance: '愛聽舞曲', pop: '愛聽流行樂',
    rnb: '愛聽 R&B', folk: '愛聽民謠', country: '愛聽鄉村音樂', soundtrack: '愛聽原聲帶', ambient: '愛聽氛圍音樂',
    fresh: '愛聽新歌', older: '愛聽老歌', mixed: '什麼都聽', albums: '偏愛專輯',
    favorites: '偏愛幾位歌手', artists: '各種歌手都聽',
  },
  en: {
    classical: 'Classical fan', jazz: 'Jazz fan', rock: 'Rock fan', metal: 'Metal fan',
    hipHop: 'Hip-hop fan', electronic: 'Electronic music fan', dance: 'Dance music fan', pop: 'Pop fan',
    rnb: 'R&B fan', folk: 'Folk fan', country: 'Country fan', soundtrack: 'Soundtrack fan', ambient: 'Ambient fan',
    fresh: 'New releases', older: 'Old favorites', mixed: 'A bit of everything', albums: 'Album fan',
    favorites: 'A few favorites', artists: 'Many artists',
  },
  ja: {
    classical: 'クラシック好き', jazz: 'ジャズ好き', rock: 'ロック好き', metal: 'メタル好き',
    hipHop: 'ヒップホップ好き', electronic: '電子音楽好き', dance: 'ダンスミュージック好き', pop: 'ポップス好き',
    rnb: 'R&B好き', folk: 'フォーク好き', country: 'カントリー好き', soundtrack: 'サントラ好き', ambient: 'アンビエント好き',
    fresh: '新曲が好き', older: '昔の曲が好き', mixed: '何でも聴く', albums: 'アルバムが好き',
    favorites: 'いつもの顔ぶれ', artists: 'いろんな歌手が好き',
  },
  ko: {
    classical: '클래식 팬', jazz: '재즈 팬', rock: '록 팬', metal: '메탈 팬',
    hipHop: '힙합 팬', electronic: '일렉트로닉 팬', dance: '댄스 음악 팬', pop: '팝 팬',
    rnb: 'R&B 팬', folk: '포크 팬', country: '컨트리 팬', soundtrack: 'OST 팬', ambient: '앰비언트 팬',
    fresh: '신곡을 즐겨요', older: '옛 노래를 즐겨요', mixed: '장르를 가리지 않아요', albums: '앨범을 즐겨요',
    favorites: '늘 듣는 가수들', artists: '다양한 가수들',
  },
  fr: {
    classical: 'Fan de classique', jazz: 'Fan de jazz', rock: 'Fan de rock', metal: 'Fan de métal',
    hipHop: 'Fan de rap', electronic: 'Fan d’électro', dance: 'Fan de dance', pop: 'Fan de pop',
    rnb: 'Fan de R&B', folk: 'Fan de folk', country: 'Fan de country', soundtrack: 'Fan de bandes originales', ambient: 'Fan d’ambient',
    fresh: 'Les nouveautés', older: 'Les anciens titres', mixed: 'Un peu de tout', albums: 'Fan d’albums',
    favorites: 'Quelques favoris', artists: 'Des artistes variés',
  },
  es: {
    classical: 'Fan de la clásica', jazz: 'Fan del jazz', rock: 'Fan del rock', metal: 'Fan del metal',
    hipHop: 'Fan del rap', electronic: 'Fan de la electrónica', dance: 'Fan de la música dance', pop: 'Fan del pop',
    rnb: 'Fan del R&B', folk: 'Fan del folk', country: 'Fan del country', soundtrack: 'Fan de las bandas sonoras', ambient: 'Fan del ambient',
    fresh: 'Novedades', older: 'Canciones de antes', mixed: 'Un poco de todo', albums: 'Fan de los álbumes',
    favorites: 'Los de siempre', artists: 'Muchos artistas',
  },
} satisfies Record<Locale, Record<ListeningPreference, string>>;

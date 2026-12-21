import type { ListeningPreference, ListeningTrait, Portrait, Subgenre } from '../types';
import type { Locale } from './messages';

export const listenerTitles = {
  zh: {
    blues: '布鲁斯乐迷', reggae: '雷鬼乐迷', latin: '拉丁乐迷', alternative: '偏爱另类音乐', soul: '灵魂乐迷',
    superfan: '铁杆歌迷', albumFan: '专辑党', liveFan: '偏爱现场版', remixFan: '偏爱混音版', nostalgic: '怀旧派',
    classical: '古典乐迷', jazz: '爵士迷', rock: '摇滚乐迷', metal: '金属党',
    hipHop: '说唱迷', electronic: '电音迷', dance: '舞曲爱好者', pop: '流行乐迷',
    rnb: 'R&B 乐迷', folk: '民谣爱好者', country: '乡村乐迷', soundtrack: '原声带迷', ambient: '偏爱氛围音乐',
    fresh: '爱听新歌', older: '爱听老歌', mixed: '什么都听', albums: '偏爱专辑',
    favorites: '偏爱几位歌手', artists: '各种歌手都听',
  },
  'zh-TW': {
    blues: '藍調樂迷', reggae: '雷鬼樂迷', latin: '拉丁樂迷', alternative: '偏愛另類音樂', soul: '靈魂樂迷',
    superfan: '鐵桿歌迷', albumFan: '專輯派', liveFan: '偏愛現場版', remixFan: '偏愛混音版', nostalgic: '懷舊派',
    classical: '古典樂迷', jazz: '爵士迷', rock: '搖滾樂迷', metal: '金屬迷',
    hipHop: '饒舌迷', electronic: '電音迷', dance: '舞曲愛好者', pop: '流行樂迷',
    rnb: 'R&B 樂迷', folk: '民謠愛好者', country: '鄉村樂迷', soundtrack: '原聲帶迷', ambient: '偏愛氛圍音樂',
    fresh: '愛聽新歌', older: '愛聽老歌', mixed: '什麼都聽', albums: '偏愛專輯',
    favorites: '偏愛幾位歌手', artists: '各種歌手都聽',
  },
  en: {
    blues: 'Blues fan', reggae: 'Reggae fan', latin: 'Latin music fan', alternative: 'Alternative fan', soul: 'Soul fan',
    superfan: 'Superfan', albumFan: 'Album listener', liveFan: 'Live recordings', remixFan: 'Remix fan', nostalgic: 'Old school',
    classical: 'Classical fan', jazz: 'Jazz fan', rock: 'Rock fan', metal: 'Metalhead',
    hipHop: 'Hip-hop fan', electronic: 'Electronic music fan', dance: 'Dance music fan', pop: 'Pop fan',
    rnb: 'R&B fan', folk: 'Folk fan', country: 'Country fan', soundtrack: 'Soundtrack fan', ambient: 'Ambient fan',
    fresh: 'New releases', older: 'Old favorites', mixed: 'A bit of everything', albums: 'Album fan',
    favorites: 'A few favorites', artists: 'Many artists',
  },
  ja: {
    blues: 'ブルース好き', reggae: 'レゲエ好き', latin: 'ラテン音楽好き', alternative: 'オルタナ好き', soul: 'ソウル好き',
    superfan: '大ファン', albumFan: 'アルバム派', liveFan: 'ライブ音源派', remixFan: 'リミックス派', nostalgic: '懐かしの名曲派',
    classical: 'クラシック好き', jazz: 'ジャズ好き', rock: 'ロック好き', metal: 'メタル好き',
    hipHop: 'ヒップホップ好き', electronic: '電子音楽好き', dance: 'ダンスミュージック好き', pop: 'ポップス好き',
    rnb: 'R&B好き', folk: 'フォーク好き', country: 'カントリー好き', soundtrack: 'サントラ好き', ambient: 'アンビエント好き',
    fresh: '新曲が好き', older: '昔の曲が好き', mixed: '何でも聴く', albums: 'アルバムが好き',
    favorites: 'いつもの顔ぶれ', artists: 'いろんな歌手が好き',
  },
  ko: {
    blues: '블루스 팬', reggae: '레게 팬', latin: '라틴 음악 팬', alternative: '얼터너티브 팬', soul: '소울 팬',
    superfan: '열혈 팬', albumFan: '앨범파', liveFan: '라이브 음원 팬', remixFan: '리믹스 팬', nostalgic: '추억의 명곡',
    classical: '클래식 팬', jazz: '재즈 팬', rock: '록 팬', metal: '메탈 팬',
    hipHop: '힙합 팬', electronic: '일렉트로닉 팬', dance: '댄스 음악 팬', pop: '팝 팬',
    rnb: 'R&B 팬', folk: '포크 팬', country: '컨트리 팬', soundtrack: 'OST 팬', ambient: '앰비언트 팬',
    fresh: '신곡을 즐겨요', older: '옛 노래를 즐겨요', mixed: '장르를 가리지 않아요', albums: '앨범을 즐겨요',
    favorites: '늘 듣는 가수들', artists: '다양한 가수들',
  },
  fr: {
    blues: 'Fan de blues', reggae: 'Fan de reggae', latin: 'Fan de musique latine', alternative: 'Musique alternative', soul: 'Fan de soul',
    superfan: 'Fan inconditionnel', albumFan: 'Plutôt albums', liveFan: 'Plutôt live', remixFan: 'Fan de remixes', nostalgic: 'Nostalgie',
    classical: 'Fan de classique', jazz: 'Fan de jazz', rock: 'Fan de rock', metal: 'Fan de métal',
    hipHop: 'Fan de rap', electronic: 'Fan d’électro', dance: 'Fan de dance', pop: 'Fan de pop',
    rnb: 'Fan de R&B', folk: 'Fan de folk', country: 'Fan de country', soundtrack: 'Fan de bandes originales', ambient: 'Fan d’ambient',
    fresh: 'Les nouveautés', older: 'Les anciens titres', mixed: 'Un peu de tout', albums: 'Fan d’albums',
    favorites: 'Quelques favoris', artists: 'Des artistes variés',
  },
  es: {
    blues: 'Fan del blues', reggae: 'Fan del reggae', latin: 'Música latina', alternative: 'Música alternativa', soul: 'Fan del soul',
    superfan: 'Fan incondicional', albumFan: 'Un álbum favorito', liveFan: 'En directo', remixFan: 'Fan de las remezclas', nostalgic: 'Nostalgia',
    classical: 'Fan de la clásica', jazz: 'Fan del jazz', rock: 'Fan del rock', metal: 'Fan del metal',
    hipHop: 'Fan del rap', electronic: 'Fan de la electrónica', dance: 'Fan de la música dance', pop: 'Fan del pop',
    rnb: 'Fan del R&B', folk: 'Fan del folk', country: 'Fan del country', soundtrack: 'Fan de las bandas sonoras', ambient: 'Fan del ambient',
    fresh: 'Novedades', older: 'Canciones de antes', mixed: 'Un poco de todo', albums: 'Fan de los álbumes',
    favorites: 'Los de siempre', artists: 'Muchos artistas',
  },
} satisfies Record<Locale, Record<ListeningPreference | ListeningTrait, string>>;

const styleTitles: Partial<Record<Locale, Partial<Record<Subgenre, string>>>> = {
  zh: {
    Mandopop: '华语歌迷', Cantopop: '粤语歌迷', 'J-Pop': 'J-Pop 乐迷', 'K-Pop': 'K-Pop 粉丝',
    'Post-Rock': '后摇乐迷', 'Indie Rock': '独立摇滚迷', Britpop: '英伦摇滚迷', Punk: '朋克乐迷',
    'Indie Pop': '独立流行乐迷', 'Heavy Metal': '重金属乐迷', Disco: '迪斯科乐迷',
  },
  'zh-TW': {
    Mandopop: '華語歌迷', Cantopop: '粵語歌迷', 'J-Pop': 'J-Pop 樂迷', 'K-Pop': 'K-Pop 粉絲',
    'Post-Rock': '後搖樂迷', 'Indie Rock': '獨立搖滾迷', Britpop: '英倫搖滾迷', Punk: '龐克樂迷',
    'Indie Pop': '獨立流行樂迷', 'Heavy Metal': '重金屬樂迷', Disco: '迪斯可樂迷',
  },
};

export function listenerTitle({ preference, trait, subgenre }: Pick<Portrait['verdict'], 'preference' | 'trait' | 'subgenre'>, locale: Locale) {
  if (trait) return listenerTitles[locale][trait];
  if (subgenre) {
    const label = styleTitles[locale]?.[subgenre];
    if (label) return label;
    if (locale === 'en') return `${subgenre} fan`;
  }
  return preference ? listenerTitles[locale][preference] : null;
}

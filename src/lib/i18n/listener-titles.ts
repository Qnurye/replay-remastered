import type { ListeningPreference, ListeningTrait, Portrait, Subgenre } from '../types';
import type { Locale } from './messages';

export const listenerTitles = {
  zh: {
    blues: '三个和弦够用了', reggae: '在反拍上晒太阳', latin: '谁来教我数这个反拍', alternative: '千万别火啊', soul: '桌子又挨拍了',
    superfan: '再来点，demo 也行', albumFan: '曲序我都能背了', liveFan: '忘词那版最好听', remixFan: '专挑带括号的', nostalgic: '差多少岁也能凑一块听',
    classical: '指挥吸气了', jazz: '贝斯自己散步去了', rock: '前奏两下就坐不住了', metal: '词我都听清了',
    hipHop: '嘴皮子打结也得跟完', electronic: '要来了要来了', dance: '去倒杯水都踩在拍子上', pop: '这首我居然会',
    rnb: '一个字拐八个弯', folk: '唱这么轻是怕吵着谁啊', country: '皮卡后斗还有位子', soundtrack: '原声一上，路人都像在演戏', ambient: '我还以为是冰箱在响',
    fresh: '就等巡演了', older: '别重制了，这样挺好', mixed: '让我想想先放哪首', albums: '拆成单曲听总觉得亏了',
    favorites: '看见名字就点进去了', artists: '靠封面颜色认人',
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
    Mandopop: '放着歌回消息差点把词打进去', Cantopop: '唔该，开大声啲', 'J-Pop': '歌名全靠复制粘贴', 'K-Pop': '我唱的是发音',
    'Post-Rock': '什么时候说词？', 'Indie Rock': '对，我想去小场子站着听', Britpop: '先说你站哪一队', Punk: '越糙越对',
    'Indie Pop': '副歌也唱得这么小声', 'Heavy Metal': '鼓手的腿还好吗', Disco: '吸顶灯凑合也能当灯球',
  },
  'zh-TW': {
    Mandopop: '華語歌迷', Cantopop: '粵語歌迷', 'J-Pop': 'J-Pop 樂迷', 'K-Pop': 'K-Pop 粉絲',
    'Post-Rock': '後搖樂迷', 'Indie Rock': '獨立搖滾迷', Britpop: '英倫搖滾迷', Punk: '龐克樂迷',
    'Indie Pop': '獨立流行樂迷', 'Heavy Metal': '重金屬樂迷', Disco: '迪斯可樂迷',
  },
};

export function printsListenerTitle(preference: ListeningPreference | null, locale: Locale) {
  return locale !== 'zh' || preference !== 'classical';
}

export function listenerTitle({ preference, trait, subgenre }: Pick<Portrait['verdict'], 'preference' | 'trait' | 'subgenre'>, locale: Locale) {
  if (trait) return listenerTitles[locale][trait];
  if (subgenre) {
    const label = styleTitles[locale]?.[subgenre];
    if (label) return label;
    if (locale === 'en') return `${subgenre} fan`;
  }
  return preference ? listenerTitles[locale][preference] : null;
}

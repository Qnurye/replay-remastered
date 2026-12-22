import type { ListeningGenre } from '../types';
import type { Locale } from './messages';

interface ListenerNotes {
  genre: (count: number, total: number, name: string) => string;
  mix: (styles: number, most: number) => string;
  favorites: (count: number, total: number) => string;
  versions: (composer: string) => string;
  album: (album: string, count: number, limit: number) => string;
  champion: (track: string, year: number) => string;
  catalog: (artist: string) => string;
  newLeader: (track: string, count: number) => string;
}

export const genreLabels = {
  zh: {
    blues: '布鲁斯', reggae: '雷鬼', latin: '拉丁音乐', alternative: '另类音乐', soul: '灵魂乐',
    classical: '古典音乐', jazz: '爵士乐', rock: '摇滚', metal: '金属乐', hipHop: '说唱',
    electronic: '电子乐', dance: '舞曲', pop: '流行乐', rnb: 'R&B', folk: '民谣',
    country: '乡村音乐', soundtrack: '原声音乐', ambient: '氛围音乐',
  },
  'zh-TW': {
    blues: '藍調', reggae: '雷鬼', latin: '拉丁音樂', alternative: '另類音樂', soul: '靈魂樂',
    classical: '古典音樂', jazz: '爵士樂', rock: '搖滾', metal: '金屬樂', hipHop: '饒舌',
    electronic: '電子樂', dance: '舞曲', pop: '流行樂', rnb: 'R&B', folk: '民謠',
    country: '鄉村音樂', soundtrack: '原聲音樂', ambient: '氛圍音樂',
  },
  en: {
    blues: 'blues', reggae: 'reggae', latin: 'Latin music', alternative: 'alternative music', soul: 'soul',
    classical: 'classical music', jazz: 'jazz', rock: 'rock', metal: 'metal', hipHop: 'hip-hop',
    electronic: 'electronic music', dance: 'dance music', pop: 'pop', rnb: 'R&B', folk: 'folk',
    country: 'country', soundtrack: 'soundtracks', ambient: 'ambient music',
  },
  ja: {
    blues: 'ブルース', reggae: 'レゲエ', latin: 'ラテン音楽', alternative: 'オルタナティブ', soul: 'ソウル',
    classical: 'クラシック', jazz: 'ジャズ', rock: 'ロック', metal: 'メタル', hipHop: 'ヒップホップ',
    electronic: '電子音楽', dance: 'ダンスミュージック', pop: 'ポップス', rnb: 'R&B', folk: 'フォーク',
    country: 'カントリー', soundtrack: 'サウンドトラック', ambient: 'アンビエント',
  },
  ko: {
    blues: '블루스', reggae: '레게', latin: '라틴 음악', alternative: '얼터너티브', soul: '소울',
    classical: '클래식', jazz: '재즈', rock: '록', metal: '메탈', hipHop: '힙합',
    electronic: '일렉트로닉', dance: '댄스', pop: '팝', rnb: 'R&B', folk: '포크',
    country: '컨트리', soundtrack: 'OST', ambient: '앰비언트',
  },
  fr: {
    blues: 'blues', reggae: 'reggae', latin: 'musique latine', alternative: 'musique alternative', soul: 'soul',
    classical: 'classique', jazz: 'jazz', rock: 'rock', metal: 'métal', hipHop: 'rap',
    electronic: 'électro', dance: 'dance', pop: 'pop', rnb: 'R&B', folk: 'folk',
    country: 'country', soundtrack: 'bande originale', ambient: 'ambient',
  },
  es: {
    blues: 'blues', reggae: 'reggae', latin: 'música latina', alternative: 'música alternativa', soul: 'soul',
    classical: 'clásica', jazz: 'jazz', rock: 'rock', metal: 'metal', hipHop: 'rap',
    electronic: 'electrónica', dance: 'dance', pop: 'pop', rnb: 'R&B', folk: 'folk',
    country: 'country', soundtrack: 'banda sonora', ambient: 'ambient',
  },
} satisfies Record<Locale, Record<ListeningGenre, string>>;

const beforeHan = (name: string) => /[a-z0-9]$/i.test(name) ? name + ' ' : name;
const afterHan = (name: string) => /^[a-z0-9]/i.test(name) ? ' ' + name : name;

export const listenerNotes: Record<Locale, ListenerNotes> = {
  zh: {
    genre: (n, total, name) => `你最常听的 ${total} 首歌里，有 ${n} 首是${afterHan(name)}。`,
    mix: (styles, most) => `榜单里有 ${styles} 种曲风，最多的一种也只有 ${most} 首。`,
    favorites: (n, total) => `${total} 首歌里，有 ${n} 首来自你最常听的五组艺人。`,
    versions: composer => `和朋友聊到${afterHan(composer)}，你可能会问：「你听的是哪个版本？」`,
    album: (album, n, limit) => `光是《${album}》这张专辑，就有 ${n} 首进了你的前 ${limit} 名。`,
    champion: (track, year) => `第一名是 ${year} 年的《${track}》，第二名是今年的新歌。`,
    catalog: artist => `${beforeHan(artist)}今年的新歌和几年前的作品都上了你的年榜。`,
    newLeader: (track, n) => `年榜里有 ${n} 首新歌，榜首是《${track}》。`,
  },
  'zh-TW': {
    genre: (n, total, name) => `你最常聽的 ${total} 首歌裡，有 ${n} 首是${afterHan(name)}。`,
    mix: (styles, most) => `榜單裡有 ${styles} 種曲風，最多的一種也只有 ${most} 首。`,
    favorites: (n, total) => `${total} 首歌裡，有 ${n} 首來自你最常聽的五組藝人。`,
    versions: composer => `和朋友聊到${afterHan(composer)}，你可能會問：「你聽的是哪個版本？」`,
    album: (album, n, limit) => `光是《${album}》這張專輯，就有 ${n} 首進了你的前 ${limit} 名。`,
    champion: (track, year) => `第一名是 ${year} 年的《${track}》，第二名是今年的新歌。`,
    catalog: artist => `${beforeHan(artist)}今年的新歌和幾年前的作品都上了你的年榜。`,
    newLeader: (track, n) => `年榜裡有 ${n} 首新歌，榜首是《${track}》。`,
  },
  en: {
    genre: (n, total, name) => `${n} of your top ${total} tracks are ${name}.`,
    mix: (styles, most) => `You listened to ${styles} genres. Even the biggest had just ${most} tracks on your chart.`,
    favorites: (n, total) => `Five artists account for ${n} of your ${total} tracks.`,
    versions: composer => `When a friend mentions ${composer}, your first question might be “Which recording?”`,
    album: (album, n, limit) => `“${album}” alone put ${n} songs in your top ${limit}.`,
    champion: (track, year) => `“${track}” from ${year} took first place, ahead of a new release at number two.`,
    catalog: artist => `Your chart includes both new releases and older tracks by ${artist}.`,
    newLeader: (track, n) => `You had ${n} new releases on your chart, including your number one, “${track}”.`,
  },
  ja: {
    genre: (n, total, name) => `よく聴いた${total}曲のうち${n}曲が${name}です。`,
    mix: (styles, most) => `${styles}ジャンルがランクイン。いちばん多いジャンルでも${most}曲でした。`,
    favorites: (n, total) => `${total}曲のうち${n}曲は、よく聴いた上位5組の曲です。`,
    versions: composer => `友達と${composer}の話になったら、まず「誰の演奏？」と聞きたくなるかも。`,
    album: (album, n, limit) => `『${album}』だけで${n}曲がトップ${limit}に入りました。`,
    champion: (track, year) => `1位は${year}年の「${track}」、2位は今年の新曲でした。`,
    catalog: artist => `${artist}は今年の新曲も数年前の曲もランクインしました。`,
    newLeader: (track, n) => `1位の「${track}」を含め、今年の新曲が${n}曲入りました。`,
  },
  ko: {
    genre: (n, total, name) => `가장 많이 들은 ${total}곡 중 ${n}곡은 ${name} 장르예요.`,
    mix: (styles, most) => `${styles}개 장르를 들었어요. 가장 많은 장르도 ${most}곡뿐이에요.`,
    favorites: (n, total) => `${total}곡 중 ${n}곡은 가장 자주 들은 다섯 아티스트의 곡이에요.`,
    versions: composer => `친구와 ${composer} 이야기를 하면 “누구 연주로 들었어?”라고 먼저 물어볼지도 몰라요.`,
    album: (album, n, limit) => `앨범 《${album}》에서만 ${n}곡이 상위 ${limit}위에 들었어요.`,
    champion: (track, year) => `1위는 ${year}년에 나온 ‘${track}’, 2위는 올해 나온 신곡이에요.`,
    catalog: artist => `${artist}의 올해 신곡과 몇 년 전 곡이 모두 순위에 올랐어요.`,
    newLeader: (track, n) => `1위 ‘${track}’을 포함해 올해 나온 곡이 ${n}곡이에요.`,
  },
  fr: {
    genre: (n, total, name) => `Sur vos ${total} titres les plus écoutés, ${n} sont classés « ${name} ».`,
    mix: (styles, most) => `Vous avez écouté ${styles} genres. Le plus présent compte seulement ${most} titres.`,
    favorites: (n, total) => `Cinq artistes signent ${n} de vos ${total} titres.`,
    versions: composer => `Quand on vous parle de ${composer}, vous demandez peut-être « Quelle interprétation ? »`,
    album: (album, n, limit) => `À lui seul, l’album « ${album} » place ${n} titres dans votre top ${limit}.`,
    champion: (track, year) => `« ${track} », sorti en ${year}, devance une nouveauté à la deuxième place.`,
    catalog: artist => `Vous avez écouté les nouveautés de ${artist} et des titres plus anciens du même artiste.`,
    newLeader: (track, n) => `Parmi vos ${n} nouveautés, « ${track} » arrive en tête du classement.`,
  },
  es: {
    genre: (n, total, name) => `De tus ${total} canciones más escuchadas, ${n} están en la categoría «${name}».`,
    mix: (styles, most) => `Escuchaste ${styles} géneros. Incluso el más frecuente solo suma ${most} canciones.`,
    favorites: (n, total) => `Cinco artistas suman ${n} de tus ${total} canciones.`,
    versions: composer => `Cuando alguien habla de ${composer}, quizá lo primero que preguntes sea «¿Qué versión?».`,
    album: (album, n, limit) => `Solo el álbum «${album}» ya tiene ${n} canciones entre tus ${limit} favoritas.`,
    champion: (track, year) => `«${track}», de ${year}, quedó en primer lugar y una novedad de este año en segundo.`,
    catalog: artist => `En tu lista hay novedades de ${artist} y canciones suyas de hace años.`,
    newLeader: (track, n) => `En tu lista hay ${n} canciones de este año, incluida «${track}», tu número uno.`,
  },
};

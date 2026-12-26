import type { ListeningGenre } from '../types';
import type { Locale } from './messages';

interface ListenerNotes {
  genre: (count: number, total: number, name: string) => string;
  mix: (styles: number, most: number) => string;
  favorites: (count: number, total: number) => string;
  composer: (name: string, count: number) => string;
  album: (album: string, count: number, limit: number) => string;
  shuffle: (genres: number) => string;
  oldies: (count: number) => string;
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
    mix: (styles, most) => `榜上有 ${styles} 种曲风，最多的也只占 ${most} 首。`,
    favorites: (n, total) => `${total} 首歌里，上榜曲目最多的 5 组艺人占了 ${n} 首。`,
    composer: (name, n) => `作曲那一栏，能数出 ${n} 个${afterHan(name)}。`,
    album: (album, n, limit) => `单曲榜前 ${limit} 名，光《${album}》就占了 ${n} 首。`,
    shuffle: n => `${n} 种曲风混着放，下一首我也猜不到。`,
    oldies: n => `我今年的榜单，十年前就能凑出 ${n} 首。`,
    catalog: artist => `${beforeHan(artist)}今年的新歌上了榜，几年前的歌也在。`,
    newLeader: (track, n) => `${n} 首新歌上了榜，排第一的是《${track}》。`,
  },
  'zh-TW': {
    genre: (n, total, name) => `你最常聽的 ${total} 首歌裡，有 ${n} 首是${afterHan(name)}。`,
    mix: (styles, most) => `榜上有 ${styles} 種曲風，最多的也只有 ${most} 首。`,
    favorites: (n, total) => `${total} 首歌裡，上榜歌曲最多的 5 組藝人就占了 ${n} 首。`,
    composer: (name, n) => `作曲那一欄，數一數有 ${n} 個${afterHan(name)}。`,
    album: (album, n, limit) => `單曲榜前 ${limit} 名，光《${album}》就占了 ${n} 首。`,
    shuffle: n => `${n} 種曲風混著播，下一首我也猜不到。`,
    oldies: n => `我今年的榜單，十年前就能湊出 ${n} 首。`,
    catalog: artist => `${beforeHan(artist)}今年的新歌上了榜，幾年前的歌也在。`,
    newLeader: (track, n) => `今年有 ${n} 首新歌上榜，第一名是《${track}》。`,
  },
  en: {
    genre: (n, total, name) => `${n} of your top ${total} tracks are ${name}.`,
    mix: (styles, most) => `You listened to ${styles} genres. Even the biggest had just ${most} tracks on your chart.`,
    favorites: (n, total) => `Five artists account for ${n} of your ${total} tracks.`,
    composer: (name, n) => `${n} tracks credit ${name}. Could the composer please come up and accept the award?`,
    album: (album, n, limit) => `“${album}” alone put ${n} songs in your top ${limit}.`,
    shuffle: n => `${n} genres on my chart. Still want to give me the aux?`,
    oldies: n => `${n} songs are at least ten years old. Something new? Sure, I’ll hit shuffle.`,
    catalog: artist => `Your chart includes both new releases and older tracks by ${artist}.`,
    newLeader: (track, n) => `You had ${n} new releases on your chart, including your number one, “${track}”.`,
  },
  ja: {
    genre: (n, total, name) => `よく聴いた${total}曲のうち${n}曲が${name}です。`,
    mix: (styles, most) => `${styles}ジャンルがランクイン。いちばん多いジャンルでも${most}曲でした。`,
    favorites: (n, total) => `${total}曲のうち${n}曲は、よく聴いた上位5組の曲です。`,
    composer: (name, n) => `${name}作曲の曲が${n}曲ランクイン。ご本人、ステージへどうぞ。`,
    album: (album, n, limit) => `『${album}』だけで${n}曲がトップ${limit}に入りました。`,
    shuffle: n => `年間チャートに${n}ジャンル。それでも車の音楽、私に任せる？`,
    oldies: n => `発売から10年以上の曲が${n}曲。新鮮さが欲しい？ シャッフルにしよう。`,
    catalog: artist => `${artist}は今年の新曲も数年前の曲もランクインしました。`,
    newLeader: (track, n) => `1位の「${track}」を含め、今年の新曲が${n}曲入りました。`,
  },
  ko: {
    genre: (n, total, name) => `가장 많이 들은 ${total}곡 중 ${n}곡은 ${name} 장르예요.`,
    mix: (styles, most) => `${styles}개 장르를 들었어요. 가장 많은 장르도 ${most}곡뿐이에요.`,
    favorites: (n, total) => `${total}곡 중 ${n}곡은 가장 자주 들은 다섯 아티스트의 곡이에요.`,
    composer: (name, n) => `${name} 작곡으로 ${n}곡이 올랐어요. 작곡가님, 직접 상 받으러 나와 주세요.`,
    album: (album, n, limit) => `앨범 《${album}》에서만 ${n}곡이 상위 ${limit}위에 들었어요.`,
    shuffle: n => `내 차트에만 장르가 ${n}개. 그래도 차에서 블루투스 연결해도 돼?`,
    oldies: n => `나온 지 10년 넘은 곡이 ${n}곡. 새로운 걸 틀어 달라고? 셔플 누를게.`,
    catalog: artist => `${artist}의 올해 신곡과 몇 년 전 곡이 모두 순위에 올랐어요.`,
    newLeader: (track, n) => `1위 ‘${track}’을 포함해 올해 나온 곡이 ${n}곡이에요.`,
  },
  fr: {
    genre: (n, total, name) => `Sur vos ${total} titres les plus écoutés, ${n} sont classés « ${name} ».`,
    mix: (styles, most) => `Vous avez écouté ${styles} genres. Le plus présent compte seulement ${most} titres.`,
    favorites: (n, total) => `Cinq artistes signent ${n} de vos ${total} titres.`,
    composer: (name, n) => `${name} signe ${n} titres du classement. On vous attend sur scène pour le trophée.`,
    album: (album, n, limit) => `À lui seul, l’album « ${album} » place ${n} titres dans votre top ${limit}.`,
    shuffle: n => `${n} genres dans mon classement. Tu me laisses toujours choisir la musique en voiture ?`,
    oldies: n => `${n} titres ont au moins dix ans. Du nouveau ? Je lance la lecture aléatoire.`,
    catalog: artist => `Vous avez écouté les nouveautés de ${artist} et des titres plus anciens du même artiste.`,
    newLeader: (track, n) => `Parmi vos ${n} nouveautés, « ${track} » arrive en tête du classement.`,
  },
  es: {
    genre: (n, total, name) => `De tus ${total} canciones más escuchadas, ${n} están en la categoría «${name}».`,
    mix: (styles, most) => `Escuchaste ${styles} géneros. Incluso el más frecuente solo suma ${most} canciones.`,
    favorites: (n, total) => `Cinco artistas suman ${n} de tus ${total} canciones.`,
    composer: (name, n) => `${name} firma ${n} temas de la lista. ¡Que suba a recoger el premio en persona!`,
    album: (album, n, limit) => `Solo el álbum «${album}» ya tiene ${n} canciones entre tus ${limit} favoritas.`,
    shuffle: n => `${n} géneros en mi lista. ¿Seguro que me dejas poner música en el coche?`,
    oldies: n => `${n} canciones ya cumplieron diez años. ¿Algo nuevo? Le doy al aleatorio.`,
    catalog: artist => `En tu lista hay novedades de ${artist} y canciones suyas de hace años.`,
    newLeader: (track, n) => `En tu lista hay ${n} canciones de este año, incluida «${track}», tu número uno.`,
  },
};

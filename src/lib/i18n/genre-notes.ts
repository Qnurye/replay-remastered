import type { Locale } from './messages';

interface GenreNotes {
  style: (n: number, name: string) => string;
  recordings: (song: string, a: string, b: string) => string;
  discography: (artist: string, n: number, albums: number) => string;
  live: (n: number, song: string) => string;
  remix: (n: number, song: string) => string;
  long: (song: string, duration: string, rank: number) => string;
  decades: (song: string, from: number, latest: string, to: number) => string;
  top: (artist: string, n: number, song: string, rank: number) => string;
  score: (album: string, n: number, song: string) => string;
  lead: (genre: string, song: string, artist: string) => string;
}

const time = (duration: string, unit = '分钟') => {
  const [minutes, seconds] = duration.split(':').map(Number);
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} ${unit}`;
};

const beforeHan = (name: string) => /[a-z0-9]$/i.test(name) ? name + ' ' : name;
const afterHan = (name: string) => /^[a-z0-9]/i.test(name) ? ' ' + name : name;

export const genreNotes: Record<Locale, GenreNotes> = {
  zh: {
    style: (n, name) => `其中 ${n} 首是 ${name}。`,
    recordings: (song, a, b) => `《${song}》你喜欢哪一个版本？${beforeHan(a)}和${beforeHan(afterHan(b))}的都上了榜。`,
    discography: (artist, n, albums) => `光是${beforeHan(afterHan(artist))}的 ${albums} 张专辑，就有 ${n} 首歌上了你的年榜。`,
    live: (n, song) => `上榜的 ${n} 首现场版里，你最常听的是《${song}》。`,
    remix: (n, song) => `上榜的 ${n} 首混音版里，你最常听的是《${song}》。`,
    long: (song, duration, rank) => rank === 1 ? `${time(duration)}的《${song}》，你今年听得最多。` : `《${song}》长达 ${time(duration)}，在你的年榜排第 ${rank}。`,
    decades: (song, from, latest, to) => `从 ${from} 年的《${song}》到 ${to} 年的《${latest}》，隔了 ${to - from} 年。`,
    top: (artist, n, song, rank) => rank === 1 ? `前十名里有 ${n} 首来自${afterHan(artist)}，榜首就是《${song}》。` : `${beforeHan(artist)}有 ${n} 首歌进了前十，排名最高的是《${song}》。`,
    score: (album, n, song) => `《${album}》里有 ${n} 首配乐上榜，你最常听的是《${song}》。`,
    lead: (genre, song, artist) => `你最常听的${beforeHan(afterHan(genre))}是${beforeHan(afterHan(artist))}的《${song}》。`,
  },
  'zh-TW': {
    style: (n, name) => `其中 ${n} 首是 ${name}。`,
    recordings: (song, a, b) => `《${song}》你喜歡哪一個版本？${beforeHan(a)}和${beforeHan(afterHan(b))}的都上了榜。`,
    discography: (artist, n, albums) => `光是${beforeHan(afterHan(artist))}的 ${albums} 張專輯，就有 ${n} 首歌上了你的年榜。`,
    live: (n, song) => `上榜的 ${n} 首現場版裡，你最常聽的是《${song}》。`,
    remix: (n, song) => `上榜的 ${n} 首混音版裡，你最常聽的是《${song}》。`,
    long: (song, duration, rank) => rank === 1 ? `${time(duration, '分鐘')}的《${song}》，你今年聽得最多。` : `《${song}》長達 ${time(duration, '分鐘')}，在你的年榜排第 ${rank}。`,
    decades: (song, from, latest, to) => `從 ${from} 年的《${song}》到 ${to} 年的《${latest}》，隔了 ${to - from} 年。`,
    top: (artist, n, song, rank) => rank === 1 ? `前十名裡有 ${n} 首來自${afterHan(artist)}，榜首就是《${song}》。` : `${beforeHan(artist)}有 ${n} 首歌進了前十，排名最高的是《${song}》。`,
    score: (album, n, song) => `《${album}》裡有 ${n} 首配樂上榜，你最常聽的是《${song}》。`,
    lead: (genre, song, artist) => `你最常聽的${beforeHan(afterHan(genre))}是${beforeHan(afterHan(artist))}的《${song}》。`,
  },
  en: {
    style: (n, name) => ` ${n} of those are ${name}.`,
    recordings: (song, a, b) => `Whose take on “${song}” do you prefer? Both ${a} and ${b} made your chart.`,
    discography: (artist, n, albums) => `${artist} alone landed ${n} tracks on your chart, from ${albums} different albums.`,
    live: (n, song) => `You put ${n} live recordings on your chart, led by “${song}”.`,
    remix: (n, song) => `Of the ${n} remixes on your chart, “${song}” came out on top.`,
    long: (song, duration, rank) => `“${song}” runs for ${duration} and made number ${rank} on your chart.`,
    decades: (song, from, latest, to) => `From “${song}” (${from}) to “${latest}” (${to}), you covered ${to - from} years.`,
    top: (artist, n, song) => `${artist} took ${n} spots in your top ten, led by “${song}”.`,
    score: (album, n, song) => `You charted ${n} tracks from “${album}”. Your favorite was “${song}”.`,
    lead: (genre, song, artist) => `Your top ${genre} track was “${song}” by ${artist}.`,
  },
  ja: {
    style: (n, name) => `そのうち${n}曲が${name}です。`,
    recordings: (song, a, b) => `「${song}」は誰の演奏で聴く？${a}と${b}、どちらもランクイン。`,
    discography: (artist, n, albums) => `${artist}だけでアルバム${albums}枚から${n}曲がランクイン。`,
    live: (n, song) => `ライブ音源は${n}曲。いちばん聴いたのは「${song}」でした。`,
    remix: (n, song) => `リミックス${n}曲の中でいちばん聴いたのは「${song}」でした。`,
    long: (song, duration, rank) => `再生時間${duration}の「${song}」が年間${rank}位でした。`,
    decades: (song, from, latest, to) => `${from}年の「${song}」から${to}年の「${latest}」まで、${to - from}年分聴きました。`,
    top: (artist, n, song) => `トップ10に${artist}の曲が${n}曲。最上位は「${song}」でした。`,
    score: (album, n, song) => `『${album}』から${n}曲がランクイン。いちばん聴いたのは「${song}」でした。`,
    lead: (genre, song, artist) => `${genre}でいちばん聴いたのは${artist}の「${song}」でした。`,
  },
  ko: {
    style: (n, name) => ` 그중 ${n}곡은 ${name} 장르예요.`,
    recordings: (song, a, b) => `‘${song}’은 누구의 연주로 들었나요? ${a}, ${b} 두 버전 모두 순위에 올랐어요.`,
    discography: (artist, n, albums) => `${artist}의 앨범 ${albums}장에서 ${n}곡이나 순위에 올랐어요.`,
    live: (n, song) => `라이브 음원 ${n}곡 중 ‘${song}’을 가장 많이 들었어요.`,
    remix: (n, song) => `리믹스 ${n}곡 중 ‘${song}’을 가장 많이 들었어요.`,
    long: (song, duration, rank) => `재생 시간이 ${duration}인 ‘${song}’이 연간 ${rank}위에 올랐어요.`,
    decades: (song, from, latest, to) => `${from}년의 ‘${song}’부터 ${to}년의 ‘${latest}’까지 ${to - from}년을 아울렀어요.`,
    top: (artist, n, song) => `상위 10곡 중 ${n}곡이 ${artist}의 곡이에요. 그중 ‘${song}’을 가장 많이 들었어요.`,
    score: (album, n, song) => `《${album}》에서 ${n}곡이 순위에 올랐어요. 그중 ‘${song}’을 가장 많이 들었어요.`,
    lead: (genre, song, artist) => `${genre}에서 가장 많이 들은 곡은 ${artist}의 ‘${song}’이에요.`,
  },
  fr: {
    style: (n, name) => ` Dont ${n} titres de ${name}.`,
    recordings: (song, a, b) => `« ${song} », par qui ? Les versions de ${a} et de ${b} sont toutes les deux au classement.`,
    discography: (artist, n, albums) => `${artist} place ${n} titres dans votre classement, tirés de ${albums} albums différents.`,
    live: (n, song) => `Parmi vos ${n} titres en public, « ${song} » arrive en tête.`,
    remix: (n, song) => `« ${song} » arrive en tête des ${n} remixes de votre classement.`,
    long: (song, duration, rank) => `« ${song} » dure ${duration} et se place au rang ${rank}.`,
    decades: (song, from, latest, to) => `${to - from} ans séparent « ${song} » (${from}) et « ${latest} » (${to}).`,
    top: (artist, n, song) => `${artist} signe ${n} titres de votre top 10, avec « ${song} » en tête.`,
    score: (album, n, song) => `« ${album} » place ${n} titres au classement. Votre préféré était « ${song} ».`,
    lead: (genre, song, artist) => `En ${genre}, votre titre le plus écouté est « ${song} » par ${artist}.`,
  },
  es: {
    style: (n, name) => ` De ellas, ${n} son de ${name}.`,
    recordings: (song, a, b) => `¿Qué versión de «${song}» prefieres? La de ${a} y la de ${b} entraron en tu lista.`,
    discography: (artist, n, albums) => `${artist} tiene ${n} temas de ${albums} álbumes distintos en tu lista.`,
    live: (n, song) => `De tus ${n} grabaciones en directo, la más escuchada fue «${song}».`,
    remix: (n, song) => `«${song}» encabeza las ${n} remezclas de tu lista.`,
    long: (song, duration, rank) => `«${song}» dura ${duration} y llegó al puesto ${rank}.`,
    decades: (song, from, latest, to) => `Hay ${to - from} años entre «${song}» (${from}) y «${latest}» (${to}).`,
    top: (artist, n, song) => `${artist} ocupa ${n} puestos de tu top 10. Su tema más escuchado fue «${song}».`,
    score: (album, n, song) => `De las ${n} canciones de «${album}» en tu lista, la más escuchada fue «${song}».`,
    lead: (genre, song, artist) => `Tu canción de ${genre} más escuchada fue «${song}», de ${artist}.`,
  },
};

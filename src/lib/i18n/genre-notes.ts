import { finishSentence } from '../copy/display-text';
import type { Locale } from './messages';

interface GenreNotes {
  pick: (album: string, song: string) => string;
  style: (n: number, name: string) => string;
  recordings: (song: string, a: string, b: string) => string;
  discography: (artist: string, n: number, albums: number) => string;
  live: (n: number, song: string) => string;
  remix: (n: number, song: string) => string;
  long: (song: string, duration: string, rank: number) => string;
  decades: (song: string, from: number, latest: string, to: number, old: boolean) => string;
  duet: (a: string, b: string, n: number) => string;
  top: (artist: string, n: number, song: string, rank: number) => string;
  score: (album: string, n: number, song: string) => string;
  lead: (genre: string, song: string, artist: string) => string;
  facts?: {
    discography: (artist: string, n: number, albums: number) => string;
    live: (n: number) => string;
    remix: (n: number) => string;
  };
}

const time = (duration: string, unit = '分钟') => {
  const [minutes, seconds] = duration.split(':').map(Number);
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} ${unit}`;
};

const beforeHan = (name: string) => /[a-z0-9]$/i.test(name) ? name + ' ' : name;
const afterHan = (name: string) => /^[a-z0-9]/i.test(name) ? ' ' + name : name;

export const genreNotes: Record<Locale, GenreNotes> = {
  zh: {
    pick: (_, song) => `要是店里突然放到《${song}》，我会假装还没逛完。`,
    style: (n, name) => `其中 ${n} 首是 ${name}。`,
    recordings: (song, a, b) => `同一首《${song}》，${beforeHan(a)}和${beforeHan(afterHan(b))}的两个版本今年都没少听，双双进了年榜。`,
    discography: artist => `顺手催一下${beforeHan(afterHan(artist))}的新专辑。`,
    live: () => '录音室里哪有这股劲儿。',
    remix: (_, song) => `我以为《${song}》已经听够了，直到有人把它重新混了一遍。`,
    long: (song, duration, rank) => rank === 1
      ? `《${song}》一首就有 ${time(duration)}，照样被我听到了今年单曲榜第一。`
      : `听到《${song}》时要确认一下蓝牙耳机电量还够不够。`,
    decades: (song, _from, latest, _to, old) => old
      ? `《${latest}》怎么也算老歌了，副歌我还没学会呢。`
      : `从《${song}》到《${latest}》，耳机线都没了。`,
    top: artist => `${beforeHan(artist)}你是不是住这儿了。`,
    duet: (a, b, n) => `从第 1 名起连着 ${n} 首，${a}、${beforeHan(b)}轮着上，跟打擂台似的。`,
    score: (_, __, song) => `《${song}》一响，往窗外看一眼也像刚开场。`,
    lead: (_, song) => `只够听一首的话，就《${song}》吧。`,
    facts: {
      discography: (artist, n, albums) => `${beforeHan(artist)}有 ${n} 首歌上榜，来自 ${albums} 张专辑。`,
      live: n => `有 ${n} 首现场版上榜。`,
      remix: n => `有 ${n} 首混音版上榜。`,
    },
  },
  'zh-TW': {
    pick: (album, song) => `《${album}》我投《${song}》一票，不接受異議。`,
    style: (n, name) => `其中 ${n} 首是 ${name}。`,
    recordings: (song, a, b) => finishSentence(`《${song}》二選一。我選${beforeHan(afterHan(a))}和${afterHan(b)}`, '。'),
    discography: (artist, n, albums) => `${artist}？就聽過幾首。數了一下，${albums} 張專輯，${n} 首。`,
    live: (n, song) => `${n} 首現場版上榜。聽《${song}》這場不用搶票。`,
    remix: (n, song) => `上榜 ${n} 首混音版。你也聽《${song}》？先對一下括號裡寫什麼。`,
    long: (song, duration, rank) => rank === 1 ? `聽最多次的《${song}》長 ${time(duration, '分鐘')}。誰先切歌誰請客。` : `《${song}》長 ${time(duration, '分鐘')}，年榜排第 ${rank}。誰先切歌誰請客。`,
    decades: (song, from, latest, to, old) => old
      ? `${from} 年的《${song}》算老歌。等等，${to} 年的《${latest}》也算了？`
      : `我的新歌是 ${to} 年的《${latest}》。我的老歌是 ${from} 年的《${song}》。`,
    top: (artist, n, song) => `點了首《${song}》。再看前十，${beforeHan(artist)}還有 ${n - 1} 首在排隊。`,
    duet: (a, b, n) => `${beforeHan(a)}和${beforeHan(afterHan(b))}輪著接了 ${n} 首。誰把年榜排成了 Battle？`,
    score: (album, n, song) => `《${album}》上榜 ${n} 首。考考你，《${song}》一響是哪一幕？`,
    lead: (genre, song, artist) => `你最常聽的${beforeHan(afterHan(genre))}是${beforeHan(afterHan(artist))}的《${song}》。`,
  },
  en: {
    pick: (album, song) => `Best track on “${album}”? “${song}”. I said what I said.`,
    style: (n, name) => ` ${n} of those are ${name}.`,
    recordings: (song, a, b) => finishSentence(`Pick one version of “${song}”? I pick ${a} and ${b}`),
    discography: (artist, n, albums) => `${artist}? I know a couple of songs. Okay, ${n}. From ${albums} albums.`,
    live: (n, song) => `${n} live cuts on my chart. Best seat for “${song}”? Right here.`,
    remix: (n, song) => `${n} remixes made my chart. You like “${song}” too? Read me the bit in brackets.`,
    long: (song, duration, rank) => `“${song}” runs for ${duration} and made number ${rank} on your chart.`,
    decades: (song, from, latest, to, old) => old
      ? `“${song}” (${from}) is an oldie. Hang on, “${latest}” (${to}) is one too?`
      : `From “${song}” (${from}) to “${latest}” (${to}), you covered ${to - from} years.`,
    top: (artist, n, song) => `I picked “${song}”. Turns out ${artist} has ${n - 1} more in my top ten.`,
    duet: (a, b, n) => `${a} and ${b} trade the mic for ${n} tracks straight. Who turned my chart into a rap battle?`,
    score: (album, n, song) => `${n} tracks from “${album}”. Pop quiz. Which scene goes with “${song}”?`,
    lead: (genre, song, artist) => finishSentence(`Your top ${genre} track was “${song}” by ${artist}`),
  },
  ja: {
    pick: (album, song) => `『${album}』なら「${song}」一択。異論は認めません。`,
    style: (n, name) => `そのうち${n}曲が${name}です。`,
    recordings: (song, a, b) => `「${song}」は誰の演奏で聴く？${a}と${b}、どちらもランクイン。`,
    discography: (artist, n, albums) => `${artist}だけでアルバム${albums}枚から${n}曲がランクイン。`,
    live: (n, song) => `ライブ音源は${n}曲。いちばん聴いたのは「${song}」でした。`,
    remix: (n, song) => `リミックス${n}曲の中でいちばん聴いたのは「${song}」でした。`,
    long: (song, duration, rank) => `再生時間${duration}の「${song}」が年間${rank}位でした。`,
    decades: (song, from, latest, to) => `${from}年の「${song}」から${to}年の「${latest}」まで、${to - from}年分聴きました。`,
    top: (artist, n, song) => `トップ10に${artist}が${n}曲。いちばん上は「${song}」。`,
    duet: (a, b, n) => `${a}と${b}が${n}曲連続で交互に登場。いつからラップバトルに？`,
    score: (album, n, song) => `『${album}』から${n}曲がランクイン。いちばん聴いたのは「${song}」でした。`,
    lead: (genre, song, artist) => `${genre}でいちばん聴いたのは${artist}の「${song}」でした。`,
  },
  ko: {
    pick: (album, song) => `《${album}》에서는 무조건 ‘${song}’. 반박 안 받습니다.`,
    style: (n, name) => ` 그중 ${n}곡은 ${name} 장르예요.`,
    recordings: (song, a, b) => `‘${song}’은 누구의 연주로 들었나요? ${a}, ${b} 두 버전 모두 순위에 올랐어요.`,
    discography: (artist, n, albums) => `${artist}의 앨범 ${albums}장에서 ${n}곡이나 순위에 올랐어요.`,
    live: (n, song) => `라이브 음원 ${n}곡 중 ‘${song}’을 가장 많이 들었어요.`,
    remix: (n, song) => `리믹스 ${n}곡 중 ‘${song}’을 가장 많이 들었어요.`,
    long: (song, duration, rank) => `재생 시간이 ${duration}인 ‘${song}’이 연간 ${rank}위에 올랐어요.`,
    decades: (song, from, latest, to) => `${from}년의 ‘${song}’부터 ${to}년의 ‘${latest}’까지 ${to - from}년을 아울렀어요.`,
    top: (artist, n, song) => `톱 10에 ${artist} 곡이 ${n}곡. 그중 1위는 ‘${song}’.`,
    duet: (a, b, n) => `${a}, ${b} 둘이서 ${n}곡 연속 마이크를 주고받았어. 내 차트가 언제 랩 배틀이 됐지?`,
    score: (album, n, song) => `《${album}》에서 ${n}곡이 순위에 올랐어요. 그중 ‘${song}’을 가장 많이 들었어요.`,
    lead: (genre, song, artist) => `${genre}에서 가장 많이 들은 곡은 ${artist}의 ‘${song}’이에요.`,
  },
  fr: {
    pick: (album, song) => `Sur « ${album} », je vote « ${song} ». Le débat est clos.`,
    style: (n, name) => ` Dont ${n} titres de ${name}.`,
    recordings: (song, a, b) => `« ${song} », par qui ? Les versions de ${a} et de ${b} sont toutes les deux au classement.`,
    discography: (artist, n, albums) => `${artist} place ${n} titres dans votre classement, tirés de ${albums} albums différents.`,
    live: (n, song) => `Parmi vos ${n} titres en public, « ${song} » arrive en tête.`,
    remix: (n, song) => `« ${song} » arrive en tête des ${n} remixes de votre classement.`,
    long: (song, duration, rank) => `« ${song} » dure ${duration} et se place au rang ${rank}.`,
    decades: (song, from, latest, to) => `${to - from} ans séparent « ${song} » (${from}) et « ${latest} » (${to}).`,
    top: (artist, n, song) => `${artist} signe ${n} titres de votre top 10, avec « ${song} » en tête.`,
    duet: (a, b, n) => `${a} et ${b} se passent le micro pendant ${n} titres. Qui a organisé ce battle ?`,
    score: (album, n, song) => `« ${album} » place ${n} titres au classement. Votre préféré était « ${song} ».`,
    lead: (genre, song, artist) => finishSentence(`En ${genre}, votre titre le plus écouté est « ${song} » par ${artist}`),
  },
  es: {
    pick: (album, song) => `De «${album}» me quedo con «${song}». Se cierra el debate.`,
    style: (n, name) => ` De ellas, ${n} son de ${name}.`,
    recordings: (song, a, b) => `¿Qué versión de «${song}» prefieres? La de ${a} y la de ${b} entraron en tu lista.`,
    discography: (artist, n, albums) => `${artist} tiene ${n} temas de ${albums} álbumes distintos en tu lista.`,
    live: (n, song) => `De tus ${n} grabaciones en directo, la más escuchada fue «${song}».`,
    remix: (n, song) => `«${song}» encabeza las ${n} remezclas de tu lista.`,
    long: (song, duration, rank) => `«${song}» dura ${duration} y llegó al puesto ${rank}.`,
    decades: (song, from, latest, to) => `Hay ${to - from} años entre «${song}» (${from}) y «${latest}» (${to}).`,
    top: (artist, n, song) => `${artist} tiene ${n} temas entre tus diez primeros, con «${song}» a la cabeza.`,
    duet: (a, b, n) => `${a} y ${b} se turnan el micro ${n} temas seguidos. ¿Quién montó esta batalla de rap?`,
    score: (album, n, song) => `De las ${n} canciones de «${album}» en tu lista, la más escuchada fue «${song}».`,
    lead: (genre, song, artist) => finishSentence(`Tu canción de ${genre} más escuchada fue «${song}», de ${artist}`),
  },
};

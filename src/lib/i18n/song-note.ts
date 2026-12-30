import { nameKey, original } from '../catalog-name';
import { albumKey, isLiveVersion, shortLabel } from '../genre-reading';
import type { RankedSong, ReplayReport } from '../types';
import { formatNumber, type Locale } from './index';

interface SongNote {
  album: (count: number, title: string) => string;
  encore: string;
  returning: string;
  plays: (count: string) => string;
  guest: (artist: string) => string;
}

const spaced = (artist: string) => /^[a-z0-9]/i.test(artist) ? ` ${artist}` : artist;

const notes: Record<Locale, SongNote> = {
  zh: {
    album: (n, title) => title
      ? `《${title}》一张专辑就有 ${n} 首歌上榜，干脆单开一张榜算了。`
      : `同一张专辑有 ${n} 首歌上榜，凑一凑都能单开一张榜了。`,
    encore: '最常听的居然是现场版，好想把我的掌声也录进去。',
    returning: '这首歌去年就在榜上，明年不会还是你吧。',
    plays: n => `光这首歌就放了 ${n} 遍，反正没听腻。`,
    guest: artist => `最常听的艺人是${spaced(artist)}，单曲第一另有其人，先别说出去。`,
  },
  'zh-TW': {
    album: (n, title) => `${title ? `《${title}》` : '同一張專輯'}上榜 ${n} 首。換你，哪首排第一？`,
    encore: '最常聽的是現場版。安可不用喊，我自己按。',
    returning: '年份沒點錯，這首歌去年也上榜了。',
    plays: n => `這首歌放了 ${n} 次，每次都說「聽完這次就關」。`,
    guest: artist => `年度歌手是${spaced(artist)}，單曲第一另有其人。這頁就當沒看到。`,
  },
  en: {
    album: n => `${n} tracks from this album made my chart. Which one gets your vote?`,
    encore: 'My most played song is a live take. For an encore, I just hit replay.',
    returning: 'Right year. This song made last year’s chart, too.',
    plays: n => `I played this song ${n} times. Every one was “just one more listen.”`,
    guest: artist => `My top artist is ${artist}, but my top song is someone else’s. Let’s keep this page between us.`,
  },
  ja: {
    album: n => `このアルバムから${n}曲がランクイン。あなたならどの曲が1位？`,
    encore: 'いちばん聴いたのはライブ音源。アンコールは再生ボタンで。',
    returning: '年は合ってます。この曲は去年もランクイン。',
    plays: n => `この曲だけで${n}回再生。毎回「あと1回だけ」のつもり。`,
    guest: artist => `年間トップのアーティストは${artist}。でも1位の曲は別の人。このページは内緒。`,
  },
  ko: {
    album: n => `이 앨범에서만 ${n}곡이 차트에 올랐어요. 당신의 1위는?`,
    encore: '가장 많이 들은 곡이 라이브 버전. 앵콜은 내가 직접 누르지.',
    returning: '올해 맞아요. 이 노래는 작년 차트에도 있었어요.',
    plays: n => `이 곡만 ${n}번 들었어요. 매번 “딱 한 번만 더”였는데.`,
    guest: artist => `올해의 아티스트는 ${artist}, 1위 곡은 다른 아티스트 노래예요. 이 페이지는 비밀로 해 줘요.`,
  },
  fr: {
    album: n => `${n} titres de cet album dans mon classement. Lequel tu mets en tête ?`,
    encore: 'Mon titre le plus écouté est une version live. Pour le rappel, je rappuie sur lecture.',
    returning: 'Oui, c’est la bonne année. Ce titre y était déjà l’an dernier.',
    plays: n => `${n} écoutes rien que pour ce titre. À chaque fois, « encore une et j’arrête ».`,
    guest: artist => `Mon artiste de l’année, c’est ${artist}, mais mon titre n° 1 est de quelqu’un d’autre. On garde ça pour nous ?`,
  },
  es: {
    album: n => `${n} temas de este álbum en mi lista. ¿Cuál pondrías en primer lugar?`,
    encore: 'Mi canción más escuchada es en directo. Para el bis, le doy a repetir.',
    returning: 'Sí, es el año correcto. Esta canción ya estaba en la lista del año pasado.',
    plays: n => `${n} reproducciones solo de esta canción. Siempre «una vez más y ya».`,
    guest: artist => `Mi artista del año es ${artist}, pero mi canción número uno es de otra persona. Que no salga de aquí.`,
  },
};

export function topSongNote(report: ReplayReport, song: RankedSong, locale: Locale): string | null {
  if (song.rank !== 1) return null;
  const copy = notes[locale];
  const plays = song.history?.plays;
  if (report.tierB?.recordKind === 'plays' && plays && Number.isSafeInteger(plays) && plays >= 100) {
    return copy.plays(formatNumber(plays, locale));
  }
  if (isLiveVersion(original(song).name)) return copy.encore;
  const { pulse, verdict } = report.portrait;
  const previous = pulse.previousYear;
  if (previous?.year === report.year - 1 && previous.returningSongRanks.includes(song.rank)) return copy.returning;
  const key = albumKey(song);
  if (key) {
    const tracks = report.portrait.tracks.filter(track => albumKey(track) === key);
    if (tracks.length >= 3) return copy.album(tracks.length, shortLabel(song.albumName));
  }
  if (verdict.preference === 'classical' || verdict.preference === 'soundtrack') return null;
  const top = report.artistsAndAlbums.artists[0];
  const artist = top?.rank === 1 ? shortLabel(top.name) : '';
  const lead = top && nameKey(original(top).name);
  const credit = nameKey(original(song).artistName);
  if (!artist || !lead || !credit || credit.includes(lead) || lead.includes(credit)) return null;
  return copy.guest(artist);
}

import { finishSentence } from '../copy/display-text';
import { nameKey } from '../catalog-name';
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

const notes: Record<Locale, SongNote> = {
  zh: {
    album: (_, title) => title ? `《${title}》干脆单开一张榜算了。` : '凑一凑都能单开一张榜了。',
    encore: '好想把我的掌声也录进去。',
    returning: '明年不会还是你吧。',
    plays: n => `一首歌放了 ${n} 遍，反正没听腻。`,
    guest: artist => finishSentence(`别告诉${/^[a-z0-9]/i.test(artist) ? ' ' : ''}${artist}`, '。'),
  },
  'zh-TW': {
    album: (n, title) => `${title ? `《${title}》` : '同一張專輯'}上榜 ${n} 首。換你，哪首排第一？`,
    encore: '安可不用喊，我自己按。',
    returning: '年份沒點錯。去年也上榜了。',
    plays: n => `第 ${n} 次說「聽完這次就關」。`,
    guest: artist => `年度歌手是${/^[a-z0-9]/i.test(artist) ? ' ' : ''}${artist}。這頁就當沒看到。`,
  },
  en: {
    album: n => `${n} tracks from this album made my chart. Which one gets your vote?`,
    encore: 'For an encore, I just hit replay.',
    returning: 'Right year. This one made last year’s chart, too.',
    plays: n => `“Just one more listen.” Take ${n}.`,
    guest: artist => finishSentence(`Don’t show this page to my top artist, ${artist}`),
  },
  ja: {
    album: n => `このアルバムから${n}曲がランクイン。あなたならどの曲が1位？`,
    encore: 'アンコールは再生ボタンで。',
    returning: '年は合ってます。去年もランクイン。',
    plays: n => `「あと1回だけ」がこれで${n}回目。`,
    guest: artist => `年間トップの${artist}には、このページは内緒。`,
  },
  ko: {
    album: n => `이 앨범에서만 ${n}곡이 차트에 올랐어요. 당신의 1위는?`,
    encore: '앵콜은 내가 직접 누르지.',
    returning: '올해 맞아요. 작년 차트에도 있던 곡이에요.',
    plays: n => `“딱 한 번만 더.” 벌써 ${n}번째.`,
    guest: artist => `내 올해의 아티스트 ${artist}한테는 이 페이지 비밀로 해 줘.`,
  },
  fr: {
    album: n => `${n} titres de cet album dans mon classement. Lequel tu mets en tête ?`,
    encore: 'Pour le rappel, je rappuie sur lecture.',
    returning: 'Oui, c’est la bonne année. Ce titre y était déjà l’an dernier.',
    plays: n => `« Encore une fois et j’arrête. » Prise ${n}.`,
    guest: artist => `Mon artiste de l’année, c’est ${artist}. On lui cache cette page ?`,
  },
  es: {
    album: n => `${n} temas de este álbum en mi lista. ¿Cuál pondrías en primer lugar?`,
    encore: 'Para el bis, le doy a repetir.',
    returning: 'Sí, es el año correcto. Ya estaba en la lista del año pasado.',
    plays: n => `«Una vez más y ya». Toma ${n}.`,
    guest: artist => `Mi artista del año es ${artist}. Que no vea esta página.`,
  },
};

export function topSongNote(report: ReplayReport, song: RankedSong, locale: Locale): string | null {
  if (song.rank !== 1) return null;
  const copy = notes[locale];
  const plays = song.history?.plays;
  if (report.tierB?.recordKind === 'plays' && plays && Number.isSafeInteger(plays) && plays >= 100) {
    return copy.plays(formatNumber(plays, locale));
  }
  if (isLiveVersion(song.name)) return copy.encore;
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
  const lead = nameKey(artist);
  const credit = nameKey(song.artistName);
  if (!lead || !credit || credit.includes(lead) || lead.includes(credit)) return null;
  return copy.guest(artist);
}

import { nameKey, original, validDuration } from './catalog-name';
import { sanitizeDisplayText } from './copy/display-text';
import { olderReleaseAge } from './listening-preference';
import { chartedSongs } from './report-tracks';
import { t, type Locale } from './i18n';
import { genreNotes } from './i18n/genre-notes';
import { genreLabels, listenerNotes } from './i18n/listener-notes';
import type { ListeningGenre, ListeningTrait, Portrait, RankedSong, Subgenre } from './types';

export function shortLabel(raw: string) {
  const label = sanitizeDisplayText(raw);
  if (!nameKey(label) || /[{}《》\p{Cc}\p{Cf}]/u.test(label)) return '';
  if (/^(?:unknown (?:song|track)|various artists|未命名曲目|未知歌曲|群星)$/i.test(label)) return '';
  const width = label.replace(/[^\x00-\x7f]/gu, '  ').length;
  return width <= 22 ? label : '';
}

export function rankedPair(a: RankedSong, b: RankedSong) {
  return {
    label: `#${a.rank}, #${b.rank}`, value: `${a.releaseYear}, ${b.releaseYear}`,
    detail: sanitizeDisplayText(`${a.name}, ${b.name}`),
  };
}

function groupBy(tracks: RankedSong[], key: (track: RankedSong) => string) {
  const groups = new Map<string, RankedSong[]>();
  for (const song of tracks) {
    const id = key(song);
    if (!id) continue;
    const group = groups.get(id);
    if (group) group.push(song);
    else groups.set(id, [song]);
  }
  return [...groups.values()].sort((a, b) => b.length - a.length || a[0].rank - b[0].rank);
}

export function albumKey(track: RankedSong) {
  const song = original(track);
  const name = nameKey(song.albumName);
  if (!name || / - single$/u.test(name)) return '';
  const artist = nameKey(song.artistName);
  return song.albumId || (artist ? JSON.stringify([artist, name]) : '');
}

type Reading = Pick<Portrait['verdict'], 'aside' | 'example' | 'recordRanks'> & { trait?: ListeningTrait; fact?: string };

const live = /(?:[(（\[]|\s[-–]\s)(?:live\b|现场版?|現場版?|ライブ|라이브|en vivo|en directo)/iu;
const remix = /(?:[(（\[]|\s[-–]\s)[^()（）\[\]]*(?:\bremix\b|混音版|リミックス|리믹스)/iu;

export function isLiveVersion(name: string) {
  return live.test(name);
}

export function genreReading(
  genre: ListeningGenre, tracks: RankedSong[], ranks: number[], style: Subgenre | null, year: number, locale: Locale,
): Reading | null {
  const selected = new Set(ranks);
  const songs = tracks.filter(song => selected.has(song.rank));
  if (!songs.length) return null;
  const notes = genreNotes[locale];
  const examples = (label: string, entries: RankedSong[], pictured = entries) => ({
    recordRanks: pictured.map(song => song.rank),
    example: {
      label, value: t('slide07.songs', { count: entries.length }, locale),
      detail: entries.map(song => `#${song.rank}`).join(', '),
    },
  });

  if (genre === 'jazz' || genre === 'blues' || genre === 'folk' || genre === 'soul') {
    const takes = groupBy(songs, song => {
      const writer = nameKey(original(song).composerName);
      const title = nameKey(shortLabel(original(song).name));
      return writer && title ? JSON.stringify([writer, title]) : '';
    });
    for (const [first, ...others] of takes) {
      const a = shortLabel(first.artistName);
      const other = others.find(song => shortLabel(song.artistName)
        && nameKey(original(song).artistName) !== nameKey(original(first).artistName));
      if (a && other) {
        const b = shortLabel(other.artistName);
        const title = shortLabel(first.name);
        return {
          aside: notes.recordings(title, a, b), recordRanks: [first.rank, other.rank],
          example: { label: title, value: `#${first.rank}, #${other.rank}`, detail: `${a}, ${b}` },
        };
      }
    }
  }

  for (const [trait, pattern, version] of [['remixFan', remix, 'remix'], ['liveFan', live, 'live']] as const) {
    const versions = tracks.filter(song => pattern.test(original(song).name));
    const matching = versions.filter(song => selected.has(song.rank));
    if (matching.length < Math.max(5, songs.length / 3) || versions[0] !== matching[0]) continue;
    const title = shortLabel(versions[0].name.split(pattern)[0].trim());
    if (title) return {
      trait, aside: notes[version](versions.length, title), fact: notes.facts?.[version](versions.length),
      ...examples(title, versions, [versions[0]]),
    };
  }

  if (genre === 'hipHop' && songs.length >= 5) {
    const a = shortLabel(songs[0].artistName);
    const b = shortLabel(songs[1].artistName);
    const pair = [nameKey(original(songs[0]).artistName), nameKey(original(songs[1]).artistName)];
    if (a && b && pair[0] !== pair[1]) {
      const end = songs.findIndex((song, index) =>
        song.rank !== index + 1 || nameKey(original(song).artistName) !== pair[index % 2]);
      const streak = end < 0 ? songs : songs.slice(0, end);
      if (streak.length >= 5) {
        return { aside: notes.duet(a, b, streak.length), ...examples(`${a}, ${b}`, streak) };
      }
    }
  }

  const [artistSongs] = groupBy(songs, song => nameKey(shortLabel(original(song).artistName)));
  if (artistSongs?.length >= Math.max(5, songs.length * 0.16)) {
    const artist = shortLabel(artistSongs[0].artistName);
    const key = nameKey(original(artistSongs[0]).artistName);
    const known = tracks.filter(song => nameKey(original(song).artistName) === key && albumKey(song));
    const pictured = known.filter(song => selected.has(song.rank));
    const albums = new Set(known.map(albumKey));
    if (artist && albums.size >= 3 && pictured.length >= 5) return {
      trait: 'superfan', aside: notes.discography(artist, known.length, albums.size),
      fact: notes.facts?.discography(artist, known.length, albums.size), ...examples(artist, known, pictured),
    };
  }

  const chart = chartedSongs(tracks);
  const top = chart.filter(song => song.rank <= 10 && selected.has(song.rank));
  if (genre === 'electronic' || genre === 'ambient' || genre === 'dance' || genre === 'jazz') {
    const extended = top.find(song => validDuration(song) && song.durationInMillis > 360_000 && shortLabel(song.name));
    if (extended) {
      const seconds = Math.floor(extended.durationInMillis / 1000);
      const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      const title = shortLabel(extended.name);
      return {
        aside: notes.long(title, duration, extended.rank), recordRanks: [extended.rank],
        example: { label: title, value: `#${extended.rank}`, detail: sanitizeDisplayText(extended.artistName) },
      };
    }
  }

  const dated = songs.filter(song => song.releaseYear > 1900 && song.releaseYear <= year && shortLabel(song.name));
  const first = dated.reduce<RankedSong | undefined>((a, b) => !a || b.releaseYear < a.releaseYear ? b : a, undefined);
  const last = dated.reduce<RankedSong | undefined>((a, b) => !a || b.releaseYear > a.releaseYear ? b : a, undefined);
  if (first && last && last.releaseYear - first.releaseYear >= 15 && nameKey(first.name) !== nameKey(last.name)) {
    const isOld = (song: RankedSong) => song.releaseYear > 1900 && song.releaseYear <= year - olderReleaseAge;
    const nostalgic = songs.filter(isOld).length >= songs.length * 0.75;
    if (nostalgic || ['rock', 'metal', 'blues', 'folk', 'country', 'alternative'].includes(genre)) return {
      trait: nostalgic ? 'nostalgic' : undefined,
      fact: nostalgic ? t('slide09.earlier', {
        total: tracks.length, count: tracks.filter(isOld).length, year: year - olderReleaseAge + 1,
      }, locale) : undefined,
      aside: notes.decades(shortLabel(first.name), first.releaseYear, shortLabel(last.name), last.releaseYear, last.releaseYear <= year - olderReleaseAge),
      example: rankedPair(first, last), recordRanks: [first.rank, last.rank],
    };
  }

  const [hits] = groupBy(top, song => nameKey(shortLabel(original(song).artistName)));
  const artist = hits?.length >= 3 ? shortLabel(hits[0].artistName) : '';
  const sameArtistOutsideGenre = artist && chart.some(song =>
    song.rank <= 10 && !selected.has(song.rank) && nameKey(original(song).artistName) === nameKey(original(hits[0]).artistName));
  const hit = artist && !sameArtistOutsideGenre ? shortLabel(hits[0].name) : '';
  const [featured] = groupBy(chart.filter(song => song.rank <= 50 && selected.has(song.rank)), albumKey);
  if (featured?.length >= 3 && shortLabel(featured[0].albumName)) {
    const key = albumKey(featured[0]);
    const album = tracks.filter(song => albumKey(song) === key);
    const title = shortLabel(featured[0].albumName);
    const pick = shortLabel(album[0].name);
    if (genre === 'soundtrack' && pick) {
      return { aside: notes.score(title, album.length, pick), ...examples(title, album, [album[0]]) };
    }
    const limit = chart.filter(song => song.rank <= 50).length;
    if ((genre !== 'hipHop' || !hit) && featured.length >= Math.max(5, limit * 0.18)) {
      const front = chart.filter(song => song.rank <= 50 && albumKey(song) === key);
      const listener = listenerNotes[locale];
      const aside = pick && nameKey(title) !== nameKey(pick)
        ? notes.pick(title, pick)
        : listener.album(title, front.length, limit);
      const fact = (listener.facts ?? listener).album(title, front.length, limit);
      return { trait: 'albumFan', aside, fact, ...examples(title, front, [album[0]]) };
    }
  }

  if (hit) {
    return { aside: notes.top(artist, hits.length, hit, hits[0].rank), ...examples(artist, hits, [hits[0]]) };
  }

  const [lead] = songs;
  const title = shortLabel(lead.name);
  const leadArtist = shortLabel(lead.artistName);
  if (!title || !leadArtist) return null;
  return {
    aside: notes.lead(style ?? genreLabels[locale][genre], title, leadArtist),
    recordRanks: [lead.rank],
    example: { label: title, value: `#${lead.rank}`, detail: leadArtist },
  };
}

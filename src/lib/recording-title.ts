import { canonical, nameKey } from './catalog-name';
import { classifyGenre, primaryGenre } from './listening-preference';
import type { RankedSong } from './types';

const workNumber = /,\s*(?:(?:BWV|HWV|TWV|RV|WoO|KV|Hob|Opp?|Wq|WAB|Sz|BB|FP|TrV|[KDSLMHBP])\b\.?\s*(?:[IVX]+[a-z]?:)?\d+[a-z]?(?:\s*[-–/]\s*\d+[a-z]?)?(?:,?\s*Nos?\.?\s*\d+)?)(?=$|[\s:,;("“'’])/iu;

const sharedNames = new Set(`
  sonata sonatas sonatina sonatinas sonate sonaten sonates concerto concertos concerti konzert symphony symphonies symphonie sinfonia sinfonias sinfonie
  quartet quartets quatuor quintet sextet septet octet trio trios duo duos suite suites partita partitas
  prelude preludes praeludium fugue fugues fuga etude etudes study studies nocturne nocturnes mazurka mazurkas waltz waltzes valse valses
  ballade ballades impromptu impromptus scherzo scherzos rondo toccata toccatas fantasia fantasias fantasy fantasie fantaisie
  polonaise polonaises minuet variation variations theme invention inventions bagatelle bagatelles capriccio caprice caprices
  intermezzo intermezzi rhapsody rhapsodies romance romances serenade serenades divertimento overture mass requiem missa cantata cantatas motet motets
  lied lieder song songs melodies piece pieces stucke klavierstucke dance dances march marches album book livre heft grand grande petite
  moments moment musicaux musical lyric slavonic hungarian sacred concert
  piano klavier klaviersonate violin violins viola cello violoncello violon violoncelle flute oboe clarinet bassoon horn trumpet organ orgel
  harpsichord guitar harp orchestra string strings keyboard keyboards solo unaccompanied accompanied winds wind
  major minor majeur mineur dur moll flat sharp bemol diese
  the and for with from sur pour fur und mit des les aux
  two three four five six seven eight nine ten twelve
`.trim().split(/\s+/));

const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

function identifiesWork(title: string) {
  const words = fold(title).match(/\p{L}+/gu) ?? [];
  return words.every(word => /^[a-zßæœøđł]+$/u.test(word)) && words.some(word => word.length > 2 && !sharedNames.has(word));
}

type Recording = Pick<RankedSong, 'id' | 'name' | 'artistName' | 'albumName' | 'releaseYear' | 'genreNames' | 'workName'>;

function splitNumber(song: Recording) {
  const genre = primaryGenre(song.genreNames);
  if (!song.workName && (!genre || classifyGenre(canonical(genre)).family !== 'classical')) return null;
  const match = workNumber.exec(song.name);
  if (!match) return null;
  const title = song.name.slice(0, match.index) + song.name.slice(match.index + match[0].length);
  return { title, number: canonical(match[0]) };
}

export function recordingTitle(song: Recording, tracks: readonly Recording[]) {
  const parts = splitNumber(song);
  if (!parts || !identifiesWork(parts.title.split(':')[0])) return song.name;
  const key = canonical(parts.title);
  const ambiguous = tracks.some(track => {
    const other = splitNumber(track);
    return other !== null && other.number !== parts.number && canonical(other.title) === key;
  });
  return ambiguous ? song.name : parts.title;
}

const recorded = /\b(1[89]\d{2}|20\d{2})\s+(?:(?:live|studio|digital|analog(?:ue)?|mono|stereo)\s+)*recordings?\b|\brecorded\s+(?:in\s+)?(1[89]\d{2}|20\d{2})\b/iu;

function edition({ albumName, releaseYear }: Recording) {
  const match = recorded.exec(albumName);
  if (match) return { kind: 'recorded', year: Number(match[1] ?? match[2]) } as const;
  return releaseYear > 0 ? { kind: 'released', year: releaseYear } as const : null;
}

export function versionYear(song: Recording, tracks: readonly Recording[]) {
  const own = edition(song);
  const artist = nameKey(song.artistName);
  if (!own || !artist) return null;
  const title = canonical(song.name);
  const distinct = tracks.some(track => track.id !== song.id && canonical(track.name) === title
    && nameKey(track.artistName) === artist && (edition(track)?.year ?? own.year) !== own.year);
  return distinct ? own : null;
}

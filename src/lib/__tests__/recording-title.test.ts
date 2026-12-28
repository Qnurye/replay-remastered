import { expect, it } from 'vitest';
import { recordingTitle, versionYear } from '../recording-title';

let id = 0;
const take = (name: string, rest: Partial<Parameters<typeof recordingTitle>[0]> = {}) => ({
  id: String(++id), name, artistName: 'Performer', albumName: 'Record', releaseYear: 1982, genreNames: ['Classical'], ...rest,
});

it.each([
  ['Goldberg Variations, BWV 988: Variation 1', 'Goldberg Variations: Variation 1'],
  ['Kreisleriana, Op. 16: I. Äußerst bewegt', 'Kreisleriana: I. Äußerst bewegt'],
  ['Gaspard de la nuit, M. 55: I. Ondine', 'Gaspard de la nuit: I. Ondine'],
  ['Piano Sonata No. 14 in C-Sharp Minor, Op. 27, No. 2 "Moonlight": I. Adagio', 'Piano Sonata No. 14 in C-Sharp Minor "Moonlight": I. Adagio'],
])('drops the catalogue number when %s is already recognizable', (name, title) => {
  expect(recordingTitle(take(name), [])).toBe(title);
});

it.each([
  'Piano Sonata No. 8 in B-Flat Major, Op. 84: II. Andante sognando',
  'Violin Sonata No. 1 in G Minor, BWV 1001: I. Adagio',
  'Études, Op. 10: No. 3 in E Major',
  'Lyric Pieces, Op. 43: No. 1',
  'Klavierstücke, D. 946: No. 1',
  '哥德堡变奏曲, BWV 988：咏叹调',
  'Gnossienne No. 1',
])('keeps %s intact when the number may tell works apart', name => {
  expect(recordingTitle(take(name), [])).toBe(name);
});

it('keeps the number when another ranked work would share the shortened title', () => {
  const song = take('Moonrise, Op. 4: I. Lento');
  expect(recordingTitle(song, [song, take(song.name)])).toBe('Moonrise: I. Lento');
  expect(recordingTitle(song, [song, take('Moonrise, Op. 9: I. Lento')])).toBe(song.name);
});

it('leaves numbers in titles outside classical music alone', () => {
  const name = 'Gemini, Op. 2';
  expect(recordingTitle(take(name, { genreNames: ['K-Pop'] }), [])).toBe(name);
});

it('labels a year only when the same performer has two versions of a track', () => {
  const name = 'Goldberg Variations, BWV 988: Aria';
  const early = take(name, { artistName: 'Glenn Gould', albumName: 'Bach (1955 Recording)', releaseYear: 1956 });
  const late = take(name, { artistName: 'Glenn Gould', albumName: 'Bach (1981 Digital Recording)' });
  const reissue = take(name, { artistName: 'Glenn Gould', albumName: 'Bach (2015 Remastered)', releaseYear: 2015 });
  const other = take(name, { artistName: 'András Schiff', releaseYear: 2003 });
  expect(versionYear(late, [late, other])).toBeNull();
  expect(versionYear(late, [late, { ...late, id: 'duplicate' }])).toBeNull();
  expect(versionYear(early, [early, late, other])).toEqual({ kind: 'recorded', year: 1955 });
  expect(versionYear(late, [early, late])).toEqual({ kind: 'recorded', year: 1981 });
  expect(versionYear(reissue, [late, reissue])).toEqual({ kind: 'released', year: 2015 });
  expect(versionYear({ ...reissue, releaseYear: 0 }, [late, reissue])).toBeNull();
});

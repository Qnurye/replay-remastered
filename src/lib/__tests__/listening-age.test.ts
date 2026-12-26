import { expect, it } from 'vitest';
import { listeningAge } from '../listening-age';

const repeat = (year: number, count: number) => Array<number>(count).fill(year);

it('adds 18 to the distance between the report year and the average year', () => {
  expect(listeningAge([1998, 2004, 2010, 2016, 2022], 5, 2026)).toEqual({
    meanYear: 2010, birthYear: 2010, recordingAge: 16, listeningAge: 34, basis: 'release',
  });
});

it.each([
  ['no tracks', 0, 0, false],
  ['four of four tracks', 4, 4, false],
  ['five of eight tracks', 5, 8, true],
  ['five of nine tracks', 5, 9, false],
  ['eleven of twenty tracks', 11, 20, false],
  ['twelve of twenty tracks', 12, 20, true],
])('needs five dated tracks and 60% coverage: %s', (_, dated, total, available) => {
  const result = listeningAge(repeat(2010, dated), total, 2026);
  expect(result).toEqual(available
    ? { meanYear: 2010, birthYear: 2010, recordingAge: 16, listeningAge: 34, basis: 'release' }
    : { meanYear: null, birthYear: null, recordingAge: null, listeningAge: null, basis: 'release' });
});

it('rounds a tied average up to the later year', () => {
  expect(listeningAge([...repeat(2010, 3), ...repeat(2011, 3)], 6, 2026))
    .toMatchObject({ meanYear: 2010.5, birthYear: 2011, recordingAge: 15, listeningAge: 33 });
});

it.each([
  [1950, 94],
  [1949, 95],
  [1948, 95],
  [1901, 95],
])('caps release ages at 95: %i', (year, age) => {
  expect(listeningAge(repeat(year, 5), 5, 2026))
    .toMatchObject({ birthYear: year, recordingAge: 2026 - year, listeningAge: age });
});

it('never reports an age below 16', () => {
  expect(listeningAge(repeat(2030, 5), 5, 2026)).toMatchObject({ recordingAge: -4, listeningAge: 16 });
});

it.each([
  ['one match lifts the cap but keeps the release basis', 5, 1, 'release'],
  ['two matches stay below the minimum of three', 5, 2, 'release'],
  ['three matches of twelve reach a quarter', 12, 3, 'composition'],
  ['three matches of thirteen miss a quarter', 13, 3, 'release'],
  ['four matches of thirteen reach a quarter', 13, 4, 'composition'],
])('leaves classical ages uncapped: %s', (_, dated, matched, basis) => {
  expect(listeningAge(repeat(1808, dated), dated, 2026, matched))
    .toEqual({ meanYear: 1808, birthYear: 1808, recordingAge: 218, listeningAge: 236, basis });
});

it('keeps the composition basis when coverage is insufficient', () => {
  expect(listeningAge(repeat(1808, 5), 20, 2026, 3)).toEqual({
    meanYear: null, birthYear: null, recordingAge: null, listeningAge: null, basis: 'composition',
  });
});

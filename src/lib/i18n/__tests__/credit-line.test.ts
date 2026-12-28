import { expect, it } from 'vitest';
import { creditLine, creditPhrases } from '../credit-line';
import { LOCALE_LIST } from '../messages';

it.each([
  ['zh', '由 3 组演奏者演绎的 17 首作品', '由 1 组演奏者演绎的 1 首作品'],
  ['zh-TW', '由 3 組演奏者演繹的 17 首作品', '由 1 組演奏者演繹的 1 首作品'],
  ['en', '17 tracks performed by 3 artists', '1 track performed by 1 artist'],
  ['ja', '3 組が演奏した 17 曲', '1 組が演奏した 1 曲'],
  ['ko', '연주자 3팀이 연주한 17곡', '연주자 1팀이 연주한 1곡'],
  ['fr', '17 titres interprétés par 3 artistes', '1 titre interprété par 1 artiste'],
  ['es', '17 temas interpretados por 3 artistas', '1 tema interpretado por 1 artista'],
] as const)('counts tracks and performers in one %s phrase', (locale, many, one) => {
  expect(creditLine(17, 3, locale)).toBe(many);
  expect(creditLine(1, 1, locale)).toBe(one);
});

it.each(LOCALE_LIST)('omits missing counts and makes no chart claim in $value', ({ value: locale }) => {
  const empty = creditLine(0, 0, locale);
  const solo = creditLine(4, 0, locale);
  expect(empty).not.toMatch(/\d/);
  expect(solo.match(/\d+/g)).toEqual(['4']);
  expect(creditPhrases(4, 0, locale).flatMap(({ detail }) => detail ?? [])).toEqual(['tracks']);
  for (const line of [empty, solo, creditLine(4, 2, locale)]) {
    expect(line).toBe(line.trim());
    expect(line).not.toMatch(/[{}\u00b7.。]/);
    expect(line).not.toMatch(/榜|chart|チャート|차트|classement|lista/i);
  }
});

it.each(LOCALE_LIST)('keeps one control for each count in $value', ({ value: locale }) => {
  const controls = creditPhrases(17, 3, locale).flatMap(({ text, detail }) => detail ? [[detail, text.match(/\d+/)?.[0]]] : []);
  expect(controls).toHaveLength(2);
  expect(Object.fromEntries(controls)).toEqual({ tracks: '17', performers: '3' });
});

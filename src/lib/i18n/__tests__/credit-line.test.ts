import { expect, it } from 'vitest';
import { creditLine, creditPhrases } from '../credit-line';
import { LOCALE_LIST } from '../messages';

it.each([
  ['zh', '榜上有 17 首作品，由 3 组演奏者演绎。', '榜上有 1 首作品，由 1 组演奏者演绎。'],
  ['zh-TW', '榜上有 17 首作品，由 3 組演奏者演繹。', '榜上有 1 首作品，由 1 組演奏者演繹。'],
  ['en', '17 tracks on your chart, performed by 3 artists.', '1 track on your chart, performed by 1 artist.'],
  ['ja', 'チャートに 17 曲、演奏は 3 組。', 'チャートに 1 曲、演奏は 1 組。'],
  ['ko', '차트에 오른 17곡, 연주자 3팀의 연주.', '차트에 오른 1곡, 연주자 1팀의 연주.'],
  ['fr', '17 titres au classement, interprétés par 3 artistes.', '1 titre au classement, interprété par 1 artiste.'],
  ['es', '17 temas en tu lista, interpretados por 3 artistas.', '1 tema en tu lista, interpretado por 1 artista.'],
] as const)('counts tracks and performers in one %s sentence', (locale, many, one) => {
  expect(creditLine(17, 3, locale)).toBe(many);
  expect(creditLine(1, 1, locale)).toBe(one);
});

it.each(LOCALE_LIST)('omits missing counts and closes each sentence in $value', ({ value: locale }) => {
  const empty = creditLine(0, 0, locale);
  const solo = creditLine(4, 0, locale);
  expect(empty).not.toMatch(/\d/);
  expect(solo.match(/\d+/g)).toEqual(['4']);
  expect(creditPhrases(4, 0, locale).flatMap(({ detail }) => detail ?? [])).toEqual(['tracks']);
  for (const line of [empty, solo, creditLine(4, 2, locale)]) {
    expect(line).toBe(line.trim());
    expect(line).toMatch(['zh', 'zh-TW', 'ja'].includes(locale) ? /。$/ : /\.$/);
    expect(line).not.toMatch(/[{}\u00b7]/);
  }
});

it.each(LOCALE_LIST)('keeps one control for each count in $value', ({ value: locale }) => {
  const controls = creditPhrases(17, 3, locale).filter(({ detail }) => detail);
  expect(controls.map(({ detail }) => detail)).toEqual(['tracks', 'performers']);
  expect(controls.map(({ text }) => text.match(/\d+/)?.[0])).toEqual(['17', '3']);
});

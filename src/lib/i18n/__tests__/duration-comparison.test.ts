import { expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import type { RankedSong } from '../../types';
import { durationComparison } from '../duration-comparison';
import { LOCALE_LIST, type Locale } from '../index';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const [first, second] = buildReplayReport(demo.dataset).topSongs;
const song = (base: RankedSong, name: string, seconds: number, extra: Partial<RankedSong> = {}): RankedSong =>
  ({ ...base, name, durationInMillis: seconds * 1000, estimatedDuration: undefined, ...extra });
const longest = song(first, '长歌名', 517);
const shortest = song(second, '短歌名', 142);
const sentence = (...args: Parameters<typeof durationComparison>) =>
  durationComparison(...args)?.join('').replaceAll('\u00a0', ' ');

it.each<[Locale, string]>([
  ['zh', '《长歌名》8 分 37 秒，可以循环《短歌名》3 次。'],
  ['zh-TW', '《长歌名》8 分 37 秒，可以循環《短歌名》3 次。'],
  ['en', '“长歌名” runs 8:37, long enough to play “短歌名” 3 times.'],
  ['ja', '「长歌名」は8分37秒、「短歌名」を3回聴ける長さ。'],
  ['ko', '‘长歌名’ 8분 37초, ‘短歌名’ 3번 들을 수 있는 시간.'],
  ['fr', '«\u202f长歌名\u202f» dure 8:37, de quoi écouter «\u202f短歌名\u202f» 3 fois.'],
  ['es', '«长歌名» dura 8:37, suficiente para escuchar «短歌名» 3 veces.'],
])('names both songs in one sentence for %s', (locale, line) => {
  expect(sentence(longest, shortest, locale)).toBe(line);
});

it.each([
  [480, '《长歌名》8 分钟，可以循环《短歌名》3 次。'],
  [3600, '《长歌名》1 小时，可以循环《短歌名》25 次。'],
  [3725, '《长歌名》1 小时 2 分 5 秒，可以循环《短歌名》26 次。'],
])('spells %i seconds without empty units', (seconds, line) => {
  expect(sentence(song(first, '长歌名', seconds), shortest, 'zh')).toBe(line);
});

it.each(LOCALE_LIST)('separates both titles, the length and the plays in $value', ({ value: locale }) => {
  const [title, , length, , , plays] = durationComparison(longest, shortest, locale)!;
  expect(title).toContain('长歌名');
  expect(length).toMatch(/^8.*37.*[,，、]$/);
  expect(plays).toMatch(/^歌名.*3/);
});

it.each([
  ['Feather', '', '《Feather》3 次。'],
  ['晴天', '', '《晴天》3 次。'],
  ['夜空中最亮的星', '《夜空中最亮', '的星》3 次。'],
  ['Song 2 (Live at Budokan)', '《Song 2 (Live at ', 'Budokan)》3 次。'],
  ['真夜中のドア〜Stay With Me', '《真夜中のドア〜Stay With ', 'Me》3 次。'],
])('keeps the last word of %s with its plays', (name, start, end) => {
  const parts = durationComparison(longest, song(second, name, 142), 'zh')!;
  expect(parts.slice(4).map(part => part.replaceAll('\u00a0', ' '))).toEqual([start, end, '']);
});

it.each(LOCALE_LIST)('never breaks a spelled length across lines in $value', ({ value: locale }) => {
  const [, , length] = durationComparison(song(first, '长歌名', 3725), shortest, locale)!;
  expect(length).not.toContain(' ');
});

it('marks estimated lengths and the plays derived from them', () => {
  const estimated = { estimatedDuration: true };
  expect(sentence(song(first, '长歌名', 517, estimated), shortest, 'zh')).toBe('《长歌名》≈8 分 37 秒，可以循环《短歌名》≈3 次。');
  expect(sentence(longest, song(second, '短歌名', 142, estimated), 'zh')).toBe('《长歌名》8 分 37 秒，可以循环《短歌名》≈3 次。');
});

it.each(LOCALE_LIST)('stays silent without two distinct, measurable songs in $value', ({ value: locale }) => {
  expect(durationComparison(longest, longest, locale)).toBeNull();
  expect(durationComparison(longest, song(second, ' 长歌名 ', 142), locale)).toBeNull();
  expect(durationComparison(longest, song(second, ' ', 142), locale)).toBeNull();
  expect(durationComparison(longest, song(second, '短歌名', 0), locale)).toBeNull();
  expect(durationComparison(longest, song(second, '短歌名', Number.NaN), locale)).toBeNull();
  expect(durationComparison(longest, song(second, '短歌名', 300), locale)).toBeNull();
  const line = sentence(longest, shortest, locale)!;
  expect(line).toMatch(['zh', 'zh-TW', 'ja'].includes(locale) ? /。$/ : /\.$/);
  expect(line).not.toContain('\u00b7');
});

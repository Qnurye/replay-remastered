import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clockHeadline, hourPhrase, monthName, pulseHeadline } from '../../i18n/listening-copy';
import { clockRangeLabel } from '../../i18n/clock';
import { listeningNotes } from '../../i18n/listening-notes';
import { genreLabels } from '../../i18n/listener-notes';
import { listenerTitles } from '../../i18n/listener-titles';
import { MESSAGES } from '../../i18n/__tests__/catalog';
import { APP_TITLE } from '../../season';
import { fontFamilies } from '../font-stacks';

const folder = 'src/lib/styles/fonts/';
const sheets = ['subsets.css', 'mono.css'].map(file => readFileSync(folder + file, 'utf8')).join('\n');
const ranges = new Map<string, Set<string>>();

for (const [, file, points] of sheets.matchAll(/url\('\.\/([^']+\.woff2)'\)[^;]*;\s*unicode-range: ([^;]+);/g)) {
  const characters = new Set<string>();
  for (const [, first, last] of points.matchAll(/U\+([A-F0-9]+)(?:-([A-F0-9]+))?/g)) {
    const end = parseInt(last ?? first, 16);
    for (let point = parseInt(first, 16); point <= end; point++) {
      characters.add(String.fromCodePoint(point));
    }
  }
  ranges.set(file, characters);
}

it('keeps Traditional Chinese in the same script when native or web fonts are missing', () => {
  const families = fontFamilies('zh-TW');
  for (const role of ['body', 'ui', 'mono', 'display', 'heavy'] as const) {
    const family = families[role];
    expect(family).toMatch(/PingFang TC.*PingFang HK.*Microsoft JhengHei.*Noto Sans CJK TC.*Replay Text TC.*Replay Catalog TC.*Noto Sans TC/);
    expect(family).not.toMatch(/PingFang SC|CJK SC|Hiragino|Apple SD Gothic Neo|"Replay Catalog"/);
  }
  expect(families.display).toMatch(/Songti TC.*PMingLiU.*Noto Serif CJK TC.*Replay Display TC/);
  expect(fontFamilies('zh').body).not.toContain('Replay Catalog TC');
});

it('keeps the first paint independent of the large catalog fonts', () => {
  const imprint = ranges.get('imprint.woff2')!;
  const heavy = new Set([...ranges.get('inter-latin-900-normal.woff2')!, ...ranges.get('inter-latin-900-normal-extra.woff2')!]);
  expect([...APP_TITLE].every(c => imprint.has(c))).toBe(true);
  for (const messages of Object.values(MESSAGES)) {
    const latin = [...messages['landing.questionFallback']].filter(c => c.charCodeAt(0) < 0x3000);
    expect(latin.filter(c => !heavy.has(c))).toEqual([]);
  }
  for (const file of ranges.keys()) {
    const data = readFileSync(folder + file);
    expect(data.toString('ascii', 0, 4), file).toBe('wOF2');
    if (file.endsWith('-start.woff2')) expect(data.length, file).toBeLessThan(16 * 1024);
  }
});

it.each([
  ['zh', 'sc'], ['zh-TW', 'tc'], ['ja', 'jp'], ['ko', 'kr'],
] as const)('covers %s copy in non-overlapping local subsets', (locale, code) => {
  const copy = MESSAGES[locale];
  const start = ranges.get('sans-' + code + '-start.woff2')!;
  const body = ranges.get('sans-' + code + '.woff2')!;
  const eastAsian = (text: string) => [...new Set([...text].filter(c => c.charCodeAt(0) >= 0x3000))];
  const heavy = new Set([...ranges.get('black-' + code + '.woff2')!, ...ranges.get('black-' + code + '-start.woff2')!]);
  const posterInk = ranges.get('black-' + code + '-poster.woff2')!;
  expect([...posterInk].filter(c => heavy.has(c))).toEqual([]);
  const heavyHeading = ranges.get('black-' + code + '-start.woff2')!;
  const display = ['-stats', '-ribbon', ''].map(suffix => ranges.get(`serif-${code}${suffix}.woff2`)!);
  const composerHeading = eastAsian(copy['chapter.composers']);
  expect(display.some(face => composerHeading.every(c => face.has(c)))).toBe(true);
  const posterLabels = eastAsian([
    copy['chapter.composers'], copy['slide08.kicker'],
    copy['poster.artistUnit'], copy['poster.chartSong'], copy['poster.chartSongs'],
    copy['poster.ageValue'], copy['slide01.heroUnit'], copy['slide01.heroSingleUnit'],
    ...Array.from({ length: 24 }, (_, hour) => hourPhrase(hour, locale)),
    ...Array.from({ length: 12 }, (_, month) => monthName(month, locale)),
  ].join(''));
  expect(posterLabels.filter(c => !heavy.has(c) && !posterInk.has(c))).toEqual([]);
  expect(posterLabels.filter(c => !display.some(face => face.has(c)))).toEqual([]);
  const headlines = [
    ...Array.from({ length: 24 }, (_, hour) => clockHeadline(hour, locale)),
    ...Array.from({ length: 12 }, (_, month) => pulseHeadline(month, locale)),
    ...Object.values(genreLabels[locale]),
    locale.startsWith('zh') ? '醉酒' : '',
  ].join('');
  expect(eastAsian(headlines).filter(c => !display.some(face => face.has(c)))).toEqual([]);
  expect([...'0123456789'].filter(c => !ranges.get('instrument-serif-latin-400-normal.woff2')!.has(c))).toEqual([]);
  const titles = eastAsian(Object.values(listenerTitles[locale]).join(''));
  expect(titles.filter(c => !heavy.has(c) || !display.some(face => face.has(c)))).toEqual([]);
  expect(readFileSync(folder + 'black-' + code + '.woff2').length).toBeLessThan(48 * 1024);
  expect([...body].filter(c => start.has(c))).toEqual([]);
  expect(eastAsian(copy['landing.questionFallback']).filter(c => !heavyHeading.has(c))).toEqual([]);
  const bodyCopy = [
    ...Object.values(copy),
    ...Object.values(listeningNotes[locale]),
    ...Array.from({ length: 24 }, (_, hour) => clockRangeLabel([hour], locale)),
    clockRangeLabel([23, 0], locale),
  ].join('');
  expect(eastAsian(bodyCopy).filter(c => !start.has(c) && !body.has(c))).toEqual([]);
});

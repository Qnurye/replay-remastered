import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clockHeadline, hourPhrase, monthName, pulseHeadline } from '../../i18n/listening-copy';
import { clockLabels, clockRangeLabel } from '../../i18n/clock';
import { listeningNotes } from '../../i18n/listening-notes';
import { genreLabels } from '../../i18n/listener-notes';
import { listenerTitles } from '../../i18n/listener-titles';
import { MESSAGES } from '../../i18n/__tests__/catalog';
import { APP_TITLE } from '../../season';
import { fontFamilies } from '../font-stacks';

const folder = 'src/lib/styles/fonts/';
const sheets = ['subsets.css', 'mono.css'].map(file => readFileSync(folder + file, 'utf8')).join('\n');
const ranges = new Map<string, Set<string>>();

function charactersIn(points: string) {
  const characters = new Set<string>();
  for (const [, first, last] of points.matchAll(/U\+([A-F0-9]+)(?:-([A-F0-9]+))?/g)) {
    const end = parseInt(last ?? first, 16);
    for (let point = parseInt(first, 16); point <= end; point++) {
      characters.add(String.fromCodePoint(point));
    }
  }
  return characters;
}

for (const [, file, points] of sheets.matchAll(/url\('\.\/([^']+\.woff2)'\)[^;]*;\s*unicode-range: ([^;]+);/g)) {
  const chars = charactersIn(points);
  for (const char of ranges.get(file) ?? []) chars.add(char);
  ranges.set(file, chars);
}

it('keeps Simplified Chinese titles in serif faces before falling back to body fonts', () => {
  for (const locale of ['zh', 'en', 'es', 'fr'] as const) {
    for (const usage of ['interface', 'catalog'] as const) {
      const { display, ...others } = fontFamilies(locale, usage);
      expect(display).toMatch(/Songti SC.*Replay Display SC.*Replay Catalog Serif SC.*Replay Extended Serif SC.*PingFang SC/);
      for (const stack of Object.values(others)) expect(stack).not.toContain('Serif SC');
    }
  }
  const faces = [...ranges].filter(([file]) => file.startsWith('serif-sc')).map(([, chars]) => chars);
  const copy = [...ranges.get('sans-sc-start.woff2')!, ...ranges.get('sans-sc.woff2')!];
  for (const char of new Set([...copy, ...'你未讲过的国语流行'])) {
    expect(faces.filter(face => face.has(char)), char).toHaveLength(1);
  }
  const fallback = sheets.split('@font-face').find(rule => rule.includes("'Replay Catalog Fallback'"))!;
  const otherScripts = charactersIn(fallback.match(/unicode-range: ([^;]+);/)![1]);
  const han = ranges.get('catalog-serif-sc.woff2')!;
  expect([...han].some(char => otherScripts.has(char))).toBe(false);
  expect([...ranges.get('catalog.woff2')!].filter(char => !otherScripts.has(char) && !han.has(char))).toEqual([]);
});

it('keeps Traditional Chinese in the same script when native or web fonts are missing', () => {
  const families = fontFamilies('zh-TW');
  for (const role of ['body', 'ui', 'mono', 'display', 'heavy'] as const) {
    const family = families[role];
    expect(family).toMatch(/PingFang TC.*PingFang HK.*Microsoft JhengHei.*Noto Sans CJK TC.*Noto Sans TC.*Replay Text TC.*Replay Extended TC/);
    expect(family).not.toMatch(/PingFang SC|CJK SC|Hiragino|Apple SD Gothic Neo|"Replay Catalog"/);
  }
  expect(families.display).toMatch(/Songti TC.*PMingLiU.*Noto Serif CJK TC.*Replay Display TC.*Replay Catalog Serif TC.*Replay Extended Serif TC.*PingFang TC/);
  expect(families.heavy).toMatch(/Replay Black TC.*PingFang TC.*Replay Catalog Black TC.*Replay Extended Black TC/);
  expect(fontFamilies('zh-TW', 'catalog').heavy).toMatch(/PingFang TC.*Replay Black TC.*Replay Extended Black TC/);
  expect(families.body).toMatch(/Replay Text TC.*Replay Catalog TC.*Replay Extended TC/);
  expect(families.body).not.toMatch(/(Catalog|Extended) (Serif|Black)/);
  expect(fontFamilies('zh').body).not.toContain('Replay Catalog TC');
});

it.each([
  ['tc', 'regular', 'Replay Extended TC', 400],
  ['tc', 'black', 'Replay Extended Black TC', 900],
  ['tc', 'serif', 'Replay Extended Serif TC', 400],
  ['sc', 'serif', 'Replay Extended Serif SC', 400],
] as const)('bundles separate, bounded %s %s ranges for catalog text', (region, role, family, weight) => {
  const directory = folder + 'catalog-' + region + '/';
  const sheet = readFileSync(directory + role + '.css', 'utf8');
  const covered = new Set<string>();
  for (const rule of sheet.split('@font-face').slice(1)) {
    expect(rule).toContain("font-family: '" + family + "'");
    expect(rule).toContain('font-weight: ' + weight + ';');
    const url = rule.match(/url\('(.+?\.woff2)'\)/)![1];
    const file = url.startsWith('.') ? directory + url : 'node_modules/' + url;
    const data = readFileSync(file);
    expect(data.toString('ascii', 0, 4), file).toBe('wOF2');
    const chars = charactersIn(rule.match(/unicode-range: ([^;]+);/)![1]);
    if (url.startsWith('.')) {
      expect(chars.size).toBeLessThanOrEqual(256);
      expect(data.length, url).toBeLessThan(160 * 1024);
    }
    if (url.startsWith('.') || url.includes('noto-serif-sc')) {
      expect([...chars].some(char => covered.has(char))).toBe(false);
    }
    for (const char of chars) covered.add(char);
  }
  const sample = region === 'sc' ? '周杰伦邓紫棋齉' : '張國榮鄧麗君愛的代價我哋喺邊度ㄅㄆㄇ㐵𠀾';
  expect([...sample].filter(char => !covered.has(char))).toEqual([]);
  if (role === 'serif') {
    expect([...'你未讲过的国语流行'].filter(char => !covered.has(char))).toEqual([]);
    expect([...covered].filter(char => /[\u4e00-\u9fff]/u.test(char)).length).toBeGreaterThan(20_900);
  } else {
    expect([...covered].filter(char => /\p{Script=Han}/u.test(char)).length).toBeGreaterThan(17_500);
  }
});

it('keeps the dialect fallback restricted to the uncommon characters', () => {
  const dialects = ranges.get('dialects-tc.woff2')!;
  expect([...'𠢕𠮶𠲿𢓜𣍐𤞚𤺪𥰔𥴊𩟗𪜶'].every(char => dialects.has(char))).toBe(true);
  expect(dialects.has('張')).toBe(false);
  expect(readFileSync(folder + 'dialects-tc.woff2').length).toBeLessThan(4096);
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
    ...Object.entries(clockLabels[locale]).filter(([key]) => key !== 'start' && key !== 'end').map(([, text]) => text),
  ].join('');
  expect(eastAsian(bodyCopy).filter(c => !start.has(c) && !body.has(c))).toEqual([]);
});

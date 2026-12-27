import { expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { formatMonth, LOCALE_LIST, quoteTitle, type Locale } from '../../i18n';
import { monthlySongs } from '../../listening-insights';
import { leaderNames, monthlyWinners } from '../../monthly-leaders';
import { monthlySpotlights, type MonthlySpotlight } from '../../monthly-spotlight';
import { mockPage } from '../__tests__/mock-page';
import { yearPulsePoster } from './charts';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset, undefined, 'en');
const { tracks } = report.analysis;
const { monthly } = report.portrait.pulse;
const highlights = monthlySongs(monthly, tracks, report.insights);
const winners = monthlyWinners(tracks, monthly);
const leaders = leaderNames(winners);
const spotlights = monthlySpotlights(winners, highlights);
const levels = Array<number>(12).fill(1);
const longTitle = 'The Assassination of Jesse James by the Coward Robert Ford (Original Motion Picture Soundtrack)';

function print(locale: Locale, winners: readonly (MonthlySpotlight | undefined)[], bars = levels, month = 6) {
  const page = mockPage(report, locale);
  yearPulsePoster(page, {
    headline: 'Year', levels: bars, peak: bars.length ? 6 : null, month, ms: bars.length ? 180000 : undefined,
    leader: leaders[month], highlights, spotlights: winners,
  });
  const art = page.cover.mock.calls.map(([, x, y, width]) => ({ x, y, width, height: width }));
  const text = page.text.mock.calls.map(([value, x, y, width, size, options]) =>
    ({ value, x, y, width, height: options?.height ?? size * 1.2, options }));
  return { art, text };
}

const shown = ({ kind, name }: MonthlySpotlight, locale: Locale) => kind === 'song' ? quoteTitle(name, locale) : name;

it.each(LOCALE_LIST)('sets every monthly winner under its own month without collisions in $value', ({ value: locale }) => {
  for (const bars of [levels, []]) {
    for (const winners of [spotlights, spotlights.map(pick => pick && { ...pick, name: longTitle })]) {
      const { art, text } = print(locale, winners, bars);
      winners.forEach((pick, month) => {
        const names = text.filter(item => item.value === shown(pick!, locale) && item.x === art[month].x + art[month].width + 20
          && item.y >= art[month].y && item.y < art[month].y + art[month].height);
        expect(names).toHaveLength(1);
        const caption = text.find(item => item.x === names[0].x && item.y === art[month].y)!;
        expect(caption.value.split('\u2003')[0]).toBe(formatMonth(month + 1, locale));
        expect(names[0].y).toBeGreaterThanOrEqual(caption.y + caption.height);
        expect(names[0].y + names[0].height).toBeLessThanOrEqual(art[month].y + art[month].height);
        const smallest = names[0].options!.minSize!;
        expect(smallest).toBeGreaterThanOrEqual(25);
        expect(names[0].height).toBeGreaterThanOrEqual(2 * Math.ceil(smallest * 1.2));
        expect(names[0].width).toBeGreaterThanOrEqual(12 * smallest);
      });
      const boxes = [...art, ...text.filter(item => item.value)];
      for (const [index, a] of boxes.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(72);
        expect(a.x + a.width).toBeLessThanOrEqual(1008.01);
        expect(a.y).toBeGreaterThan(500);
        expect(a.y + a.height).toBeLessThanOrEqual(1704);
        for (const b of boxes.slice(index + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart).toBe(true);
        }
      }
      expect(text.map(item => item.value).join('')).not.toContain(String.fromCodePoint(183));
    }
  }
});

it('leaves silent months out and gives the remaining winners the full width', () => {
  const partial = spotlights.map((pick, month) => month < 3 ? pick : undefined);
  const { art, text } = print('en', partial, levels, 1);
  expect(art).toHaveLength(4);
  expect(new Set(art.map(item => item.x))).toEqual(new Set([72]));
  const named = text.filter(item => partial.some(pick => pick && shown(pick, 'en') === item.value && item.x < 200));
  expect(named).toHaveLength(3);
  for (const { width } of named) expect(width).toBeGreaterThan(700);
});

it('prints a reported artist without inventing artwork, a song or a duration', () => {
  const page = mockPage(report, 'en');
  yearPulsePoster(page, {
    headline: 'Year', levels: [], peak: null, month: 4, leader: { artist: 'Reported', album: undefined },
    highlights: new Map(),
    spotlights: Array.from({ length: 12 }, (_, month) => month === 4 ? { kind: 'artist', name: 'Reported' } : undefined),
  });
  expect(page.cover.mock.calls.map(([art]) => art.url)).toEqual(['']);
  expect(page.text.mock.calls.map(([value]) => value)).toEqual(['May\u2003Artist', 'Reported', 'May', 'Artist', 'Reported']);
});

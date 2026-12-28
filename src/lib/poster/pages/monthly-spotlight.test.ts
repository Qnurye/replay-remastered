import { expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { formatMonth, LOCALE_LIST, t, type Locale } from '../../i18n';
import { monthlyViews, type MonthlyViewKind } from '../../monthly-chart';
import { mockPage } from '../__tests__/mock-page';
import { capturePage } from '../compose-page';
import { setText } from '../print';
import { yearPulsePoster } from './charts';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset, undefined, 'en');

function print(kind: MonthlyViewKind, locale: Locale = 'en') {
  const view = monthlyViews(report, locale).find(item => item.kind === kind)!;
  const page = mockPage(report, locale);
  const headline = t('chapter.year-pulse', undefined, locale);
  yearPulsePoster(page, { headline, title: t(`pulse.${kind}`, undefined, locale), view, missing: 'No data', month: 6 });
  const ctx = { beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), stroke: vi.fn() };
  for (const [paint] of page.draw.mock.calls) paint(ctx as unknown as CanvasRenderingContext2D);
  expect(page.text.mock.calls[0][0]).toBe(headline);
  return { rows: view.rows, page, shapes: ctx.roundRect.mock.calls };
}

it.each(LOCALE_LIST)('prints only months, total bars and hours in the time view in $value', ({ value: locale }) => {
  const { rows, page, shapes } = print('time', locale);
  expect(page.cover).not.toHaveBeenCalled();
  expect(page.text.mock.calls).toHaveLength(25);
  expect(shapes).toHaveLength(12);
  const max = Math.max(...shapes.map(call => call[2]));
  let bottom = 0;
  rows.forEach(({ label, time }, i) => {
    const [month, hours] = page.text.mock.calls.slice(1 + i * 2);
    const [left, top, width, height] = shapes[i];
    expect(month[0]).toBe(label);
    expect(label).toBe(formatMonth(i + 1, locale));
    expect(month[1] + month[3]).toBeLessThan(left);
    expect(width).toBeCloseTo(time!.fraction * max);
    expect(hours[0]).toBe(time!.hours);
    expect(hours[1]).toBeGreaterThan(left + width);
    expect(hours[1] + hours[3]).toBeLessThanOrEqual(1008);
    expect(top).toBeGreaterThan(bottom);
    expect(hours[2]).toBe(month[2]);
    expect(top + height / 2).toBeCloseTo(month[2] + month[5]!.height! / 2);
    bottom = top + height;
  });
  expect(bottom).toBeLessThan(1720);
});

it.each(['artists', 'songs', 'albums'] as const)('prints the %s of each month beside their own covers without hours or bars', kind => {
  const { rows, page, shapes } = print(kind);
  expect(page.text.mock.calls[1][0]).toBe(t(`pulse.${kind}`, undefined, 'en'));
  expect(page.cover).toHaveBeenCalledTimes(12);
  expect(shapes).toHaveLength(12);
  const lines = page.text.mock.calls.slice(2);
  expect(lines.map(([value]) => value)).toEqual(rows.flatMap(({ label, leader }) =>
    [label, leader!.name, ...(leader!.artistName ? [leader!.artistName] : [])]));
  expect(lines.some(([value]) => / h$/.test(value))).toBe(false);
  rows.forEach(({ leader }, i) => {
    const [art, x, y, side, style] = page.cover.mock.calls[i];
    expect(art).toBe(leader!.artwork);
    expect(style?.radius === side / 2).toBe(kind === 'artists');
    const own = lines.filter(line => line[2] >= y && line[2] < y + side);
    expect(own).toHaveLength(kind === 'artists' ? 2 : 3);
    for (const [, left, top, width, , options] of own.slice(1)) {
      expect(left).toBeGreaterThan(x + side);
      expect(left + width).toBe(1008);
      expect(top + options!.height!).toBeLessThanOrEqual(y + side);
    }
  });
});

it('ellipsizes a long title inside the page', () => {
  const name = 'Orchestre Philharmonique de Radio France, Mikko Franck & Jean-Yves Thibaudet';
  const view = { kind: 'artists' as const, rows: [{ month: 0, label: 'Jan', leader: { name } }] };
  const { blocks } = capturePage({ report, locale: 'en', palette: report.masterPalette, heavy: false },
    page => yearPulsePoster(page, { headline: 'Monthly', title: 'Artists', view, missing: 'No data', month: 0 }));
  const title = blocks.find(block => block.kind === 'text' && block.text === name);
  if (title?.kind !== 'text') throw new Error('Missing monthly title');
  const ctx = { measureText: (value: string) => ({ width: value.length * 18 }) } as CanvasRenderingContext2D;
  const { lines } = setText(ctx, title);
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatch(/^Orchestr.*…$/);
  expect(ctx.measureText(lines[0]).width).toBeLessThanOrEqual(title.width);
});

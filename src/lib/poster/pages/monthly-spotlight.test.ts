import { expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { formatMonth, LOCALE_LIST, t } from '../../i18n';
import { monthlyChart } from '../../monthly-chart';
import { mockPage } from '../__tests__/mock-page';
import { yearPulsePoster } from './charts';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset, undefined, 'en');

it.each(LOCALE_LIST)('prints twelve aligned cover, month, bar, title and hours rows in $value', ({ value: locale }) => {
  const rows = monthlyChart(report, locale);
  const page = mockPage(report, locale);
  const headline = t('chapter.year-pulse', undefined, locale);
  yearPulsePoster(page, { rows, headline, month: 6 });
  expect(page.text.mock.calls[0][0]).toBe(headline);
  expect(page.text.mock.calls).toHaveLength(37);
  expect(page.cover.mock.calls).toHaveLength(12);
  const ctx = { beginPath: vi.fn(), roundRect: vi.fn(), fill: vi.fn(), stroke: vi.fn() };
  for (const [paint] of page.draw.mock.calls) paint(ctx as unknown as CanvasRenderingContext2D);
  const bars = ctx.roundRect.mock.calls.filter(([x]) => x > 100);
  expect(bars).toHaveLength(12);
  const max = Math.max(...bars.map(call => call[2]));
  let bottom = 0;
  rows.forEach(({ label, pick, hours, fraction, portrait }, i) => {
    const [art, x, y, side, style] = page.cover.mock.calls[i];
    const [month, title, duration] = page.text.mock.calls.slice(1 + i * 3);
    const [left, top, width, height] = bars[i];
    expect(art).toBe(pick?.artwork);
    expect(style?.radius === side / 2).toBe(portrait);
    expect(x + side).toBeLessThan(month[1]);
    expect(month[0]).toBe(formatMonth(i + 1, locale));
    expect(month[0]).toBe(label);
    expect(month[1] + month[3]).toBeLessThan(left);
    expect(top).toBe(y);
    expect(height).toBe(side);
    expect(width).toBeCloseTo(fraction * max);
    expect(title[0]).toBe(pick?.name);
    expect(title[1]).toBeGreaterThan(left);
    expect(title[5]?.lines).toBe(2);
    expect(title[1] + title[3]).toBeLessThan(duration[1]);
    expect(duration[0]).toBe(hours);
    expect(duration[5]?.align).toBe('right');
    expect(duration[1] + duration[3]).toBe(1008);
    expect(y).toBeGreaterThan(bottom);
    for (const text of [month, title, duration]) {
      expect(text[2]).toBe(y);
      expect(text[5]?.height).toBe(side);
    }
    bottom = y + side;
  });
  expect(bottom).toBeLessThan(1720);
});

it('gives names the full right column for Apple charts with no measured hours', () => {
  const page = mockPage(report, 'en');
  const rows = monthlyChart({ ...report, insights: undefined }, 'en');
  yearPulsePoster(page, { rows, headline: 'Monthly', month: 7 });
  const ctx = { roundRect: vi.fn(), stroke: vi.fn() };
  for (const [paint] of page.draw.mock.calls) paint(ctx as unknown as CanvasRenderingContext2D);
  expect(ctx.stroke).toHaveBeenCalledTimes(12);
  expect(page.text.mock.calls.slice(1).map(([value]) => value)).toEqual(rows.flatMap(row => [row.label, row.pick?.name]));
  expect(page.text.mock.calls[2][1] + page.text.mock.calls[2][3]).toBeGreaterThan(980);
  expect(page.text.mock.calls[16][5]?.weight).toBe('700');
});

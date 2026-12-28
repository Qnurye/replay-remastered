import { expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { streamAlbums } from '../../genre-stream';
import { LOCALE_LIST, formatMonth, t, type Locale } from '../../i18n';
import { clockLabels, clockRangeLabel } from '../../i18n/clock';
import { listeningNotes } from '../../i18n/listening-notes';
import { clockRange, clockSelection, genreShift } from '../../listening-insights';
import { monthlyViews } from '../../monthly-chart';
import { mockPage } from '../__tests__/mock-page';
import { chartMinutes, clockSpokes, listeningClockPoster } from './chart-clock';
import { genreSeasonsPoster, yearPulsePoster } from './charts';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset, undefined, 'en');

function poster(locale: Locale = 'en') {
  return mockPage(report, locale);
}

it('lays out stream labels and distinct album covers even before the viewer measures text', () => {
  const page = poster();
  const albums = streamAlbums(report.analysis.tracks);
  const { genres, other } = report.genreSeasons!.bands;
  const series = genres.map(({ key, name, share }) => ({ key, name, share, albums: albums.get(key), mono: 16, minRoom: 0 }));
  series.push({ key: 'other', name: 'Other', share: other, albums: undefined, mono: 8, minRoom: 0.06 });
  const shift = genreShift(report.genreSeasons!.bands)!;
  genreSeasonsPoster(page, 'Genres', series, [], shift);
  const ticks = page.text.mock.calls.filter(([value]) => /^[A-Z][a-z]{2}$/.test(value));
  expect(ticks.filter(([, , , , , style]) => style?.weight === '600').map(([value]) => value)).toEqual([formatMonth(shift.month + 1, 'en')]);
  const names = page.text.mock.calls.map(([value]) => value);
  for (const genre of genres) expect(names).toContain(genre.name);
  const covers = page.cover.mock.calls.map(([art]) => art.url);
  expect(covers.length).toBeGreaterThan(0);
  expect(new Set(covers).size).toEqual(covers.length);

  const ctx = {
    translate: vi.fn(), scale: vi.fn(), fill: vi.fn(), stroke: vi.fn(), beginPath: vi.fn(),
    save: vi.fn(), restore: vi.fn(), rotate: vi.fn(), roundRect: vi.fn(), fillRect: vi.fn(),
  };
  vi.stubGlobal('Path2D', class {});
  try {
    for (const [draw] of page.draw.mock.calls) draw(ctx as unknown as CanvasRenderingContext2D);
  } finally {
    vi.unstubAllGlobals();
  }
  const [[scale]] = ctx.scale.mock.calls;
  expect(ctx.fillRect).toHaveBeenCalledTimes(2);
  for (const [left, , side] of ctx.fillRect.mock.calls) expect((left + side / 2) * scale / 936).toBeCloseTo(shift.month / 11);
  const frames = ctx.roundRect.mock.calls.slice(-covers.length);
  page.cover.mock.calls.forEach(([, , , size, style], index) => {
    const [, , side, , radius] = frames[index];
    const gap = (side * scale - size) / 2;
    expect(style?.radius).toBeCloseTo(radius * scale - gap);
    expect(style?.rotation).toBeCloseTo(ctx.rotate.mock.calls[index][0]);
  });
});

it('marks missing months in calendar order without inventing songs or time', () => {
  const copy = { headline: 'Monthly', missing: 'No data', month: 10 };
  const leaders = poster();
  yearPulsePoster(leaders, { ...copy, title: 'Artists', view: { kind: 'artists', rows: [
    { month: 1, label: 'Feb', leader: { name: 'Artist' } }, { month: 2, label: 'Mar' },
  ] } });
  expect(leaders.text.mock.calls.map(([value]) => value)).toEqual(['Monthly', 'Artists', 'Feb', 'A', 'Artist', 'Mar', 'No data']);
  expect(leaders.cover).not.toHaveBeenCalled();
  expect(leaders.draw).not.toHaveBeenCalled();
  const time = poster();
  yearPulsePoster(time, { ...copy, title: 'Time', view: { kind: 'time', rows: [
    { month: 9, label: 'Oct' }, { month: 10, label: 'Nov', time: { fraction: 1, hours: '37 h' } },
  ] } });
  expect(time.text.mock.calls.map(([value]) => value)).toEqual(['Monthly', 'Oct', 'No data', 'Nov', '37 h']);
  expect(time.draw).toHaveBeenCalledTimes(1);
});

it('keeps an hours-only chart when there is no catalog match', () => {
  const page = poster();
  const [view, ...others] = monthlyViews({
    ...report, analysis: { ...report.analysis, tracks: [] },
    portrait: { ...report.portrait, pulse: { ...report.portrait.pulse, monthly: [] } },
  }, 'en');
  expect(others).toEqual([]);
  yearPulsePoster(page, { headline: 'Monthly', title: 'Time', view, missing: 'No data' });
  expect(page.draw).toHaveBeenCalledTimes(12);
  expect(page.cover).not.toHaveBeenCalled();
  expect(page.text.mock.calls.map(([value]) => value)).toEqual(['Monthly', ...view.rows.flatMap(row => [row.label, row.time?.hours])]);
});

function clock(selected: number[], locale: Locale = 'en') {
  const page = poster(locale);
  const hourlyMs = Array<number>(24).fill(0);
  hourlyMs[13] = 900000;
  hourlyMs[23] = 180000;
  hourlyMs[0] = 60000;
  const song = { name: 'Night', artistName: '', albumName: 'Moon', hourlyMs: [...hourlyMs] };
  song.hourlyMs[13] = 0;
  const result = clockSelection({ hourlyMs, totalMinutes: 19, monthlyMs: [], clockSongs: [song] }, selected);
  listeningClockPoster(page, {
    headline: 'Peak', period: 'lunch', peakHour: 13, spokes: clockSpokes(hourlyMs),
    selected, range: clockRangeLabel(selected, locale), arcStart: selected[0] * 15 - 97.5, result,
  });
  return page;
}

it.each(LOCALE_LIST)('prints the overnight selection instead of the peak in $value', ({ value }) => {
  const selected = clockRange(0, -1);
  const page = clock(selected, value);
  const duration = chartMinutes(240000, value);
  expect(page.headline).toHaveBeenCalledWith(t('chapter.listening-clock', undefined, value), undefined);
  expect(page.text.mock.calls.map(([text]) => text)).toContain(clockRangeLabel(selected, value));
  expect(page.text.mock.calls.map(([text]) => text)).toContain(duration);
  expect(page.row.mock.calls[0][0]).toMatchObject({ title: 'Night', detail: 'Moon', trailing: duration });
});

it('prints only the measured time for a quiet hour or unattributed plays and supports all-day ranges', () => {
  const peak = clock([13]);
  expect(peak.headline).toHaveBeenCalledWith('Peak', listeningNotes.en.lunch);
  expect(peak.text.mock.calls.at(-1)?.[0]).toBe('15 min');
  expect(peak.row).not.toHaveBeenCalled();
  const quiet = clock([5]);
  expect(quiet.text.mock.calls.at(-1)?.[0]).toBe('0 min');
  expect(quiet.row).not.toHaveBeenCalled();
  const all = clock(clockRange(9, 23));
  expect(all.text.mock.calls.map(([text]) => text)).toContain(clockLabels.en.day);
  expect(all.headline).toHaveBeenCalledWith('Listening Clock', undefined);
});

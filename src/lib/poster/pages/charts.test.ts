import { expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { streamAlbums } from '../../genre-stream';
import { LOCALE_LIST, t, type Locale } from '../../i18n';
import { clockLabels, clockRangeLabel } from '../../i18n/clock';
import { listeningNotes } from '../../i18n/listening-notes';
import { clockRange, clockSelection } from '../../listening-insights';
import { mockPage } from '../__tests__/mock-page';
import { chartMinutes, clockSpokes, listeningClockPoster } from './chart-clock';
import { genreSeasonsPoster, yearPulsePoster } from './charts';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset, undefined, 'en');
const [first, second] = report.analysis.tracks;

function poster(locale: Locale = 'en') {
  return mockPage(report, locale);
}

it('lays out stream labels and distinct album covers even before the viewer measures text', () => {
  const page = poster();
  const albums = streamAlbums(report.analysis.tracks);
  const { genres, other } = report.genreSeasons!.bands;
  const series = genres.map(({ key, name, share }) => ({ name, share, albums: albums.get(key), mono: 16, minRoom: 0 }));
  series.push({ name: 'Other', share: other, albums: undefined, mono: 8, minRoom: 0.06 });
  genreSeasonsPoster(page, 'Genres', series, []);
  const names = page.text.mock.calls.map(([value]) => value);
  for (const genre of genres) expect(names).toContain(genre.name);
  const covers = page.cover.mock.calls.map(([art]) => art.url);
  expect(covers.length).toBeGreaterThan(0);
  expect(new Set(covers).size).toEqual(covers.length);

  const ctx = {
    translate: vi.fn(), scale: vi.fn(), fill: vi.fn(), stroke: vi.fn(), beginPath: vi.fn(),
    save: vi.fn(), restore: vi.fn(), rotate: vi.fn(), roundRect: vi.fn(),
  };
  vi.stubGlobal('Path2D', class {});
  try {
    for (const [draw] of page.draw.mock.calls) draw(ctx as unknown as CanvasRenderingContext2D);
  } finally {
    vi.unstubAllGlobals();
  }
  const [[scale]] = ctx.scale.mock.calls;
  const frames = ctx.roundRect.mock.calls.slice(-covers.length);
  page.cover.mock.calls.forEach(([, , , size, style], index) => {
    const [, , side, , radius] = frames[index];
    const gap = (side * scale - size) / 2;
    expect(style?.radius).toBeCloseTo(radius * scale - gap);
    expect(style?.rotation).toBeCloseTo(ctx.rotate.mock.calls[index][0]);
  });
});

const pulse = {
  headline: 'Your year', month: 3, peak: 0, levels: [1, 0, 0, 0.5, ...Array<number>(8).fill(0)],
  spotlights: [{ ...first, kind: 'song' as const }, undefined, undefined, { ...second, kind: 'song' as const }],
  highlights: new Map([[0, first], [3, second]]),
  leader: { artist: 'Monthly artist', album: 'Monthly album' },
};

it('pairs the chosen month with its own time, top song and independently ranked artist and album', () => {
  const page = poster();
  yearPulsePoster(page, { ...pulse, ms: 180000, note: 'Reading' });
  expect(page.headline).toHaveBeenCalledWith(pulse.headline, 'Reading');
  expect(page.cover.mock.calls.map(([art]) => art)).toEqual([first.artwork, second.artwork, second.artwork]);
  expect(page.text.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining([
    'April #1', '3 min', second.name, second.artistName, pulse.leader.artist, pulse.leader.album,
  ]));
});

it('uses only reported months without inventing times or albums for Apple charts', () => {
  const page = poster();
  yearPulsePoster(page, { ...pulse, levels: [], peak: null, leader: { artist: 'April artist', album: undefined } });
  expect(page.cover.mock.calls.map(([art]) => art)).toEqual([first.artwork, second.artwork, second.artwork]);
  const text = page.text.mock.calls.map(([value]) => value);
  expect(text).toEqual(expect.arrayContaining(['Jan', 'Apr', 'April #1', 'April artist']));
  expect(text.join(' ')).not.toMatch(/\d min|Albums|undefined/);
});

it.each([1, 2, 7, 12])('keeps the selection outline concentric with the artwork for %i months', count => {
  const page = poster();
  const selectable = Array.from({ length: count }, (_, index) => index);
  const month = count - 1;
  const highlights = new Map(selectable.map(index => [index, first]));
  yearPulsePoster(page, { ...pulse, month, spotlights: selectable.map(() => ({ ...first, kind: 'song' })), highlights, levels: [], peak: null });
  const ctx = { roundRect: vi.fn(), beginPath: vi.fn(), stroke: vi.fn() };
  for (const [draw] of page.draw.mock.calls) draw(ctx as unknown as CanvasRenderingContext2D);
  expect(ctx.roundRect).toHaveBeenCalledTimes(1);
  const [left, top, width, height, radius] = ctx.roundRect.mock.calls[0];
  const [, x, y, size, options] = page.cover.mock.calls[month];
  const inset = x - left;
  expect(inset).toBeGreaterThan(0);
  expect(y - top).toBeCloseTo(inset);
  expect(width - size).toBeCloseTo(2 * inset);
  expect(height - size).toBeCloseTo(2 * inset);
  expect(options?.radius).toBeCloseTo(radius - inset);
});

it('keeps the busiest month and duration when no songs are identified', () => {
  const page = poster();
  yearPulsePoster(page, { ...pulse, month: 0, ms: 12000, highlights: new Map(), spotlights: [],
    leader: { artist: undefined, album: undefined } });
  expect(page.cover).not.toHaveBeenCalled();
  expect(page.text.mock.calls.map(([value]) => value)).toContain('<1 min');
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

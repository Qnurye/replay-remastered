import { describe, expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { genreDesign } from '../../genre-design';
import { LOCALE_LIST, t, type Locale } from '../../i18n';
import { comparisonRole } from '../../i18n/comparison';
import { eraFocus } from '../../motion/era-focus';
import { posterTheme } from '../edition';
import { computePosterLayout, posterSilhouette } from '../render-poster';
import { mockPage } from '../__tests__/mock-page';
import { identityPoster, newVsOldPoster, releaseEraPoster } from './records';

function fixture(locale: Locale = 'en') {
  const demo = loadDemoScenario('jazz');
  if (demo.kind !== 'dataset') throw new Error('Missing jazz chart');
  const report = buildReplayReport(demo.dataset, undefined, locale);
  return mockPage(report, locale);
}

describe('listening age poster', () => {
  it('links the most played song to its artist and release year in a single left-aligned sentence', () => {
    const page = fixture('zh');
    const song = { ...page.report.topSong, rank: 1, name: 'Peaceful', artistName: 'Miles Davis' };
    page.report.analysis.age.effectiveYears[1] = { year: 1969, source: 'release' };
    releaseEraPoster(page, { song, face: 'a', year: 1969, activeYear: 1969, ageGap: '', tones: [] });
    const copy = page.text.mock.calls.map(([text]) => text);
    expect(copy).toContain(`作品平均年龄为 ${page.report.analysis.age.recordingAge} 年。`);
    const line = '播放最多的是 Miles Davis 在 1969 年发行的《Peaceful》。';
    expect(copy).toContain(line);
    expect(copy).not.toContain(song.name);
    expect(copy).not.toContain(song.artistName);
    const [, x, y, width, , options] = page.text.mock.calls.find(([text]) => text === line)!;
    expect([x, width]).toEqual([72, 936]);
    expect(options?.align ?? 'left').toBe('left');
    expect(y + options!.height!).toBeLessThan(1492);
  });

  it('distinguishes a composition from its recording and omits unknown performers', () => {
    const page = fixture('zh');
    const song = { ...page.report.topSong, rank: 3, name: 'Aria', artistName: 'Unknown Artist' };
    page.report.analysis.sides.match = 'nearest';
    page.report.analysis.age.effectiveYears[3] = { year: 1741, source: 'composition' };
    releaseEraPoster(page, { song, face: 'b', year: 1741, activeYear: 2009, ageGap: '', tones: [] });
    expect(page.text.mock.calls.map(([text]) => text)).toContain('最能代表你音乐年龄的是《Aria》，作品写于 1741 年。');
  });

  it('keeps a pinned release above the chosen sleeve and highlights its year in the distribution', () => {
    const page = fixture();
    const { buckets } = page.report.releaseEra;
    const front = page.report.topSong;
    const pick = buckets.findIndex(bucket => bucket.year !== front.releaseYear);
    const activeYear = buckets[pick].year;
    const { song } = eraFocus(buckets, front, activeYear, null, false);
    const tones = buckets.map(bucket => bucket.topSong.artwork.bgColor);
    releaseEraPoster(page, { song, back: front, face: 'year', year: activeYear, activeYear, ageGap: '', tones });

    expect(page.cover.mock.calls.map(([art]) => art)).toEqual([front.artwork, song.artwork]);
    const copy = page.text.mock.calls.map(([text]) => text);
    expect(copy).toContain(`Your most played song from ${activeYear} was “${song.name}” by ${song.artistName}.`);
    expect(copy).toContain(t('slide05.timelineTitle', undefined, page.locale));
    expect(copy.join(' ')).toContain(String(page.report.analysis.age.listeningAge));
    const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
    page.draw.mock.calls[0][0]({ fillRect } as unknown as CanvasRenderingContext2D);
    const bars = fillRect.mock.calls;
    expect(bars).toHaveLength(buckets.length);
    expect(bars[pick][3]).toBeGreaterThan(bars[(pick + 1) % bars.length][3]);
    expect(bars.at(-1)![0] + bars.at(-1)![2]).toBeCloseTo(1008);
  });

  it('keeps an undated solo sleeve without inventing an age, year or chart', () => {
    const page = fixture('fr');
    const song = page.report.topSong;
    page.report.analysis.age.listeningAge = null;
    page.report.analysis.age.birthYear = null;
    page.report.releaseEra.buckets = [];
    const ageGap = t('coverage.ageGap', { n: 2 }, page.locale);
    releaseEraPoster(page, { song, face: 'a', year: 0, activeYear: 0, ageGap, tones: [] });
    expect(page.headline).toHaveBeenCalledWith(t('slide05.kicker', undefined, page.locale), ageGap);
    expect(page.text.mock.calls.map(([text]) => text)).toEqual([`Votre titre le plus écouté est «\u202f${song.name}\u202f» de ${song.artistName}.`]);
    expect(page.draw).not.toHaveBeenCalled();
  });
});

describe('new and older tracks', () => {
  it.each([88, 50, 12])('preserves the focus at %i percent without swapping the roles', seam => {
    const page = fixture('es');
    const [before, after] = page.report.analysis.tracks;
    const left = { song: before, role: comparisonRole(page.locale, 'oldest'), year: 1810 };
    const right = { song: after, role: comparisonRole(page.locale, 'newest'), year: 2010 };
    const header = { kicker: t('slide06.kickerSpan', undefined, page.locale), hero: '200', unit: t('slide06.unitYears', undefined, page.locale) };
    newVsOldPoster(page, header, [left, right], seam);
    const [back, front] = page.cover.mock.calls;
    expect(front[0]).toBe(seam >= 50 ? before.artwork : after.artwork);
    expect(front[3]).toBeGreaterThanOrEqual(back[3]);
    expect(page.text.mock.calls.map(([text]) => text)).toEqual([
      header.kicker, '200\u00a0años', left.role, '1810', before.name, before.artistName,
      right.role, '2010', after.name, after.artistName,
    ]);
  });

  it('shows only one sleeve when there is no comparison', () => {
    const page = fixture();
    const header = { kicker: t('slide06.kickerCurrent', undefined, page.locale), hero: '100', unit: '%' };
    newVsOldPoster(page, header, null, 88);
    expect(page.text.mock.calls[1][0]).toBe('100%');
    expect(page.cover).toHaveBeenCalledTimes(1);
    expect(page.cover.mock.calls[0][0]).toBe(page.report.analysis.tracks[0].artwork);
  });
});

it.each(LOCALE_LIST)('prints the flipped identity, lettering and reading without side marks in $value', ({ value }) => {
  const page = fixture(value);
  const { verdict, tracks } = page.report.portrait;
  const [back, song] = tracks;
  const design = genreDesign(verdict);
  const movie = identityPoster(page, {
    title: verdict.title, portraitLine: verdict.aside, design, song, back, year: song.releaseYear, flipped: true,
  });

  expect(movie).toMatchObject({ title: verdict.title, front: { side: 'b' }, back: { side: 'a' } });
  expect(page.lettering.mock.calls[0][0]).toEqual(design);
  expect(page.cover.mock.calls.map(([art]) => art)).toEqual([back.artwork, song.artwork]);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([
    verdict.title, verdict.aside, song.name, `${song.artistName}\u2003${song.releaseYear}`,
  ]);
  expect(page.draw).toHaveBeenCalledTimes(1);
});

it('keeps the Simplified Chinese classical title on the portrait and the lettering on every export', () => {
  const demo = loadDemoScenario('classical-archivist');
  if (demo.kind !== 'dataset') throw new Error('Missing classical chart');
  const report = buildReplayReport(demo.dataset, undefined, 'zh');
  const page = mockPage(report, 'zh');
  const { verdict } = report.portrait;
  const song = report.topSong;
  const design = genreDesign(verdict);

  expect(design).toEqual({ name: 'Classical', treatment: 'classical' });
  expect(verdict.title).toBe('指挥吸气了');
  expect(report.portrait.cues.identity?.line).toBe(verdict.title);
  expect(report.portrait.cues['share-poster']?.proof).toBeNull();
  expect(posterTheme(report)).toEqual({ edition: 'programme', design, heavy: false });
  for (const side of ['a-front', 'b-front'] as const) {
    const { blocks } = computePosterLayout(report, side, 'zh');
    const marks = blocks.filter(block => block.kind === 'lettering');
    expect(marks.map(block => block.design)).toEqual([design]);
    const { description } = posterSilhouette(report, side, 'zh', null);
    expect(description).toContain('Classical');
    expect(description).not.toContain('指挥吸气');
    const covers = blocks.filter(block => block.kind === 'cover');
    expect(covers).toHaveLength(2);
    const gap = covers[0].y - (marks[0].y + marks[0].height);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(100);
  }
  const movie = identityPoster(page, {
    title: verdict.title, portraitLine: verdict.aside, design, song, back: report.topSongs[1], year: song.releaseYear,
  });
  const [mark, , y, width, height] = page.lettering.mock.calls[0];
  expect(mark).toEqual(design);
  expect(width).toBe(936);
  expect(y + height).toBeLessThan(page.text.mock.calls[0][2]);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([
    verdict.aside, song.name, `${song.artistName}\u2003${song.releaseYear}`,
  ]);
  expect(movie).toMatchObject({ kind: 'identity', title: 'Classical', portraitLine: verdict.aside });
});

it('paints the solo black record with the captured sleeve color and no invented genre', () => {
  const page = fixture();
  const song = { ...page.report.topSong, artwork: { ...page.report.topSong.artwork, bgColor: 'f2a810' } };
  const { title, evidence } = page.report.portrait.verdict;
  identityPoster(page, { title, portraitLine: evidence, design: null, song, year: 0 });

  song.artwork.bgColor = 'aa0000';
  const fills: string[] = [];
  const ctx = {
    fillStyle: '',
    fill() { fills.push(this.fillStyle); },
    save: vi.fn(), restore: vi.fn(), arc: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(),
    createConicGradient: () => ({ addColorStop: vi.fn() }),
  };
  page.draw.mock.calls[0][0](ctx as unknown as CanvasRenderingContext2D);
  expect(fills[0]).toBe('#111114');
  expect(fills).toContain('#f2a810');
  expect(page.lettering).not.toHaveBeenCalled();
  expect(page.cover).toHaveBeenCalledTimes(1);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([title, evidence, song.name, song.artistName]);
});

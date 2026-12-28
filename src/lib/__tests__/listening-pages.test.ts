import { describe, expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { contrastRatio } from '../color';
import { loadDemoScenario } from '../demo/datasets';
import { streamBands } from '../genre-stream';
import { LOCALE_LIST } from '../i18n';
import { summarizeFacts } from '../i18n/facts-summary';
import { clockHeadline, hourPhrase, pulseHeadline, seasonsHeadline } from '../i18n/listening-copy';
import { coverColor, genreBands, genreSeasons, genreShift, MIN_GENRE_COVERAGE } from '../listening-insights';
import { monthlyViews } from '../monthly-chart';
import { buildPortrait, visibleSlides } from '../portrait';
import { bandTones } from '../ui/band-tones';

function sample() {
  const scenario = loadDemoScenario('curator-2026');
  if (scenario.kind !== 'dataset') throw new Error(scenario.kind);
  return structuredClone(scenario.dataset);
}

function track(rank: number, name: string, months: number[]) {
  return { rank, genreNames: [name], history: { plays: 1, ms: months.reduce((a, b) => a + b), months } };
}

function seasons(sequence: string) {
  return genreBands(genreSeasons(['Pop', 'Rock', 'Jazz'].map((name, index) =>
    track(index + 1, name, [...sequence].map(leader => leader === name[0] ? 90 : 5)))));
}

describe('report listening pages', () => {
  const data = sample();
  const portrait = buildPortrait(data);
  const insights = data.insights!;
  const pair = seasons('PPPPPPRRRRRR');

  it('gates each page independently and keeps the story order', () => {
    const base = { ...portrait, pulse: { ...portrait.pulse, monthly: [] } };
    const slides = visibleSlides(base, true, { insights, seasons: pair });
    expect(slides.slice(-6)).toEqual(['genre-map', 'genre-seasons', 'year-pulse', 'listening-clock', 'identity', 'share-poster']);
    expect(visibleSlides(base, true).slice(-3)).toEqual(['genre-map', 'identity', 'share-poster']);
    const datesOnly = { ...insights, hourlyMs: null };
    expect(visibleSlides(base, true, { insights: datesOnly }).slice(-3)).toEqual(['year-pulse', 'identity', 'share-poster']);
    const empty = { ...insights, monthlyMs: Array(12).fill(0), hourlyMs: Array(24).fill(0) };
    expect(visibleSlides(base, true, { insights: empty })).toEqual(visibleSlides(base, true));
  });

  it('keeps the Apple monthly chart without history and requires two distinct months', () => {
    const apple = sample();
    delete apple.insights;
    for (const song of apple.songs) delete song.history;
    const report = buildReplayReport(apple, undefined, 'en');
    expect(report.slides.slice(-4)).toEqual(['genre-map', 'year-pulse', 'identity', 'share-poster']);
    expect(report.portrait.cues['year-pulse']?.line).toBe('Monthly Favorites');
    expect(summarizeFacts(report, 'year-pulse', 'en').paragraphs).toEqual(['Your top artist, song and album each month.']);
    const first = apple.extended!.monthly[0];
    apple.extended!.monthly = [first, first];
    expect(buildReplayReport(apple).slides).not.toContain('year-pulse');
  });

  it('rejects a single genre and low coverage, and accepts the coverage boundary', () => {
    expect(visibleSlides(portrait, true, { seasons: seasons('PPPPPPPPPPPP') })).not.toContain('genre-seasons');
    const show = (covered: number) => visibleSlides(portrait, true, { seasons: { ...pair, covered } });
    expect(show(MIN_GENRE_COVERAGE - 0.01)).not.toContain('genre-seasons');
    expect(show(MIN_GENRE_COVERAGE)).toContain('genre-seasons');
  });

  it('uses time from the entire chart, independent of locale and the overview cap', () => {
    const dataset = sample();
    const extra = { ...dataset.songs[0], rank: 101, id: 'extra', genreNames: [], history: { plays: 5, ms: 12e9, months: Array(12).fill(1e9) } };
    dataset.songs.push(extra);
    const report = buildReplayReport(dataset);
    expect(report.portrait.tracks).toHaveLength(100);
    expect(report.insights).toBe(dataset.insights);
    expect(report.genreSeasons).toBeNull();
    for (const { value } of LOCALE_LIST) {
      const localized = buildReplayReport(data, undefined, value);
      expect(localized.genreSeasons?.bands.genres.map(g => g.key)).toEqual(['ambient', 'rock', 'alternative']);
      expect(localized.listeningClock?.peakHour).toBe(14);
      expect(localized.portrait.cues['listening-clock']?.line).toBe(clockHeadline(14, value));
      expect(localized.portrait.cues['year-pulse']?.line).toBe(pulseHeadline(6, value));
    }
  });

  it('keeps chart explanations to one localized sentence without import details', () => {
    const report = buildReplayReport(data);
    for (const { value } of LOCALE_LIST) {
      for (const slide of ['year-pulse', 'genre-seasons', 'listening-clock'] as const) {
        const summary = summarizeFacts(report, slide, value);
        expect(summary.history).toBeNull();
        expect(summary.paragraphs).toHaveLength(1);
        expect(summary.paragraphs[0]).not.toMatch(/csv|zip|[{}=]/i);
      }
    }
  });

  it('leaves an artist month empty instead of substituting the artist credited on its top song', () => {
    const apple = sample();
    delete apple.insights;
    for (const song of apple.songs) delete song.history;
    const [first, second] = apple.extended!.monthly;
    apple.extended!.monthly = [first, { month: second.month, topSong: second.topSong }];
    const report = buildReplayReport(apple);
    expect(report.slides).toContain('year-pulse');
    expect(monthlyViews(report, 'en').map(({ kind, rows }) => [kind, rows.map(row => row.leader?.name)])).toEqual([
      ['artists', [first.topArtist?.name, undefined]], ['songs', [first.topSong?.name, second.topSong?.name]],
    ]);
    apple.extended!.monthly = [{ month: first.month, topArtist: first.topArtist }, { month: second.month, topSong: second.topSong }];
    expect(buildReplayReport(apple).slides).not.toContain('year-pulse');
    apple.extended!.monthly = [first, { month: second.month, topArtist: first.topArtist }];
    expect(buildReplayReport(apple).slides).toContain('year-pulse');
  });
});

describe('listening headlines', () => {
  it.each([
    ['zh', '半夜十二点', '中午十二点', '下午两点'],
    ['zh-TW', '半夜十二點', '中午十二點', '下午兩點'],
    ['en', 'at midnight', 'at noon', 'at 2 p.m.'],
    ['ja', '午前0時', '正午', '午後2時'],
    ['ko', '자정', '정오', '오후 2시'],
    ['fr', 'à minuit', 'à midi', 'à 14 h'],
    ['es', 'a medianoche', 'a mediodía', 'a las 2 de la tarde'],
  ] as const)('uses local day periods in %s', (locale, midnight, noon, afternoon) => {
    expect([0, 12, 14].map(hour => hourPhrase(hour, locale))).toEqual([midnight, noon, afternoon]);
    for (let hour = 0; hour < 24; hour++) expect(clockHeadline(hour, locale)).not.toMatch(/undefined|NaN|[{}]/);
  });

  it('marks the first month the new leader stayed ahead of the previous one', () => {
    const bands = genreBands(genreSeasons([
      track(1, 'Pop', [90, 90, 90, 20, 5, 5, 5]),
      track(2, 'Rock', [5, 5, 5, 35, 90, 90, 90]),
      track(3, 'Jazz', [5, 5, 5, 45, 5, 5, 5]),
    ]));
    expect(genreShift(bands)).toMatchObject({ month: 3, from: { key: 'pop' }, to: { key: 'rock' } });
    expect(seasonsHeadline(bands, 'en')).toBe('In April, rock overtook pop');
  });

  it('keeps the headline neutral when no genre led more months', () => {
    const pair = (pop: number[], rock: number[]) => genreSeasons([track(1, 'Pop', pop), track(2, 'Rock', rock)]);
    expect(seasonsHeadline(pair([10, 0], [0, 10]), 'en')).toBe('Genre Seasons');
    expect(seasonsHeadline(pair([10, 10], [10, 10]), 'en')).toBe('Genre Seasons');
  });

  it('selects the peak and the two sustained leaders', () => {
    expect(hourPhrase(13, 'es')).toBe('a la 1 de la tarde');
    expect(clockHeadline(15, 'zh')).toBe('你在下午三点听得最多');
    expect(pulseHeadline(11, 'en')).toBe('You listened longest in December');
    expect(seasonsHeadline(seasons('PPPPPPRRRRRR'), 'en')).toBe('In July, rock overtook pop');
    expect(seasonsHeadline(seasons('PPPPPPPPPPPP'), 'ja')).toBe('一年中ずっとポップスがトップ');
    expect(genreShift(seasons('PPPJRRRRRRRR'))).toMatchObject({ month: 4, from: { key: 'pop' }, to: { key: 'rock' } });
  });

  it.each([0, 3])('does not call a return after one exceptional month a new direction (month %i)', month => {
    const pop = Array(12).fill(50);
    pop[month] = 5;
    const rock = Array(12).fill(0);
    rock[month] = month === 0 ? 20 : 60;
    const raw = genreSeasons([track(1, 'Pop', pop), track(2, 'Rock', rock)]);
    expect(genreShift(raw)).toBeNull();
    expect(genreShift(genreBands(raw))).toBeNull();
    if (month === 3) expect(seasonsHeadline(genreBands(raw), 'en')).toBe('Pop led in the most months');
  });
});

describe('stream rendering', () => {
  it('uses the most listened album across songs and falls back to monochrome without a source', () => {
    const artwork = sample().songs[0].artwork;
    const singles = [60, 40, 30].map((time, index) => ({
      ...track(index + 1, 'Jazz', [time]), albumId: index ? 'album' : 'single',
      artwork: { ...artwork, bgColor: index ? '#223344' : '#556677' },
    }));
    const cover = genreSeasons(singles).genres[0].cover;
    expect(coverColor(cover)).toBe('#223344');
    expect(coverColor({ ...artwork, isPlaceholder: true })).toBeNull();
    expect(coverColor({ ...artwork, hasSourceBg: false })).toBeNull();
    const [first, next, mono] = bandTones(['#223344', '#223344', null], '#ffffff');
    expect(first?.fill).not.toBe(next?.fill);
    expect(mono).toBeNull();
    for (const tone of [first!, next!]) expect(contrastRatio(tone.ink, tone.fill)).toBeGreaterThan(4.5);
  });

  it('pinches at the middle for silence and labels an isolated peak on its own band', () => {
    const layers = streamBands([[0, 0, 0, 1, ...Array(8).fill(0)]], 1100, 600);
    expect(layers[0].path).toMatch(/^M0.00 300.00/);
    expect(layers[0].path).not.toMatch(/NaN|undefined/);
    expect(layers[0].label).toMatchObject({ month: 3, x: 300, y: 300 });
  });
});

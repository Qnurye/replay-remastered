import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { chapterFacts } from '../chapter-facts';
import { chapterLabel, monthCoverage, reportCoverage } from '../coverage';
import { loadDemoScenario } from '../demo/datasets';
import { LOCALE_LIST, t } from '../i18n';
import { factsSummaryCopy, summarizeFacts } from '../i18n/facts-summary';
import { methods } from '../i18n/methods';
import { computePosterLayout } from '../poster/render-poster';
import { parsePlayHistoryCsvText } from '../tier-b';
import type { DemoScenarioId, ReplayReport } from '../types';

function sample(id: DemoScenarioId = 'curator-2026') {
  const scenario = loadDemoScenario(id);
  if (scenario.kind !== 'dataset') throw new Error(id);
  return structuredClone(scenario.dataset);
}

function history(end: string) {
  const csv = [
    'Date Played,Track Description,Play Count,Play Duration Milliseconds,Track Duration Milliseconds',
    '2025-12-31,Prior - Other,80,700000,180000',
    '2026-03-09,Test - First,3,600000,245000',
    end + ',Test - Last,2,180000,',
    '2027-01-01,Future - Other,60,840000,210000',
  ].join('\n');
  return parsePlayHistoryCsvText(csv, 'private-name.csv');
}

function local(end: string) {
  const { dataset, tierB } = history(end);
  return buildReplayReport(dataset, tierB);
}

function posterHead(report: ReplayReport) {
  return computePosterLayout(report, 'a-front', 'zh').blocks
    .filter(item => item.kind === 'text' && item.y < 144)
    .map(item => item.kind === 'text' && item.text);
}

it.each(LOCALE_LIST)('keeps original ranks without narrating gaps in $value', ({ value }) => {
  const data = sample();
  data.source = 'apple-music';
  data.songs = data.songs.filter(song => [4, 6, 10, 11, 14, 15, 16, 17].includes(song.rank));
  const report = buildReplayReport(data, undefined, value);
  expect(chapterLabel(report, 'top-song', value)).toContain('4');
  expect(chapterLabel(report, 'top-songs', value)).toBe(t('slide03.chart', undefined, value));
  expect(report.portrait.mix.missingRanks).toEqual([1, 2, 3, 5, 7, 8, 9]);
  for (const slide of ['top-song', 'top-songs'] as const) {
    expect(summarizeFacts(report, slide, value).paragraphs).toEqual([factsSummaryCopy[value].source['apple-music']]);
  }
  expect(chapterFacts(report, 'top-songs', value).rows).toHaveLength(1);
  expect(report.portrait.cues['top-songs']).toMatchObject({
    line: report.topSong.name, proof: report.topSong.artistName, ranks: [4],
  });
  expect(chapterFacts(report, 'top-song', value).title).toBe(chapterLabel(report, 'top-song', value));
});

it('keeps a known winner without claiming the shortest runtime across a gap', () => {
  const data = sample();
  data.source = 'apple-music';
  data.songs = data.songs.filter(song => song.rank !== 2).map(song => ({
    ...song, durationInMillis: song.rank === 1 ? 60000 : 180000,
  }));
  const report = buildReplayReport(data);
  expect(report.topSong.rank).toBe(1);
  expect(report.portrait.lead.shortest).toBe(false);
  expect(chapterLabel(report, 'top-song', 'zh')).toBe('年度第一');
  expect(report.portrait.mix.missingRanks).toEqual([2]);
  expect(report.portrait.mix.totalSeconds).toBeNull();
});

it('distinguishes short charts from unavailable final ranks and handles an entirely missing top ten', () => {
  const data = sample();
  data.source = 'apple-music';
  const short = { ...data, songs: data.songs.filter(song => song.rank <= 4) };
  const complete = buildReplayReport(short);
  expect(complete.portrait.mix.totalSeconds).toBeGreaterThan(0);
  expect(chapterLabel(complete, 'top-songs', 'zh')).toBe('前十时长');
  const partial = buildReplayReport({ ...short, unavailableSongs: [{ rank: 5 }] });
  expect(partial.portrait.mix.missingRanks).toEqual([5]);
  expect(partial.portrait.mix.totalSeconds).toBeNull();
  expect(chapterFacts(partial, 'top-songs', 'zh').rows).toHaveLength(1);
  const later = { ...data, songs: data.songs.filter(song => song.rank > 10) };
  for (const locale of ['zh', 'en'] as const) {
    const report = buildReplayReport(later, undefined, locale);
    expect(report.topSong.rank).toBe(11);
    expect(report.slides).not.toContain('top-songs');
    expect(report.topSongs).toEqual([]);
    expect(chapterLabel(report, 'top-song', locale)).toContain('11');
    expect(computePosterLayout(report).blocks.length).toBeGreaterThan(0);
  }
});

it.each(LOCALE_LIST)('explains only the available poster data in $value', ({ value }) => {
  const report = buildReplayReport(sample());
  const copy = factsSummaryCopy[value];
  const paragraph = () => summarizeFacts(report, 'share-poster', value).paragraphs.join(' ');
  expect(paragraph()).toContain(copy.chapters['share-poster']);
  expect(paragraph()).not.toContain(copy.chartPoster);
  delete report.insights;
  expect(paragraph()).toContain(copy.chartPoster);
  expect(paragraph()).not.toContain(copy.chapters['share-poster']);
});

describe('chart dates', () => {
  it('keeps monthly data separate from the Apple annual cutoff, even after all twelve months arrive', () => {
    const data = sample();
    const demo = buildReplayReport(data);
    expect(reportCoverage(demo, 'en').range).toBe('Jan–Dec');
    const apple = buildReplayReport({ ...data, source: 'apple-music' });
    expect(monthCoverage(apple, 'en')).toBe('Jan–Dec');
    expect(reportCoverage(apple, 'zh').range).toBe('截止日未提供');
    expect(posterHead(apple)).toEqual(['Replay ’26 Remastered']);
    const poster = chapterFacts(apple, 'share-poster', 'zh');
    expect(poster.rows.at(-2)?.detail).toContain('封面可能带有歌名或艺人名');
    expect(poster.rows.at(-1)?.value).toBe('截止日未提供');
    expect(chapterFacts(demo, 'share-poster', 'zh').rows.at(-2)?.detail).toContain('本机绘制');
    expect(chapterFacts(apple, 'year-pulse', 'zh').rows[0].value).toBe('1 月–12 月');
    expect(chapterFacts(apple, 'color-ribbon', 'zh').rows.at(-1)?.detail).toContain('重新取榜');
  });

  it('does not fill in missing months or substitute the current day for an absent chart date', () => {
    const report = buildReplayReport(sample());
    const months = report.portrait.pulse.monthly;
    report.portrait.pulse.monthly = [months[11], months[1], months[1]];
    expect(reportCoverage(report, 'zh').range).toBe('2 个月的月榜');
    report.portrait.pulse.monthly = [months[8]];
    expect(reportCoverage(report, 'en').range).toBe('Sep');
    report.portrait.pulse.monthly = [];
    expect(reportCoverage(report, 'en').range).toBe('Sample chart');
    report.source = 'local';
    expect(reportCoverage(report, 'zh').range).toBe('截止日未提供');
  });

  it('keeps source and date coverage in the report details and off the shared poster', () => {
    const early = local('2026-11-13');
    const late = local('2026-12-31');
    expect(reportCoverage(early, 'en').range).toBe('Mar 9–Nov 13');
    expect(reportCoverage(late, 'en').range).toBe('Mar 9–Dec 31');
    expect(posterHead(early).join(' ')).not.toMatch(/本机|3月9日|11月13日/);
    expect(posterHead(late).join(' ')).not.toMatch(/本机|3月9日|12月31日/);
    expect(reportCoverage(local('2026-03-09'), 'en').range).toBe('Mar 9');
    expect(late.tierB?.totalPlays).toBe(5);
    expect(late.portrait.tracks.map(song => song.name)).toEqual(['First', 'Last']);
    const invalid = { ...late.tierB!, firstPlayDate: '2026-02-31' };
    expect(reportCoverage({ ...late, tierB: invalid }, 'en').range).toBe('Cutoff not supplied');
    expect(reportCoverage({ ...late, year: 2025 }, 'en').range).toBe('Cutoff not supplied');
  });

  it('identifies file dates separately when adding history to an Apple chart', () => {
    const data = { ...sample(), source: 'apple-music' as const };
    const { tierB } = history('2026-12-31');
    const apple = buildReplayReport(data);
    const enriched = buildReplayReport(data, tierB);
    expect(enriched.portrait.verdict).toEqual(apple.portrait.verdict);
    expect(enriched.portrait.sides).toEqual(apple.portrait.sides);
    expect(enriched.portrait.age).toEqual(apple.portrait.age);
    expect(posterHead(enriched).join(' ')).not.toMatch(/本机|Apple \+|3月9日|12月31日/);
    expect(chapterFacts(enriched, 'identity', 'zh').rows.at(-1)?.detail).toContain('日期只对应本机文件');
    expect(chapterFacts(enriched, 'identity', 'zh').rows.at(-1)?.detail).toContain('没有给出截止日');
    expect(JSON.stringify(computePosterLayout(enriched, 'b-front', 'zh'))).not.toMatch(/private-name|First|Last/);
  });
});

it.each(LOCALE_LIST)('explains the selected chapter and its source in $value', ({ value: locale }) => {
  const report = buildReplayReport(sample('classical-archivist'), undefined, locale);
  expect(report.slides).toHaveLength(13);
  const { range } = reportCoverage(report, locale);
  expect(Object.keys(methods[locale])).toEqual(Object.keys(methods.zh));
  for (const slide of report.slides) {
    const { title, rows } = chapterFacts(report, slide, locale);
    expect(title).toBe(t(`chapter.${slide}`, undefined, locale));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.at(-1)).toMatchObject({ value: range, detail: methods[locale].sample });
    for (const row of rows) {
      expect(row.label.trim()).toBeTruthy();
      expect(row.value.trim()).toBeTruthy();
      expect(JSON.stringify(row)).not.toMatch(/\{\w+\}|NaN|undefined/);
    }
  }
});

it('shows the actual denominators and a reproducible age and B-side', () => {
  const report = buildReplayReport(sample());
  const facts = (id: Parameters<typeof chapterFacts>[1]) => chapterFacts(report, id, 'zh').rows;
  expect(facts('release-era')[1]).toMatchObject({ value: '30 岁', detail: '2026 − 2014 + 18 = 30' });
  expect(facts('release-era')[2].value).toBe('A #1 / B #91');
  expect(facts('top-songs')[1].value).toBe('×3');
  expect(facts('new-vs-old')[0].value).toBe('22 / 100 (22%)');
  expect(facts('genre-map')[0].value).toBe('16 / 100 (16%)');
  expect(facts('identity')[0].value).toBe(facts('artists-albums')[0].value);
});

it('shows the chart entries behind a personal reading in the identity details', () => {
  const facts = (id: DemoScenarioId) => chapterFacts(buildReplayReport(sample(id)), 'identity', 'zh').rows;
  expect(facts('classical-archivist')).toContainEqual({
    label: '巴赫', value: '17 首, 3 组演奏者', detail: 'Glenn Gould, Hilary Hahn, Yo-Yo Ma',
  });
  expect(facts('curator-2026')).toContainEqual({
    label: '氛围音乐', value: '16 首', detail: '#3, #4, #5, #8, #12, #17, #20, #22, #25, #28, #32, #43, #55, #72, #84, #87',
  });
  expect(facts('edge-outdated-year')).toContainEqual({ label: '丑奴儿', value: '5 首', detail: '#2, #5, #15, #22, #40' });
});

it('preserves unknown albums, colors and durations in a short import instead of manufacturing measurements', () => {
  const report = local('2026-12-31');
  expect(report.portrait.light.validRanks).toEqual([]);
  expect(report.portrait.overlap.eligible).toEqual([]);
  expect(report.summaryCounts.albums).toBe(0);
  expect(report.topSongs[0]).toMatchObject({ durationInMillis: 245000, estimatedDuration: false });
  expect(report.topSongs[1]).toMatchObject({ durationInMillis: 90000, estimatedDuration: true });
  expect(report.portrait.age.listeningAge).toBeNull();
  expect(report.portrait.sides.match).toBe('rank');
  expect(report.portrait.verdict.archetypeKey).toBeNull();
  expect(chapterFacts(report, 'identity', 'zh').rows[0].value).toBe('2 / 20 (还差 18)');
  expect(chapterFacts(report, 'release-era', 'zh').rows[1].value).toBe('0 / 5 (还差 5)');
  const { dataset, tierB } = parsePlayHistoryCsvText('Date Played,Track Description\n2026-03-12,One - Track\n2026-03-13,Two - Song', 'empty.csv');
  const missing = buildReplayReport(dataset, tierB);
  expect(missing.portrait.mix.totalSeconds).toBeNull();
  expect(missing.topSong.durationInMillis).toBe(0);
  expect(chapterFacts(missing, 'top-songs', 'en').rows).toHaveLength(1);
  expect(summarizeFacts(missing, 'top-songs', 'en').paragraphs).toEqual([factsSummaryCopy.en.source.local]);
});

it('keeps decorative emoji out of interface text, translations and artwork code', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter(name => /\.(ts|svelte|css)$/.test(name) && !name.includes('__tests__'));
  expect(files).toContain('lib/poster/render-poster.ts');
  expect(files).toContain('lib/i18n/messages.ts');
  for (const file of files) {
    expect(readFileSync('src/' + file, 'utf8'), file)
      .not.toMatch(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF\p{Regional_Indicator}]|[0-9#*]\uFE0F?\u20E3/u);
  }
});

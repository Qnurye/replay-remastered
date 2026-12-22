import { expect, it } from 'vitest';
import { buildReplayReport, filterCharts, playThresholds } from '../analytics';
import { chapterFacts } from '../chapter-facts';
import { formatPercent, t } from '../i18n';
import { computePosterLayout, posterSides } from '../poster/render-poster';
import { releaseTicks, resolveSides, trackAt } from '../report-tracks';
import { historySources, parsePlayHistoryCsvText } from '../tier-b';

function history(size = 160) {
  const input = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count',
    ...Array.from({ length: size }, (_, i) => {
      const plays = [10, 5, 3, 2][Math.floor(i / 20)] ?? 1;
      return `20260101,${1000 + i},Artist - Track ${String(i).padStart(3, '0')},${plays}`;
    }),
  ].join('\n'), 'history.csv');
  for (const song of input.dataset.songs) {
    const beyond = song.rank > 100;
    song.albumName = 'Album ' + song.rank;
    song.releaseYear = beyond ? 2026 : 1980;
    song.releaseDate = String(song.releaseYear);
    song.genreNames = beyond ? ['Jazz'] : ['Rock'];
    song.composerName = beyond ? 'New Writer' : 'Writer ' + song.rank % 4;
  }
  return historySources(input);
}

it('uses every imported song once across year, recency, composer and genre charts', () => {
  const { dataset, tierB } = history();
  const last = dataset.songs.at(-1)!;
  last.genreNames = [];
  last.composerName = undefined;
  const report = buildReplayReport(dataset, tierB, 'en');
  const overview = buildReplayReport({ ...dataset, songs: dataset.songs.slice(0, 100) }, tierB, 'en');
  expect(dataset.songs).toHaveLength(160);
  expect(report.summaryCounts.songs).toBe(160);
  expect(tierB.totalPlays).toBe(480);
  expect(report.colorRibbon).toHaveLength(100);
  expect(report.topSong).toEqual(overview.topSong);
  expect(report.portrait.verdict).toEqual(overview.portrait.verdict);
  expect(report.analysis.tracks).toHaveLength(160);
  expect(report.releaseEra.buckets.map(bucket => [bucket.year, bucket.count, bucket.songs.length])).toEqual([
    [1980, 100, 100], [2026, 60, 60],
  ]);
  expect(report.analysis.age.birthYear).toBe(1997);
  expect(report.newVsOld).toMatchObject({ currentYearCount: 60, currentYearShare: 0.375, catalogCount: 100 });
  expect(report.analysis.split.boundary).toEqual([100, 101]);
  expect(report.composers.coveredCount).toBe(159);
  expect(report.composers.items[0]).toMatchObject({ name: 'New Writer', songCount: 59 });
  expect(report.analysis.territories.unknown).toEqual([160]);
  expect(report.genreMap.genres.map(group => [group.name, group.count])).toEqual([['Rock', 100], ['Jazz', 59], ['Other', 1]]);
  expect(report.slides).toContain('genre-map');
  expect(chapterFacts(report, 'new-vs-old', 'en').rows[0].value).toContain('60 / 160');
  expect(chapterFacts(report, 'composers', 'en').rows[0].value).toContain('159 / 160');
  expect(chapterFacts(report, 'genre-map', 'en').rows[1].value).toContain('59 / 160');
  const ticks = releaseTicks(report.analysis.tracks, 2026);
  expect(ticks.length).toBe(4);
  expect(ticks.reduce((n, tick) => n + tick.total, 0)).toBe(160);
  expect(ticks.reduce((n, tick) => n + tick.current, 0)).toBe(60);
  expect(releaseTicks([], 2026)).toEqual([]);
});

it('applies inclusive play thresholds to every chart without changing the report or the identity', () => {
  const { dataset, tierB } = history();
  const report = buildReplayReport(dataset, tierB, 'zh');
  const options = playThresholds(report.analysis.tracks);
  expect(options).toEqual([1, 2, 3, 5, 10]);
  expect(playThresholds(report.analysis.tracks.slice(40))).toEqual([1, 2, 3]);
  expect(filterCharts(report, 1)).toBe(report);
  for (const [minimum, total] of [[2, 80], [3, 60], [5, 40], [10, 20]]) {
    const filtered = filterCharts(report, minimum, 'zh');
    expect(filtered.analysis.tracks).toHaveLength(total);
    expect(filtered.analysis.tracks.every(song => song.history!.plays >= minimum)).toBe(true);
    expect(filtered.releaseEra.buckets[0].songs).toHaveLength(total);
    expect(filtered.newVsOld).toMatchObject({ currentYearCount: 0, catalogCount: total });
    expect(filtered.composers.coveredCount).toBe(total);
    expect(filtered.genreMap.genres[0].count).toBe(total);
    expect(filtered.analysis.age.birthYear).toBe(1980);
    expect(filtered.portrait).toBe(report.portrait);
    expect(filtered.identity).toBe(report.identity);
    expect(filtered.slides).toBe(report.slides);
    expect(filtered.topSong).toBe(report.topSong);
    expect(filtered.tierB).toBe(report.tierB);
  }
  expect(report.analysis.tracks).toHaveLength(160);
  expect(report.analysis.age.birthYear).toBe(1997);
  expect(report.analysis.split.current).toHaveLength(60);
});

it('keeps small shares visible when filtering large charts', () => {
  expect(formatPercent(3 / 1000, 'zh')).toBe('0.3%');
  expect(formatPercent(1 / 350, 'fr', false)).toBe('0,3');
  expect(formatPercent(1 / 10000, 'en')).toBe('<0.1%');
  expect(formatPercent(9999 / 10000, 'en')).toBe('>99.9%');
  expect(formatPercent(0, 'zh')).toBe('0%');
  expect(formatPercent(1, 'zh')).toBe('100%');
});

it('keeps sparse ranks, missing credits and undated titles visible without adding invented data', () => {
  const { dataset, tierB } = history(12);
  for (const song of dataset.songs) {
    const retained = song.rank === 3 || song.rank === 7;
    song.history!.plays = retained ? 3 : 1;
    if (retained) Object.assign(song, { releaseYear: 0, releaseDate: '', genreNames: [], composerName: undefined });
  }
  const report = buildReplayReport(dataset, tierB, 'zh');
  const filtered = filterCharts(report, 3, 'zh');
  const { analysis } = filtered;
  expect(analysis.tracks.map(track => track.rank)).toEqual([3, 7]);
  expect(trackAt(analysis, 7)?.rank).toBe(7);
  expect(trackAt(analysis, 1)).toBeNull();
  expect(resolveSides(analysis)).toMatchObject({ a: { rank: 3 }, b: { rank: 7 }, listeningAge: null });
  expect(filtered.releaseEra.buckets).toEqual([]);
  expect(filtered.composers.coveredCount).toBe(0);
  expect(analysis.territories.unknown).toEqual([3, 7]);
  expect(filtered.genreMap.genres[0].count).toBe(2);
  expect(posterSides(filtered)).toMatchObject({ a: { rank: 1 }, b: { rank: 7 }, bByAge: false });
});

it('keeps the poster and its facts aligned with the active age, span and B-side beyond rank 100', () => {
  const { dataset, tierB } = history();
  const representative = dataset.songs[151];
  representative.releaseYear = 1997;
  representative.releaseDate = '1997';
  const report = buildReplayReport(dataset, tierB, 'zh');
  expect(report.analysis.sides.b).toBe(152);
  expect(posterSides(report).b?.id).toBe(representative.id);
  expect(chapterFacts(report, 'share-poster', 'zh').rows[0].value).toBe('A #1 / B #152');
  for (const current of [report, filterCharts(report, 3, 'zh')]) {
    const lines = computePosterLayout(current, 'a-front', 'zh').blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
    const age = current.analysis.age.listeningAge!;
    const span = current.analysis.split.yearSpan!;
    expect(lines).toContain(t('poster.ageValue', { age }, 'zh'));
    expect(lines).toContain(span ? t('poster.spanValue', { span }, 'zh') : t('poster.sameYear', { year: 1980 }, 'zh'));
    expect(lines.join(' ')).not.toMatch(/本机|Apple \+/);
  }
});

it.each([
  ['muted', ['2c321b', '848b41', 'eeecea', 'cccccc', '151515'], 3],
  ['dark', ['ff9900', '002277', '006633', '882200'], 2],
  ['light', ['003377', 'ffaaaa', 'aaffaa', 'aaaaff'], 2],
  ['warm', ['00ff00', 'ff0000', 'ff6600', '2200ff'], 2],
  ['cool', ['00ff00', '0044ff', '00ffff', 'ff2200'], 2],
  ['balanced', ['220000', '33dd33', 'aaffaa', '007700'], 2],
] as const)('opens on the first eligible cover in a %s overview without reranking songs', (mood, colors, rank) => {
  const { dataset, tierB } = history(colors.length);
  dataset.songs.forEach((song, index) => {
    song.artwork = { ...song.artwork, bgColor: '#' + colors[index], hasSourceBg: true, isPlaceholder: false };
  });
  const report = buildReplayReport(dataset, tierB, 'zh');
  expect(report.portrait.light).toMatchObject({ paletteMood: mood, focusRank: rank });
  expect(report.colorRibbon[report.ribbonFocusIndex].rank).toBe(rank);
  expect(report.topSong.rank).toBe(1);
  expect(report.topSongs[0].id).toBe(dataset.songs[0].id);
});

it('skips generated or missing cover colors and falls back to the first rank when none are known', () => {
  const { dataset, tierB } = history(4);
  dataset.songs.forEach((song, index) => {
    song.artwork = { ...song.artwork, bgColor: '#999999', hasSourceBg: index !== 0, isPlaceholder: index === 1 };
  });
  expect(buildReplayReport(dataset, tierB).ribbonFocusIndex).toBe(2);
  dataset.songs.forEach(song => { song.artwork.hasSourceBg = false; });
  const fallback = buildReplayReport(dataset, tierB);
  expect(fallback.portrait.light.focusRank).toBeNull();
  expect(fallback.ribbonFocusIndex).toBe(0);
});

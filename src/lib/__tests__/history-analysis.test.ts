import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { chapterFacts } from '../chapter-facts';
import { formatPercent, t } from '../i18n';
import { computePosterLayout, posterSides } from '../poster/render-poster';
import { releaseTicks } from '../report-tracks';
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
  expect(report.colorRibbon).toHaveLength(1);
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

it('keeps small shares visible in large charts', () => {
  expect(formatPercent(3 / 1000, 'zh')).toBe('0.3%');
  expect(formatPercent(1 / 350, 'fr', false)).toBe('0,3');
  expect(formatPercent(1 / 10000, 'en')).toBe('<0.1%');
  expect(formatPercent(9999 / 10000, 'en')).toBe('>99.9%');
  expect(formatPercent(0, 'zh')).toBe('0%');
  expect(formatPercent(1, 'zh')).toBe('100%');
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
  const lines = computePosterLayout(report, 'a-front', 'zh').blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
  const age = report.analysis.age.listeningAge!;
  const span = report.analysis.split.yearSpan!;
  expect(lines).toContain(t('poster.ageValue', { age }, 'zh'));
  expect(lines).toContain(span ? t('poster.spanValue', { span }, 'zh') : t('poster.sameYear', { year: 1980 }, 'zh'));
  expect(lines.join(' ')).not.toMatch(/本机|Apple \+/);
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
  expect(report.portrait.tracks[report.ribbonFocusIndex].rank).toBe(rank);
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

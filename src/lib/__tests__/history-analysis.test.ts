import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { chapterFacts } from '../chapter-facts';
import { formatPercent, t } from '../i18n';
import { durationComparison } from '../i18n/duration-comparison';
import { summarizeFacts } from '../i18n/facts-summary';
import { clock, durationPair } from '../report-tracks';
import { mockPage } from '../poster/__tests__/mock-page';
import { topSongsPoster } from '../poster/pages/library';
import { computePosterLayout, posterSides } from '../poster/render-poster';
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

function importedLineup(durations: Record<number, number>, fallback = 180000, estimated?: number) {
  const { imported } = history();
  for (const song of imported.dataset.songs) {
    song.durationInMillis = durations[song.rank] ?? fallback;
    song.estimatedDuration = song.rank === estimated;
  }
  const { dataset, tierB } = historySources(imported);
  const report = buildReplayReport(dataset, tierB, 'zh');
  const page = mockPage(report, 'zh');
  const songs = report.topSongs;
  topSongsPoster(page, {
    songs, active: songs[1],
    seconds: song => (song.estimatedDuration ? '≈' : '') + clock(song.durationInMillis / 1000),
  });
  expect(page.text.mock.calls.map(([text]) => text)).toEqual(['单曲榜']);
  const rows = page.row.mock.calls.map(([row]) => row);
  expect(rows.map(row => row.title)).toEqual(songs.map(song => song.name));
  expect(rows).toHaveLength(10);
  const pair = durationPair(report);
  const line = pair && durationComparison(pair.longest, pair.shortest, 'zh')?.join('').replaceAll('\u00a0', ' ');
  return { rows, pair, line, report };
}

it('names the two extremes from the full import on screen but keeps the poster to ten songs', () => {
  const { report, pair, line } = importedLineup({ 101: 61000, 160: 610999 });
  expect(report.portrait.mix.totalSeconds).toBe(1800);
  expect(pair).toMatchObject({ longest: { rank: 160 }, shortest: { rank: 101 }, fits: 10 });
  expect(line).toBe('《Track 159》10 分 11 秒，可以循环《Track 100》10 次。');
  expect(chapterFacts(report, 'top-songs', 'zh').rows).toContainEqual(
    expect.objectContaining({ label: '#160 ÷ #101', value: '×10' }),
  );
  expect(summarizeFacts(report, 'top-songs', 'zh').paragraphs.join('')).toContain('第 160 名最长，第 101 名最短');
});

it('compares known imported tracks even when a top-ten rank is unavailable', () => {
  const { imported } = history();
  imported.dataset.songs = imported.dataset.songs.filter(song => song.rank !== 3);
  for (const song of imported.dataset.songs) {
    song.durationInMillis = song.rank === 28 ? 630000 : song.rank === 4 ? 90000 : 180000;
  }
  const { dataset, tierB } = historySources(imported);
  const report = buildReplayReport(dataset, tierB, 'en');
  expect(report.portrait.mix.missingRanks).toEqual([3]);
  expect(durationPair(report)).toMatchObject({ longest: { rank: 28 }, shortest: { rank: 4 }, fits: 7 });
  expect(durationPair(buildReplayReport(dataset, undefined, 'en'))).toBeNull();
  expect(summarizeFacts(report, 'top-songs', 'en').paragraphs.join('')).toContain('#28 is the longest and #4 is the shortest');
});

it('skips the comparison if the shorter track only fits once', () => {
  expect(importedLineup({ 37: 200000 }).pair).toBeNull();
});

it('keeps a long top-ten song and its duration in the original row', () => {
  const { rows, pair } = importedLineup({ 5: 440000 });
  expect(rows[4]).toMatchObject({ leading: '05', trailing: '7:20' });
  expect(pair).toMatchObject({ longest: { rank: 5 }, fits: 2 });
});

it('marks estimated lengths in the comparison and omits unknown durations on the poster', () => {
  const { rows, line } = importedLineup({ 11: 30000, 14: 125000 }, 0, 14);
  expect(rows.every(row => row.trailing === undefined)).toBe(true);
  expect(line).toBe('《Track 013》≈2 分 5 秒，可以循环《Track 010》≈4 次。');
});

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
  expect(report.colorRibbon).toEqual(overview.colorRibbon);
  expect(new Set(report.colorRibbon.map(band => band.hex)).size).toBeGreaterThan(1);
  expect(report.colorRibbon.every(band => !band.hasSourceBg)).toBe(true);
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
});

it('keeps small shares visible in large charts', () => {
  expect(formatPercent(3 / 1000, 'zh')).toBe('0.3%');
  expect(formatPercent(1 / 350, 'fr', false)).toBe('0,3');
  expect(formatPercent(1 / 10000, 'en')).toBe('<0.1%');
  expect(formatPercent(9999 / 10000, 'en')).toBe('>99.9%');
  expect(formatPercent(0, 'zh')).toBe('0%');
  expect(formatPercent(1, 'zh')).toBe('100%');
});

it('uses the full chart for the poster, its cover choice and the listening stats in the menu', () => {
  const { dataset, tierB } = history();
  const representative = dataset.songs[151];
  representative.releaseYear = 1997;
  representative.releaseDate = '1997';
  const report = buildReplayReport(dataset, tierB, 'zh');
  expect(report.analysis.sides.b).toBe(152);
  expect(posterSides(report).b?.id).toBe(representative.id);
  const facts = chapterFacts(report, 'share-poster', 'zh').rows;
  expect(facts[0]).toMatchObject({ label: '首歌上榜', value: '160' });
  expect(facts.map(row => row.value)).not.toContain('A #1 / B #152');
  const lines = computePosterLayout(report, 'a-front', 'zh').blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
  const age = report.analysis.age.listeningAge!;
  expect(lines).toContain(t('poster.ageValue', { age }, 'zh'));
  expect(lines).toEqual(expect.arrayContaining(['160', '首歌上榜', '上榜专辑', '上榜新歌', '59']));
  expect(lines.join(' ')).not.toMatch(/本机|Apple \+|#152|作品跨度|46 年|分钟/);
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

import JSZip from 'jszip';
import { afterEach, expect, it, vi } from 'vitest';
import { buildReplayReport } from '../analytics';
import { hydrateHistory } from '../api/history-catalog';
import { chapterFacts } from '../chapter-facts';
import { chartFront } from '../collection-lead';
import { loadDemoScenario } from '../demo/datasets';
import { genreReading } from '../genre-reading';
import { LOCALE_LIST } from '../i18n';
import { summarizeFacts } from '../i18n/facts-summary';
import { trackAt } from '../report-tracks';
import { historySources, parsePlayHistoryCsvText, parsePlayHistoryImport } from '../tier-b';
import type { RankedSong, ReplayDataset } from '../types';

const header = 'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds,Composer,Genre';
const current = [
  '20260101,111,Local - First,5,500000,Bach,Classical',
  '20260201,222,Artist - Same,2,300000,,',
  '20260202,333,Artist - Last,1,95000,,Jazz',
];
const earlier = [
  '20240305,111,Local - First (Old Title),40,9000000,Other Writer,Rock',
  '20230101,222,Artist - Same,9,900000,Bach,Classical',
  '20230102,901,Soloist - Partita,3,600000,Bach,Classical',
  '20240102,901,Soloist - Partita,4,800000,,',
  '20250103,902,Trio - Night,1,200000,,',
  '20250104,,Quartet - Untracked,2,,,',
];
const ignored = [
  '20270101,903,Future - Song,8,100000,Bach,Classical',
  '20250105,904,Blank - Count,,100000,Bach,Classical',
  '20250106,905,Zero - Count,0,100000,Bach,Classical',
  '20250107,906,,3,100000,Bach,Classical',
  '20259999,907,Broken - Date,3,100000,Bach,Classical',
];
const parse = (...rows: string[]) => parsePlayHistoryCsvText([header, ...rows].join('\n'), 'history.csv');
const everything = () => parse(...earlier, ...current, ...ignored);

function chart(entries: Array<Partial<RankedSong> & Pick<RankedSong, 'id' | 'rank'>>): ReplayDataset {
  const { insights, extended, ...local } = parse(...current).dataset;
  const songs = entries.map(entry => ({
    ...local.songs[0], history: undefined, name: 'Apple ' + entry.id, artistName: 'Apple Artist',
    composerName: undefined, genreNames: ['Pop'], durationInMillis: 200000, estimatedDuration: false, ...entry,
  }));
  return { ...local, source: 'apple-music', songs };
}

afterEach(() => vi.restoreAllMocks());

it('collects valid recordings from earlier years once and leaves every annual figure alone', () => {
  const full = everything();
  const annual = parse(...current);
  const { earlierSongs, songs, ...rest } = full.dataset;
  const { songs: annualSongs, ...annualRest } = annual.dataset;
  expect(earlierSongs?.map(song => [song.id, song.name, song.history])).toEqual([
    ['901', 'Partita', undefined], [expect.stringMatching(/^local-song-/), 'Untracked', undefined], ['902', 'Night', undefined],
  ]);
  expect(songs.map(({ earlierCredits, ...song }) => song)).toEqual(annualSongs);
  expect(rest).toEqual(annualRest);
  expect(full.tierB).toEqual(annual.tierB);
  expect(songs.map(song => song.earlierCredits)).toEqual([undefined, { composerName: 'Bach', genreNames: ['Classical'] }, undefined]);
});

it('counts composers and genres across years without moving the annual chapters', () => {
  const full = historySources(everything());
  const annual = historySources(parse(...current));
  const report = buildReplayReport(full.dataset, full.tierB, 'en');
  const year = buildReplayReport(annual.dataset, annual.tierB, 'en');
  expect(report.library.tracks.map(song => song.name)).toEqual(['First', 'Same', 'Last', 'Partita', 'Untracked', 'Night']);
  expect(new Set(report.library.tracks.map(song => song.rank)).size).toBe(6);
  expect(report.library.tracks.every(song => trackAt(report.library, song.rank) === song && song.appleRank === undefined)).toBe(true);
  expect(report.library.credits).toMatchObject([{ name: 'Bach', ranks: [1, 2, 4] }]);
  expect(report.library.credits[0].artists.map(artist => artist.name)).toEqual(['Local', 'Artist', 'Soloist']);
  expect(report.composers).toMatchObject({ enabled: true, coveredCount: 3, totalCount: 6, headline: 'Bach' });
  expect(report.genreMap.genres.map(genre => [genre.name, genre.count, genre.share])).toEqual([
    ['Classical', 3, 0.5], ['Jazz', 1, 1 / 6], ['Other', 2, 1 / 3],
  ]);
  expect(chapterFacts(report, 'composers', 'en').rows).toEqual([expect.objectContaining({ value: '3 / 6 (50%)' })]);
  expect(chapterFacts(report, 'genre-map', 'en').rows[0].value).toBe('3 / 6 (50%)');
  expect(report.analysis.tracks.map(song => song.name)).toEqual(['First', 'Same', 'Last']);
  expect(report.analysis.credits).toMatchObject([{ name: 'Bach', ranks: [1] }]);
  for (const key of ['summaryCounts', 'colorRibbon', 'releaseEra', 'newVsOld', 'artistsAndAlbums', 'identity', 'insights'] as const) {
    expect(report[key], key).toEqual(year[key]);
  }
  expect(report.topSongs.map(song => song.id)).toEqual(year.topSongs.map(song => song.id));
  expect(report.portrait.verdict).toEqual(year.portrait.verdict);
  expect(year.library).toBe(year.analysis);
});

it.each(LOCALE_LIST)('explains coverage across years in $value without quoting the annual chart', ({ value }) => {
  const { dataset, tierB } = historySources(everything());
  const report = buildReplayReport(dataset, tierB, value);
  for (const [slide, known] of [['composers', 3], ['genre-map', 4]] as const) {
    const { paragraphs, history } = summarizeFacts(report, slide, value);
    expect(paragraphs.join(' ').match(/\d+/g)).toEqual(expect.arrayContaining(['2026', '6', String(known)]));
    expect(history).toBeNull();
  }
});

it('shows a single credited composer from an import while a chart still needs three', () => {
  const { dataset, tierB } = historySources(parse(...current));
  expect(buildReplayReport(dataset, tierB).slides).toContain('composers');
  expect(buildReplayReport({ ...dataset, source: 'apple-music' }).slides).not.toContain('composers');
  const uncredited = historySources(parse('20260101,1,A - One,1,1000,,', '20260102,2,B - Two,1,1000,,', '20250101,3,C - Three,1,1000,,'));
  const report = buildReplayReport(uncredited.dataset, uncredited.tierB);
  expect(report.slides).not.toContain('composers');
  expect(report.slides).not.toContain('genre-map');
  expect(report.genreMap.genres).toMatchObject([{ count: 3, share: 1 }]);
});

it('keeps Apple ranks and gaps, and never promotes imported songs into a short top ten', () => {
  const official = chart([{ id: '111', rank: 1 }, { id: '901', rank: 4 }, { id: '950', rank: 7 }]);
  const { dataset, tierB } = historySources(everything(), official);
  const report = buildReplayReport(dataset, tierB, 'en');
  const apple = buildReplayReport(official, undefined, 'en');
  expect(report.library.tracks.map(song => [song.id, song.appleRank])).toEqual([
    ['111', 1], ['901', 4], ['950', 7], ['222', undefined], ['333', undefined],
    [expect.stringMatching(/^local-song-/), undefined], ['902', undefined],
  ]);
  expect(report.topSongs.map(song => song.rank)).toEqual([1, 4, 7]);
  const tracks = report.portrait.tracks.map(song => ({ ...song, durationInMillis: song.appleRank ? 180000 : 420000 }));
  const reading = genreReading('electronic', tracks, [8], null, 2026, 'en');
  expect(reading?.aside).not.toContain('7:00');
  expect(chartFront(report.portrait.tracks).map(song => song.rank)).toEqual([1, 4, 7]);
  expect(report.portrait.overlap).toEqual(apple.portrait.overlap);
  expect(report.portrait.mix).toEqual(apple.portrait.mix);
  expect(report.library.credits).toMatchObject([{ name: 'Bach' }]);
  expect(report.library.credits[0].ranks).toHaveLength(3);
  expect(report.analysis.tracks).toHaveLength(5);
  expect(apple.library).toBe(apple.analysis);
  expect(apple.library.tracks.map(song => song.appleRank)).toEqual([1, 4, 7]);
});

it('uses chart positions as Apple ranks in a sample', () => {
  const demo = loadDemoScenario('curator-2026');
  if (demo.kind !== 'dataset') throw new Error(demo.kind);
  const report = buildReplayReport(demo.dataset);
  expect(report.library).toBe(report.analysis);
  expect(report.library.tracks.every(song => song.appleRank === song.rank)).toBe(true);
});

it('joins a named play to one known recording and keeps ambiguous versions apart', () => {
  const named = '20250201,,Artist - Same,3,,Handel,Baroque';
  const joined = parse(...current, named).dataset;
  expect(joined.earlierSongs).toBeUndefined();
  expect(joined.songs.find(song => song.id === '222')?.earlierCredits).toEqual({ composerName: 'Handel', genreNames: ['Baroque'] });
  const versions = parse(...current, '20260203,444,Artist - Same,1,,,', named).dataset;
  expect(versions.earlierSongs).toMatchObject([{ name: 'Same', composerName: 'Handel' }]);
  expect(versions.songs.every(song => !song.earlierCredits)).toBe(true);
  const reversed = parse('20260101,,Artist - Same,1,,,', '20250201,222,Artist - Same,3,,Handel,').dataset;
  expect(reversed.earlierSongs).toBeUndefined();
  expect(reversed.songs[0].earlierCredits?.composerName).toBe('Handel');
  const twice = parse(...current, '20240201,777,Band - Tune,1,,,', '20230201,,Band - Tune,1,,Handel,').dataset;
  expect(twice.earlierSongs).toMatchObject([{ id: '777', earlierCredits: { composerName: 'Handel' } }]);
});

it('fills earlier recordings from the library file in the same export', async () => {
  const folder = 'Apple Music Activity/';
  const zip = new JSZip()
    .file(folder + 'Apple Music - Play History Daily Tracks.csv', [header, ...current, '20240102,901,Soloist - Partita,4,800000,,'].join('\n'))
    .file(folder + 'Apple Music Library Tracks.json', JSON.stringify([
      { 'Apple Music Track Identifier': 901, Composer: 'Bach', Genre: 'Classical', Album: 'Partitas' },
    ]));
  const { dataset } = await parsePlayHistoryImport(new File([await zip.generateAsync({ type: 'arraybuffer' })], 'export.zip'));
  expect(dataset.earlierSongs).toMatchObject([
    { id: '901', composerName: 'Bach', genreNames: ['Classical'], albumName: 'Partitas' },
  ]);
});

it('never looks up identifiers that only appear in earlier years', async () => {
  const requested: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    if (input === '/token') return Response.json({ token: 'public-developer-token', expiresIn: 60 });
    requested.push(decodeURIComponent(String(input)));
    return Response.json({ data: [{
      id: '222', type: 'songs',
      attributes: { name: 'Same', artistName: 'Artist', albumName: 'Record', genreNames: [], durationInMillis: 150000, url: 'https://music.apple.com/us/song/222' },
    }] });
  });
  const { dataset } = everything();
  const hydrated = await hydrateHistory(dataset, '/token', new AbortController().signal);
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.join(' ')).toContain('111');
  expect(requested.join(' ')).not.toMatch(/90[1-7]/);
  expect(hydrated.songs[1]).toMatchObject({ albumName: 'Record', earlierCredits: { composerName: 'Bach' } });
  expect(hydrated.earlierSongs).toEqual(dataset.earlierSongs);
});

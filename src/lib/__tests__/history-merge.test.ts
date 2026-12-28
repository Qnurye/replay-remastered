import { expect, it } from 'vitest';
import { buildReplayReport, buildReportState } from '../analytics';
import { historySources, parsePlayHistoryCsvText } from '../tier-b';
import { summarizeFacts } from '../i18n/facts-summary';
import { LOCALE_LIST } from '../i18n';
import type { RankedSong, ReplayDataset } from '../types';

const imported = () => parsePlayHistoryCsvText([
  'Date Played,Track Identifier,Track Description,Composer,Play Count,Play Duration Milliseconds',
  '20260101,111,Local - First,Composer,5,500000',
  '20260201,222,Artist - Same,,2,300000',
  '20260202,333,Artist - Last,,1,95000',
].join('\n'), 'private-file.csv');

function track(id: string, rank: number, name = 'Same'): RankedSong {
  return {
    ...imported().dataset.songs[0], rank, id, name, history: undefined, artistName: 'Artist',
    albumId: '99', albumName: 'The Album', composerName: undefined, genreNames: ['Jazz'],
    durationInMillis: 200000, estimatedDuration: false, releaseDate: '2006-01-02', releaseYear: 2006,
    appleMusicUrl: 'https://music.apple.com/us/song/' + id,
    artwork: { ...imported().dataset.songs[0].artwork, url: 'https://is1-ssl.mzstatic.com/' + id + '.jpg', hasSourceBg: true },
  };
}

function live(songs = [track('444', 1), track('111', 2, 'Renamed')]): ReplayDataset {
  const { insights, ...local } = imported().dataset;
  return {
    ...local, source: 'apple-music', songs,
    extended: {
      monthly: [{ month: 1, topSong: songs[0] }], ratingsAvailable: true, libraryAvailable: true,
      songSignals: { '444': { rating: 1, inLibrary: true } }, recentRotation: [],
      multiYear: [{ year: 2025, songCount: 50, averageYear: 2005 }],
      previousYear: { year: 2025, topSongIds: ['111'], topSongKeys: [], topArtistNames: [], topAlbumKeys: [] },
    },
  };
}

it('compares imported durations after enrichment without including Apple-only songs', () => {
  const input = imported();
  const official = live();
  official.songs[0].durationInMillis = 1800000;
  const { tierB } = historySources(input, official);
  expect(tierB.chart.durationComparison).toEqual({
    longestRank: 2, shortestRank: 4,
  });
});

it('uses the appended chart position of a local-only song after merging', () => {
  const input = imported();
  input.dataset.songs[2].durationInMillis = 750000;
  const { dataset, tierB } = historySources(input, live());
  expect(tierB.chart.durationComparison?.longestRank).toBe(4);
  expect(dataset.songs[3].id).toBe('333');
});

it('excludes missing and invalid durations and avoids a one-song comparison', () => {
  const input = imported();
  input.dataset.songs[0].durationInMillis = Number.POSITIVE_INFINITY;
  input.dataset.songs[1].durationInMillis = 0;
  expect(historySources(input).tierB.chart.durationComparison).toBeUndefined();
  input.dataset.songs[1].durationInMillis = 290000;
  expect(historySources(input).tierB.chart.durationComparison).toEqual({
    longestRank: 2, shortestRank: 3,
  });
});

it('combines both charts by ID and keeps pristine originals for clear and sign out', () => {
  const input = imported();
  const official = live();
  const before = structuredClone({ input, official });
  const { dataset, tierB, imported: retained, official: original } = historySources(input, official);
  expect(dataset.songs.map(s => [s.id, s.rank])).toEqual([['444', 1], ['111', 2], ['222', 3], ['333', 4]]);
  expect(retained.dataset).toBe(input.dataset);
  expect(original).toBe(official);
  expect(tierB.chart).toMatchObject({ total: 3, shared: 1, officialTotal: 2, covers: 1, details: 1 });
  expect(tierB.totalPlays).toBe(8);
  expect(dataset.songs.reduce((sum, song) => sum + (song.history?.plays ?? 0), 0)).toBe(8);
  expect(dataset.songs[1]).toMatchObject({ name: 'Renamed', composerName: 'Composer', history: { plays: 5, ms: 500000 },
    durationInMillis: 200000, artwork: official.songs[1].artwork });
  expect(dataset.songs[1].history?.months).toEqual([500000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(dataset.songs[2].history?.months).toEqual([0, 300000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  expect(dataset.insights).toEqual({ totalMinutes: 15, monthlyMs: [500000, 395000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: null });
  expect(dataset.songs[0].history).toBeUndefined();
  expect(dataset.songs[2].artwork.url).toMatch(/^data:/);
  expect(dataset.extended?.monthly.map(item => [item.month, item.topSong?.id])).toEqual([[1, '444'], [2, '222']]);
  expect(retained.dataset.extended?.monthly.map(item => item.topSong?.id)).toEqual(['111', '222']);
  const report = buildReplayReport(dataset, tierB);
  expect(report.portrait.pulse.previousYear?.returningSongRanks).toEqual([2]);
  expect(report.portrait.pulse.signals.lovedRanks).toEqual([1]);
  expect(report.portrait.pulse.signals.inLibraryRanks).toEqual([1]);
  expect(report.portrait.craft.multiYear).toEqual(official.extended!.multiYear);
  expect({ input, official }).toEqual(before);
  expect(historySources(input).tierB.chart).toMatchObject({ shared: undefined, covers: 0 });
  for (const { value } of LOCALE_LIST) {
    const summary = summarizeFacts(report, 'top-song', value).history;
    expect(summary).not.toMatch(/private-file|undefined|NaN|\{\w+\}/);
    expect(summary).toContain('8');
  }
});

it('matches unambiguous title and artist pairs without converting same-name releases into a match', () => {
  const input = parsePlayHistoryCsvText('Track Name,Last Played Date,Is User Initiated\nＡrtist - Same,1767225600000,true', 'songs.csv');
  expect(historySources(input, live()).tierB.chart?.shared).toBe(1);
  const ambiguous = historySources(input, live([track('123', 1), track('124', 2)]));
  expect(ambiguous.tierB.chart).toMatchObject({ shared: 0, covers: 0 });
  expect(ambiguous.dataset.songs[2].artwork.url).toMatch(/^data:/);
});

it('requires real duration and album evidence when activity events lack the artist', () => {
  const activity = (album: string, duration: number) => parsePlayHistoryCsvText([
    'Event Type,Event Start Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Duration In Milliseconds',
    `PLAY_END,2026-02-04T11:35:00Z,Same,${album},200000,${duration}`,
  ].join('\n'), 'events.csv');
  const exact = historySources(activity('The Album', 199200), live());
  expect(exact.tierB.chart).toMatchObject({ shared: 1, covers: 1, details: 1 });
  expect(exact.dataset.songs[0].artistName).toBe('Artist');
  for (const input of [activity('', 200000), activity('The Album', 0), activity('Other', 200000), activity('The Album', 180000)]) {
    expect(historySources(input, live()).tierB.chart?.shared).toBe(0);
  }
});

it.each([{ year: 2025 }, { source: 'demo' as const }, { source: 'local' as const }])('keeps incompatible charts separate (%o)', mismatch => {
  const input = imported();
  const sources = historySources(input, { ...live(), ...mismatch });
  expect(sources.official).toBeUndefined();
  expect(sources.dataset).toBe(input.dataset);
  expect(sources.tierB.chart?.shared).toBeUndefined();
});

it('keeps Apple-only songs in the full analysis', () => {
  const { dataset, tierB } = historySources(imported(), live());
  const report = buildReplayReport(dataset, tierB, 'zh');
  expect(report.analysis.tracks.map(song => song.id)).toEqual(['444', '111', '222', '333']);
  expect(report.topSong.id).toBe('444');
  expect(report.tierB?.totalPlays).toBe(8);
});

it('omits untitled plays from the chart while keeping their rank, play counts and recoverable IDs', () => {
  const input = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count,Track Duration Milliseconds',
    '20260101,111,,5,200000',
    '20260202,222,夜班电车,3,180000',
    '20260303,333,Artist - Song,1,160000',
  ].join('\n'), 'history.csv');
  const { dataset, tierB } = historySources(input);
  const report = buildReplayReport(dataset, tierB, 'zh');
  expect(tierB.totalPlays).toBe(9);
  expect(report.topSongs.map(song => song.rank)).toEqual([2, 3]);
  expect(report.topSong).toMatchObject({ name: '夜班电车', artistName: '', appleMusicUrl: '' });
  expect(report.topSongs[1].appleMusicUrl).toContain('/search?term=Song%20Artist');
  expect(report.portrait.mix.totalSeconds).toBeNull();
  expect(report.portrait.pulse.monthly.map(entry => entry.month)).toEqual([2, 3]);
  expect(report.portrait.pulse.monthly[0].topArtist).toBeUndefined();
  expect(report.portrait.pulse.monthly[0].topSong).toMatchObject({ name: '夜班电车', artistName: '', appleMusicUrl: '' });
  expect(buildReportState({ ...dataset, songs: [dataset.songs[0]] }).kind).toBe('empty');
  const official = live([track('444', 2)]);
  official.unavailableSongs = [{ id: '111', rank: 1 }];
  const unresolved = historySources(input, official);
  expect(unresolved.dataset.unavailableSongs).toEqual(official.unavailableSongs);
  expect(buildReplayReport(unresolved.dataset).topSong.rank).toBe(2);
  const restored = historySources(input, live([track('111', 1, 'First')]));
  expect(buildReplayReport(restored.dataset).topSong).toMatchObject({ name: 'First', rank: 1, history: { plays: 5 } });
});

it('uses a later title and artist for plays with the same local track ID', () => {
  const { dataset, tierB } = parsePlayHistoryCsvText([
    'Date Played,Track Identifier,Track Description,Play Count',
    '20260101,111,N/A,5',
    '20260202,111,Artist - Song,2',
  ].join('\n'), 'history.csv');
  expect(dataset.songs).toMatchObject([{ name: 'Song', artistName: 'Artist', history: { plays: 7 } }]);
  expect(tierB.busiestDay.topTrack).toBe('Song');
  expect(tierB.monthlyTop.map(item => item.topTrack)).toEqual(['Song', 'Song']);
});

it('restores a missing Replay position only from its exact imported ID and reserves unresolved trailing ranks', () => {
  const input = imported();
  input.dataset.songs[1].catalogMatch = { id: '222', by: 'title' };
  const official = live([track('444', 4)]);
  official.unavailableSongs = [{ rank: 1, id: '111' }, { rank: 2, id: '222' }, { rank: 3 }, { rank: 5, id: '555' }];
  const original = structuredClone(official);
  const { dataset, tierB } = historySources(input, official);
  expect(dataset.songs.map(song => [song.rank, song.id])).toEqual([[1, '111'], [4, '444'], [6, '222'], [7, '333']]);
  expect(dataset.unavailableSongs?.map(entry => entry.rank)).toEqual([2, 3, 5]);
  expect(tierB.chart).toMatchObject({ shared: 1, officialTotal: 5 });
  expect(dataset.songs[0].history?.plays).toBe(5);
  expect(buildReplayReport(dataset, tierB).topSong.id).toBe('111');
  expect(official).toEqual(original);
});

it('matches exact identifiers before equivalent versions without losing either play history', () => {
  const input = imported();
  input.dataset.songs[0].catalogMatch = { id: '222', by: 'equivalent' };
  input.dataset.songs[2].catalogMatch = { id: '444', by: 'equivalent' };
  const { dataset, tierB } = historySources(input, live([track('222', 1), track('444', 2)]));
  expect(tierB.chart?.shared).toBe(2);
  expect(dataset.songs.map(song => [song.id, song.history?.plays])).toEqual([['222', 2], ['444', 1], ['111', 5]]);
  expect(dataset.songs.reduce((n, song) => n + song.history!.plays, 0)).toBe(tierB.totalPlays);
});

it('matches the equivalent ID returned with a Replay song only when its original has no match', () => {
  const replay = { ...track('501', 4), catalogMatch: { id: '222', by: 'equivalent' as const } };
  const { dataset, tierB } = historySources(imported(), live([replay]));
  expect(tierB.chart?.shared).toBe(1);
  expect(dataset.songs.map(song => song.id)).toEqual(['501', '111', '333']);
  expect(dataset.songs[0]).toMatchObject({ appleRank: 4, history: { plays: 2 } });
  const exact = historySources(imported(), live([replay, track('222', 7)]));
  expect(exact.dataset.songs.map(song => song.history?.plays)).toEqual([undefined, 2, 5, 1]);
});

it('preserves monthly artwork, fills absent monthly winners, and uses recent covers without inventing new plays', () => {
  const input = imported();
  const official = live();
  official.extended!.monthly = [
    { month: 1, topSong: track('333', 1, 'Last') },
    { month: 2, topArtist: { id: '12', name: 'Monthly artist' } },
  ];
  official.extended!.recentRotation = [{ ...track('222', 1), inAnnualRank: null }, { ...track('555', 2), inAnnualRank: null }];
  const { dataset, tierB, missingArtwork } = historySources(input, official);
  expect(dataset.extended?.monthly[0].topSong?.artwork.url).toContain('/333.jpg');
  expect(dataset.extended?.monthly[1]).toMatchObject({ topArtist: { id: '12' }, topSong: { id: '222' } });
  expect(dataset.extended?.monthly[1].topSong?.artwork.url).toContain('/222.jpg');
  expect(dataset.songs.map(song => song.id)).not.toContain('555');
  expect(missingArtwork.size).toBe(0);
  expect(tierB.chart).toMatchObject({ covers: 3, shared: 1 });
  expect(tierB.totalPlays).toBe(8);
  expect(historySources(input).tierB.chart?.covers).toBe(0);
});

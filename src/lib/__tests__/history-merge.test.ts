import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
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
  return {
    ...imported().dataset, source: 'apple-music', songs,
    extended: {
      monthly: [{ month: 1, topSong: songs[0] }], ratingsAvailable: true, libraryAvailable: true,
      songSignals: { '444': { rating: 1, inLibrary: true } }, recentRotation: [],
      multiYear: [{ year: 2025, songCount: 50, averageYear: 2005 }],
      previousYear: { year: 2025, topSongIds: ['111'], topSongKeys: [], topArtistNames: [], topAlbumKeys: [] },
    },
  };
}

it('links by recording ID, preserves each chart and keeps pristine originals for clear and sign out', () => {
  const input = imported();
  const official = live();
  const before = structuredClone({ input, official });
  const { apple, local, tierB } = historySources(input, official);
  expect(apple?.songs.map(s => [s.id, s.rank])).toEqual([['444', 1], ['111', 2]]);
  expect(local.songs.map(s => [s.id, s.rank])).toEqual([['111', 1], ['222', 2], ['333', 3]]);
  expect(tierB.chart).toMatchObject({ total: 3, shared: 1, officialTotal: 2, covers: 1, details: 1 });
  expect(tierB.totalPlays).toBe(8);
  expect(apple?.songs[1]).toMatchObject({ name: 'Renamed', composerName: 'Composer', history: { plays: 5, ms: 500000 } });
  expect(apple?.songs[0].history).toBeUndefined();
  expect(local.songs[0]).toMatchObject({ durationInMillis: 200000, composerName: 'Composer', artwork: official.songs[1].artwork });
  expect(local.songs[1].artwork.url).toMatch(/^data:/);
  expect(apple?.extended?.monthly.map(item => [item.month, item.topSong?.id, !!item.fromHistory]))
    .toEqual([[1, '444', false], [2, '222', true]]);
  expect(local.extended?.monthly.map(item => item.topSong?.id)).toEqual(['111', '222']);
  const report = buildReplayReport(apple!, tierB);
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
  expect(ambiguous.local.songs[0].artwork.url).toMatch(/^data:/);
});

it('requires real duration and album evidence when activity events lack the artist', () => {
  const activity = (album: string, duration: number) => parsePlayHistoryCsvText([
    'Event Type,Event Start Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Duration In Milliseconds',
    `PLAY_END,2026-02-04T11:35:00Z,Same,${album},200000,${duration}`,
  ].join('\n'), 'events.csv');
  const exact = historySources(activity('The Album', 199200), live());
  expect(exact.tierB.chart).toMatchObject({ shared: 1, covers: 1, details: 1 });
  expect(exact.local.songs[0].artistName).toBe('Artist');
  for (const input of [activity('', 200000), activity('The Album', 0), activity('Other', 200000), activity('The Album', 180000)]) {
    expect(historySources(input, live()).tierB.chart?.shared).toBe(0);
  }
});

it.each([{ year: 2025 }, { source: 'demo' as const }, { source: 'local' as const }])('keeps incompatible charts separate (%o)', mismatch => {
  const input = imported();
  const sources = historySources(input, { ...live(), ...mismatch });
  expect(sources.apple).toBeUndefined();
  expect(sources.official).toBeUndefined();
  expect(sources.local).toBe(input.dataset);
  expect(sources.tierB.chart?.shared).toBeUndefined();
});

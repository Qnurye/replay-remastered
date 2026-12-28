import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { buildReplayReport } from '../analytics';
import { DAILY_TRACKS_CSV as dailyName } from '../history-files';
import { historyNote, historyStats } from '../history-summary';
import { LOCALE_LIST, t } from '../i18n';
import { summarizeFacts } from '../i18n/facts-summary';
import { clockRange, clockSelection } from '../listening-insights';
import { importReason } from '../metrics';
import { parsePlayHistoryCsvText, parsePlayHistoryImport, parseTierBFile, parseTierBCsvText } from '../tier-b';

const daily = [
  'Date Played,Track Identifier,Track Description,Play Count,Skip Count,Play Duration Milliseconds,Hours',
  '20260101,101,A - Song,2,0,420000,"10, 11"',
  '20260103,202,B - Track,1,0,60000,12',
  '20260103,303,C - Other,0,2,0,13',
].join('\n');

const activity = [
  'Event Type,Event Start Timestamp,Event End Timestamp,Song Name,Album Name,Play Duration Milliseconds,End Reason Type,UTC Offset In Seconds',
  'PLAY_END,2025-12-31T23:59:30Z,2026-01-01T00:01:00Z,Old,Old Album,90000,NATURAL_END_OF_TRACK,28800',
  'PLAY_START,2026-01-01T09:00:00Z,,Song,First,,,-18000',
  'PLAY_END,2026-01-01T09:00:00Z,2026-01-01T09:04:00Z,Song,First,240000,NATURAL_END_OF_TRACK,-18000',
  'PLAY_END,2026-01-02T10:00:00Z,2026-01-02T10:01:00Z,Song,Second,60000,TRACK_SKIPPED_FORWARDS,-18000',
  'PLAY_END,2026-01-03T11:00:00Z,2026-01-03T11:03:00Z,Song,First,180000,NATURAL_END_OF_TRACK,28800',
  'LYRIC_DISPLAY,2026-01-04T11:00:00Z,,Lyrics,First,180000,,28800',
  'PLAY_END,2026-01-05T12:00:00Z,,Empty,First,0,FAILED_TO_LOAD,28800',
].join('\r\n');

const activityClock = Array.from({ length: 24 }, (_, hour) =>
  ({ 4: 240000, 5: 60000, 7: 30000, 8: 60000, 19: 180000 })[hour] ?? 0);

const activitySongs = [
  { name: 'Old', artistName: '', albumName: 'Old Album', hourlyMs: activityClock.map((ms, h) => h === 7 || h === 8 ? ms : 0) },
  { name: 'Song', artistName: '', albumName: 'First', hourlyMs: activityClock.map((ms, h) => h === 4 || h === 19 ? ms : 0) },
  { name: 'Song', artistName: '', albumName: 'Second', hourlyMs: activityClock.map((ms, h) => h === 5 ? ms : 0) },
];

const activityName = 'Apple Music Play Activity.csv';
const recentName = 'Apple Music - Recently Played Tracks.csv';
const tracks = [
  'Track Name,Last Played Date,Is User Initiated',
  'One - First,1767225599000,false',
  'One - First,1767225600000,true',
  'One - First,1767225600000,false',
  'One - First,1767312000000,false',
  'Two - Second,1767312000000,true',
].join('\n');

async function zipped(zip: JSZip, name = 'export.zip') {
  return new File([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], name);
}

it('fills the gap after the last daily date only with dated, distinct, non-overlapping recent plays', async () => {
  const recent = [
    'Track Reference,Track Description,First Event Timestamp,Last Event Start Timestamp,Total plays,Total skips,Total play duration in millis,Media duration in millis',
    '101,A - Song,2026-01-04T09:00:00Z,2026-01-04T09:00:00Z,1,0,210000,210000',
    '404,D - Latest,2026-01-04T01:00:00Z,2026-01-04T10:00:00Z,2,0,240000,120000',
    '404,D - Latest,2026-01-04T01:00:00Z,2026-01-04T10:00:00Z,2,0,240000,120000',
    '202,B - Track,2026-01-03,2026-01-03,1,0,60000,60000',
    '303,C - Other,2026-01-03,2026-01-04,2,0,240000,120000',
    '505,E - Other,2026-01-05,2026-01-06,2,0,240000,120000',
    '606,F - Skip,2026-01-04,2026-01-04,0,2,0,240000',
    '707,G - Unknown,2026-01-04,2026-01-04,1,0,N/A,120000',
    '808,H - Ambiguous,2026-01-05,2026-01-05,1,0,50000,50000',
    '808,H - Conflict,2026-01-05,2026-01-05,2,0,50000,50000',
    '909,I - Other season,2027-01-05,2027-01-05,1,0,50000,50000',
    'N/A,J - Unmatched,2026-01-04,2026-01-04,1,0,50000,50000',
    '111,K - Missing start,,2026-01-05,1,0,50000,50000',
  ].join('\n');
  const file = await zipped(new JSZip().file(dailyName, daily).file(recentName, recent).file(activityName, activity));
  const { dataset, tierB } = await parsePlayHistoryImport(file);
  expect(tierB).toMatchObject({
    recordKind: 'plays', activeDays: 3, longestStreakDays: 2, lastPlayDate: '2026-01-04', totalPlays: 6, totalMinutes: 16,
    recentExtension: { dailyEnd: '2026-01-03', plays: 3 }, activityCoverage: { activeDays: 3 },
  });
  expect(await parseTierBFile(file)).toEqual(tierB);
  expect(dataset.songs.map(song => [song.id, song.history?.plays])).toEqual([['101', 3], ['404', 2], ['202', 1]]);
  expect(dataset.songs[1]).toMatchObject({ name: 'Latest', durationInMillis: 120000, estimatedDuration: false });
  for (const { value } of LOCALE_LIST) {
    const note = historyNote(tierB, value);
    expect(note).toContain('2026-01-03');
    expect(note).not.toMatch(/undefined|NaN|\{\w+\}/);
  }
  expect(historyNote(tierB, 'zh')).toContain('补充 3 次');
});

it('preserves daily totals if the snapshot is damaged or belongs to a different folder', async () => {
  const recent = [
    'Track Reference,Track Description,First Event Timestamp,Last Event Start Timestamp,Total plays,Total play duration in millis',
    '555,E - Missing,2026-01-05,2026-01-05,1,120000',
  ].join('\n');
  const file = await zipped(new JSZip().file('mine/' + dailyName, daily)
    .file('other/' + recentName, recent).file('mine/' + recentName, recent + '\n"unterminated'));
  expect(await parsePlayHistoryImport(file)).toEqual(parsePlayHistoryCsvText(daily, file.name));
});

it('adds confirmed recordings on missing days without inferring play counts or listening time', async () => {
  const end = '2026-01-02T02:00:01.123Z';
  const time = Date.parse(end);
  const index = [
    'Track Name,Last Played Date,Is User Initiated',
    'D - Absent,' + time + ',true',
    'D - Absent,' + time + ',false',
    'D - Absent,' + (time + 60000) + ',false',
    'E - Late,' + (time + 1) + ',true',
    'E - Skip,' + time + ',true',
    'F - Song,' + time + ',true',
    'G - Ambiguous,' + time + ',true',
    'H - Ambiguous,' + time + ',true',
    'I - Duplicate,' + time + ',true',
    'J - Covered,' + (time - 86400000) + ',true',
  ].join('\n');
  const segment = 'PLAY_END,2026-01-02T01:59:00Z,' + end + ',Absent,Suite,61123,61123,NATURAL_END_OF_TRACK,ALBUM,Suite,555';
  const events = [
    'Event Type,Event Start Timestamp,Event End Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Duration In Milliseconds,End Reason Type,Container Type,Container Album Name,Container ID',
    segment.replace('ALBUM,Suite,555', 'PLAYLIST,Suite,888'),
    segment.replace('02:00:01', '02:01:01'),
    segment.replace('Absent', 'Late'),
    segment.replace('Absent', 'Skip').replace('NATURAL_END_OF_TRACK', 'TRACK_SKIPPED_FORWARDS'),
    segment.replace('Absent', 'Song'),
    segment.replace('Absent', 'Ambiguous'),
    segment.replace('Absent', 'Duplicate'),
    segment.replace('Absent', 'Duplicate').replace('555', '666'),
    segment.replace('Absent', 'Covered').replaceAll('2026-01-02', '2026-01-01'),
  ].join('\n');
  const file = await zipped(new JSZip().file(dailyName, daily).file(activityName, events)
    .file('Apple Music - Track Play History.csv', index));
  const { dataset, tierB } = await parsePlayHistoryImport(file);
  expect(tierB).toMatchObject({ recordKind: 'plays', activeDays: 2, longestStreakDays: 1, totalPlays: 3, totalMinutes: 8 });
  expect(await parseTierBFile(file)).toEqual(tierB);
  expect(dataset.songs).toHaveLength(3);
  expect(dataset.songs[2]).toMatchObject({
    name: 'Absent', artistName: 'D', albumName: 'Suite', albumId: '555', durationInMillis: 61123, estimatedDuration: false,
  });
  expect(dataset.songs[2].id).toMatch(/^local-song-/);
  expect(dataset.songs[2].history).toBeUndefined();
  expect(tierB.monthlyTop).toMatchObject([{ month: '2026-01', topTrack: 'Song' }]);
});

it('compares daily counts with positive playback segments without double counting either source', async () => {
  const folder = 'Apple_Media_Services/Apple Music Activity/';
  const inner = await zipped(new JSZip()
    .file('Stores Activity/Video Play Activity.csv', 'Date Played,Song Name\n2026-01-05,Video')
    .file(folder + activityName, activity)
    .file(folder + dailyName, daily), 'Apple_Media_Services.zip');
  const outer = await zipped(new JSZip()
    .file('Update and Redownload History/History.csv', 'Date,Title\n2026-01-07,Update')
    .file('Apple Media Services Information Part 1 of 2/' + inner.name, await inner.arrayBuffer())
    .file('StoreCreditRedemptionHistory.zip', 'unrelated'), 'Apple Media Services Information Part 1 of 2.zip');
  const result = await parsePlayHistoryImport(outer);
  const direct = await parsePlayHistoryImport(new File([daily], dailyName));
  expect(direct.dataset.insights).toEqual({
    totalMinutes: 8, monthlyMs: [480000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: null,
  });
  expect(result.dataset).toEqual({
    ...direct.dataset, insights: { ...direct.dataset.insights, hourlyMs: activityClock, clockSongs: activitySongs },
  });
  expect(result.tierB).toEqual({
    ...direct.tierB,
    sourceFileName: outer.name,
    activityCoverage: { firstPlayDate: '2026-01-01', lastPlayDate: '2026-01-03', activeDays: 3, longestStreakDays: 3 },
  });
  expect(result.tierB).toMatchObject({
    activeDays: 2, longestStreakDays: 1, rowCount: 2, totalMinutes: 8, totalPlays: 3, skipCount: 2, skipRate: null,
  });
  expect(await parseTierBFile(inner)).toEqual({ ...result.tierB, sourceFileName: inner.name });
  const report = buildReplayReport(result.dataset, result.tierB);
  for (const { value: locale } of LOCALE_LIST) {
    const summary = summarizeFacts(report, 'top-song', locale).history;
    expect(summary).toContain('2026-01-01');
    expect(summary).not.toMatch(/undefined|NaN|\{\w+\}/);
    const stats = historyStats(result.tierB, locale);
    const active = stats.find(row => row.label === t('facts.activeDays', undefined, locale));
    const streak = stats.find(row => row.label === t('facts.longestStreak', undefined, locale));
    expect(active?.value.replace(/\s/g, ' ')).toBe(t('facts.daysUnit', { value: 2 }, locale));
    const oneDay = { zh: '1 天', 'zh-TW': '1 天', en: '1 day', fr: '1 jour', es: '1 día', ja: '1 日', ko: '1일' }[locale];
    expect(streak?.value.replace(/\s/g, ' ')).toBe(oneDay);
    expect(stats).toContainEqual({ label: t('facts.skipCount', undefined, locale), value: '2' });
  }
  expect(summarizeFacts(report, 'top-song', 'zh').history).toContain('3 天');
});

it('keeps same-titled songs on different albums apart and counts only timed PLAY_END rows', async () => {
  const direct = parsePlayHistoryCsvText(activity, 'renamed.csv');
  expect(direct.tierB).toMatchObject({
    recordKind: 'activity', activeDays: 3, longestStreakDays: 3, totalPlays: 3, totalMinutes: 8, skipRate: 1 / 3,
    firstPlayDate: '2026-01-01', lastPlayDate: '2026-01-03',
  });
  expect(direct.dataset.songs.map(song => song.albumName)).toEqual(['First', 'Second']);
  expect(direct.dataset.insights).toEqual({
    totalMinutes: 8, monthlyMs: [480000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: activityClock, clockSongs: activitySongs,
  });
  const zip = await zipped(new JSZip().file('Video Play Activity.csv', daily).file(activityName, activity));
  expect(await parseTierBFile(zip)).toEqual({ ...direct.tierB, sourceFileName: zip.name });
});

it('reads milliseconds since epoch in UTC and collapses repeated flags for the same track at the same instant', () => {
  const { tierB, dataset } = parsePlayHistoryCsvText(tracks, 'Apple Music - Track Play History.csv');
  expect(tierB).toMatchObject({
    recordKind: 'tracks', activeDays: 2, firstPlayDate: '2026-01-01', lastPlayDate: '2026-01-02',
    totalPlays: 3, totalMinutes: null, skipRate: null,
  });
  expect(dataset.insights).toBeUndefined();
  expect(dataset.songs).toMatchObject([{ name: 'First', artistName: 'One' }, { name: 'Second', artistName: 'Two' }]);
  expect(parseTierBCsvText(tracks, 'track.csv', 2025).lastPlayDate).toBe('2025-12-31');
});

it('recognizes the recent tracks snapshot and keeps missing durations unknown', () => {
  const input = [
    'Track Description,First Event Timestamp,Last Event Start Timestamp,Total plays,Total skips,Total play duration in millis,Media duration in millis',
    'A - First,2026-02-07T12:00:00Z,2026-02-08T11:00:00Z,3,1,420000,210000',
    'B - Next,2026-02-09T11:00:00Z,2026-02-09T11:00:00Z,1,N/A,N/A,N/A',
  ].join('\n');
  const { tierB, dataset } = parsePlayHistoryCsvText(input, 'recent.csv');
  expect(tierB).toMatchObject({
    recordKind: 'recent', activeDays: 2, firstPlayDate: '2026-02-08', totalPlays: 4, timedPlays: 3, totalMinutes: null, skipRate: null,
  });
  expect(dataset.songs[0]).toMatchObject({ name: 'First', artistName: 'A', durationInMillis: 210000 });
});

it('tries alternative history sources for the requested year, while rejecting unrelated Apple exports', async () => {
  const inner = await zipped(new JSZip().file(dailyName, daily).file(activityName, activity));
  const outer = await zipped(new JSZip().file('Folder/Apple Media Services.ZIP', await inner.arrayBuffer()));
  expect(await parseTierBFile(outer, 2025)).toMatchObject({ recordKind: 'activity', totalPlays: 1 });
  await expect(parseTierBFile(outer, 2024)).rejects.toThrow('no-plays-in-year');
  const part2 = await zipped(new JSZip().file('Game Center/Game Center Data.json', '[]'));
  await expect(parseTierBFile(part2)).rejects.toThrow('missing-csv');
  const wrong = await zipped(new JSZip().file('Video Play Activity.csv', activity)
    .file('History.csv', 'Date,Price\n2026-02-07,1')
    .file('__MACOSX/._' + dailyName, daily));
  await expect(parseTierBFile(wrong)).rejects.toThrow('missing-csv');
  const renamed = await zipped(new JSZip().file('other.csv', 'Date,Price\n2026-02-07,1').file('renamed.CSV', daily));
  expect(await parseTierBFile(renamed)).toMatchObject({ activeDays: 2, totalPlays: 3 });
});

it.each([
  'Apple Media Services Information Part 1 of 2.zip',
  'Folder/Apple_Media_Services_information_Part_2_of_12.ZIP',
  'Apple Media Services information - Part 1 of 2 (1).zip',
  'Apple Media Services Part 1 of 2.zip',
  'Apple Media Services information (2).zip',
  'Apple_Media_Services.zip',
  'Apple 媒体服务信息（第 2 部分）.zip',
  'Apple 媒體服務資訊.zip',
  'Apple メディアサービス情報.zip',
  'Apple 미디어 서비스 정보.zip',
  'Informations sur les services multimédias Apple.zip',
  'Información de Apple Media Services.zip',
  'Music data.zip',
  'Apple Music Activity/2026.zip',
  'Apple Music — Play History Daily Tracks.csv.zip',
  'Apple Media Services – Part 1 of 2 (2).zip',
])('opens %s next to unrelated archives', async name => {
  const media = await zipped(new JSZip().file('Apple Music Activity/' + dailyName, daily));
  const outer = await zipped(new JSZip().file('Other.zip', 'not an archive').file(name, await media.arrayBuffer()));
  expect(await parseTierBFile(outer)).toEqual(parseTierBCsvText(daily, outer.name));
});

it('checks alternate music archives after an empty media part or a different year', async () => {
  const empty = await zipped(new JSZip().file('Game Center.json', '[]'));
  const plays = await zipped(new JSZip().file('renamed.csv', daily));
  const exportZip = new JSZip()
    .file('Apple Media Services.zip', await empty.arrayBuffer())
    .file('Music data.zip', await plays.arrayBuffer())
    .file(activityName, activity);
  expect((await parsePlayHistoryImport(await zipped(exportZip), 2025)).tierB.recordKind).toBe('activity');
  exportZip.file(activityName, activity.split('\r\n').slice(0, 2).join('\r\n'));
  expect((await parsePlayHistoryImport(await zipped(exportZip))).tierB).toMatchObject({ recordKind: 'plays', totalPlays: 3 });
});

it('prefers a direct history table over renamed music bundles and unrelated downloads', async () => {
  const other = await zipped(new JSZip().file(activityName, activity));
  const zip = new JSZip()
    .file('Music data.zip', await other.arrayBuffer())
    .file('Apple Music Library Tracks.json.zip', 'damaged')
    .file(dailyName, daily);
  expect((await parsePlayHistoryImport(await zipped(zip))).tierB.recordKind).toBe('plays');
});

it('finds one Apple history table in an unlabelled set without treating generic CSV files as history', async () => {
  const other = await zipped(new JSZip().file('transactions.csv', daily).file('Video Play Activity.csv', activity));
  const music = await zipped(new JSZip().file('Folder/' + dailyName, daily));
  const parts = new JSZip()
    .file('01.zip', await other.arrayBuffer())
    .file('02.zip', await music.arrayBuffer())
    .file('03.zip', 'not an archive');
  expect((await parsePlayHistoryImport(await zipped(parts))).tierB).toMatchObject({ recordKind: 'plays', totalPlays: 3 });
  parts.file('04.zip', await music.arrayBuffer());
  await expect(parsePlayHistoryImport(await zipped(parts))).rejects.toThrow('nested-zip');
});

it('skips a large set of unknown archives but still opens a named Apple media part', async () => {
  const empty = await zipped(new JSZip().file('unrelated.txt', ''));
  const music = await zipped(new JSZip().file(dailyName, daily));
  const parts = new JSZip().file('01.zip', await music.arrayBuffer());
  for (let n = 2; n <= 9; n++) parts.file(n + '.zip', await empty.arrayBuffer());
  await expect(parseTierBFile(await zipped(parts))).rejects.toThrow('nested-zip');
  parts.file('Apple Media Services.zip', await music.arrayBuffer());
  expect((await parseTierBFile(await zipped(parts))).totalPlays).toBe(3);
});

it('searches every media part and never picks one of several unlabelled histories', async () => {
  const media = await (await zipped(new JSZip().file(dailyName, daily))).arrayBuffer();
  const empty = await (await zipped(new JSZip().file('Game Center.json', '[]'))).arrayBuffer();
  const parts = await zipped(new JSZip()
    .file('Apple Media Services information Part 1 of 2.zip', empty)
    .file('Apple Media Services information Part 2 of 2.zip', media));
  expect(await parseTierBFile(parts)).toMatchObject({ activeDays: 2, totalPlays: 3 });
  const unrelated = await zipped(new JSZip()
    .file('Other.zip', media)
    .file('iCloud Drive Part 1 of 2.zip', media)
    .file('Not Apple Media Services information Part 1 of 2.zip', media)
    .file('Apple Media Services information Part 1 of 2.json.zip', media));
  await expect(parseTierBFile(unrelated)).rejects.toThrow('nested-zip');
});

it('reads a part at the nesting limit and stops below it', async () => {
  const part = 'Apple Media Services information Part 1 of 2.zip';
  const wrap = async (inner: File, name: string) =>
    zipped(new JSZip().file(name, await inner.arrayBuffer()).file('Other.zip', 'not an archive'));
  const limit = await wrap(await wrap(await zipped(new JSZip().file(dailyName, daily)), 'Apple_Media_Services.zip'), part);
  expect(await parseTierBFile(limit)).toMatchObject({ activeDays: 2, totalPlays: 3 });
  await expect(parseTierBFile(await wrap(limit, part))).rejects.toThrow('nested-zip');
});

it.each([
  ['an unsupported header', 'Private Column\nprivate'],
  ['a date without a track', 'Date,Price\n2026-02-07,1'],
  ['an unclosed quote', 'Date Played,Song Name\n20260101,"unterminated'],
  ['plays from another year', 'Date Played,Track Description\n2024-02-12,A - Song'],
])('gives a history CSV with %s the same failure inside a ZIP', async (_, text) => {
  const reason = (file: File) => parsePlayHistoryImport(file).then(() => 'success', importReason);
  const direct = await reason(new File([text], 'history.csv'));
  expect(direct).toBe(text.includes('2024') ? 'no-plays-in-year' : 'invalid-format');
  expect(await reason(await zipped(new JSZip().file('renamed.csv', text).file('__MACOSX/._renamed.csv', 'x')))).toBe(direct);
  for (const name of [dailyName, activityName, recentName, 'Apple Music - Track Play History.csv']) {
    const media = await zipped(new JSZip().file(name, text).file('Preferences.csv', 'Private Column\nprivate'));
    expect(await reason(media)).toBe(direct);
    const outer = new JSZip().file('Apple Media Services.zip', await media.arrayBuffer()).file('Other.zip', 'not an archive');
    expect(await reason(await zipped(outer))).toBe(direct);
  }
});

it('keeps unrelated CSV files and damaged archives apart from unreadable history', async () => {
  const unsupported = 'Private Column\nprivate';
  const devices = await zipped(new JSZip().file('Devices.csv', unsupported));
  const unrelated = [
    new JSZip().file('Devices.csv', unsupported).file('Preferences.csv', unsupported),
    new JSZip().file('Devices.csv', unsupported).file('Readme.txt', 'private'),
    new JSZip().file('Account.zip', await devices.arrayBuffer()),
  ];
  for (const zip of unrelated) await expect(parseTierBFile(await zipped(zip))).rejects.toThrow('missing-csv');
  const damaged = new JSZip().file('Apple Media Services information Part 1 of 2.zip', 'not an archive').file('Other.zip', 'x');
  await expect(parseTierBFile(await zipped(damaged))).rejects.toThrow('zip-extract');
  await expect(parseTierBFile(await zipped(damaged.file(dailyName, unsupported)))).rejects.toThrow('zip-extract');
  expect(await parseTierBFile(await zipped(damaged.file(activityName, activity)))).toMatchObject({ recordKind: 'activity' });
});

it('enriches by exact Apple Music track ID without using lifetime counts or guessing from titles', async () => {
  const recording = [
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,101,Artist - Work,3,300000',
    '20260202,202,Artist - Work,1,120000',
    '20260103,303,Artist - Other,2,360000',
  ].join('\n');
  const metadata = [
    {
      'Apple Music Track Identifier': 101, 'Track Year': 1997, 'Release Date': '1997-03-02T00:00:00Z',
      'Track Duration': 203456, 'Track Play Count': 1200, 'Skip Count': 300,
      Album: 'Live', Genre: 'Jazz', Composer: 'Writer', Artist: 'Different spelling',
      'Work Name': 'Sonata', 'Movement Name': 'Adagio', 'Movement Number': 2, 'Movement Count': 3,
    },
    { 'Apple Music Track Identifier': '303', 'Track Year': 2002, Album: 'Record', Artist: 'Artist' },
    { 'Track Identifier': 202, Album: 'Wrong', Artist: 'Artist', Title: 'Work' },
    null,
  ];
  const name = 'Apple Music Library Tracks.json';
  const library = await zipped(new JSZip().file(name, JSON.stringify(metadata)));
  const zip = await zipped(new JSZip().file('Music/' + dailyName, recording).file('Music/' + name + '.zip', await library.arrayBuffer()));
  const { dataset, tierB } = await parsePlayHistoryImport(zip);
  expect(tierB).toEqual(parseTierBCsvText(recording, zip.name));
  expect(tierB.totalPlays).toBe(6);
  expect(dataset.songs).toMatchObject([
    { artistName: 'Artist', name: 'Work', albumName: 'Live', durationInMillis: 203456, estimatedDuration: false,
      workName: 'Sonata', movementName: 'Adagio', movementNumber: 2, movementCount: 3,
      genreNames: ['Jazz'], composerName: 'Writer', releaseYear: 1997, releaseDate: '1997-03-02' },
    { name: 'Other', albumName: 'Record', releaseYear: 2002 },
    { name: 'Work', albumName: '', genreNames: [], releaseYear: 0, estimatedDuration: true },
  ]);
  expect(dataset.albums.map(album => album.name)).toEqual(['Live', 'Record']);
  expect(dataset.extended?.monthly?.map(month => month.topSong?.id)).toEqual([dataset.songs[0].id, dataset.songs[2].id]);
  expect(JSON.stringify(dataset)).not.toContain('Different spelling');
  const damaged = await zipped(new JSZip().file(dailyName, recording).file(name + '.zip', 'bad zip'));
  expect((await parsePlayHistoryImport(damaged)).dataset).toEqual(parsePlayHistoryCsvText(recording, damaged.name).dataset);
});

it('never links another folder’s activity and library to the selected daily history', async () => {
  const metadata = JSON.stringify([{ 'Apple Music Track Identifier': 101, Album: 'Unrelated' }]);
  const zip = await zipped(new JSZip()
    .file('other/' + activityName, activity)
    .file('other/Apple Music Library Tracks.json', metadata)
    .file('chosen/' + dailyName, daily));
  expect(await parsePlayHistoryImport(zip)).toEqual(parsePlayHistoryCsvText(daily, zip.name));
});

it('falls back to a valid CSV when a preferred one is malformed, including streamed quoted fields', async () => {
  const text = activity.replace('Song,First,,', '"Song ""one"",\nrepeat",First,,')
    .replaceAll('Song,First,', '"Song ""one"",\nrepeat",First,');
  const large = text + ('\r\n' + text.split('\r\n')[5]).repeat(800);
  const zip = await zipped(new JSZip()
    .file(dailyName, 'Date Played,Song Name\n20260101,"unterminated')
    .file(activityName, large));
  const direct = parsePlayHistoryCsvText(large, zip.name);
  expect(direct.tierB).toMatchObject({ totalPlays: 803, totalMinutes: 2408, activeDays: 3 });
  expect(direct.dataset.songs[0].name).toBe('Song "one",\nrepeat');
  expect(await parsePlayHistoryImport(zip)).toEqual(direct);
});

it('keeps UTC hour lists off the clock and avoids converting skip-only rows to plays', () => {
  const input = daily + '\n20260106,404,D - Song,2,0,120000,"8, "\n20260107,505,E - Song,0,3,0,15';
  const { tierB, dataset } = parsePlayHistoryCsvText(input, dailyName);
  expect(tierB).toMatchObject({ activeDays: 3, totalPlays: 5, skipCount: 5, skipRate: null, lastPlayDate: '2026-01-06' });
  expect(dataset.insights?.hourlyMs).toBeNull();
});

it('builds the clock from audio playback in local time, splitting plays across hours and years', async () => {
  const events = [
    'Event Type,Event Start Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Type,Event ID,UTC Offset In Seconds',
    'PLAY_END,2025-12-31T15:50:00Z,Old,Night,600000,AUDIO,b,28800',
    'PLAY_END,2027-01-01T04:50:00Z,Eve,Night,1200000,AUDIO,a,-18000',
    'PLAY_END,2025-12-31T15:55:00Z,Dawn,Night,600000,AUDIO,b,28800',
    'PLAY_END,2026-03-01T14:30:00Z,Late,Night,3600000,AUDIO,c,28800',
    'PLAY_END,2026-03-01T14:30:00Z,Late,Night,3600000,AUDIO,c,28800',
    'PLAY_END,2026-03-02T10:00:00Z,Clip,Night,240000,VIDEO,d,28800',
    'PLAY_END,2026-03-03T10:00:00Z,Blank,Night,240000,AUDIO,e,',
    'PLAY_END,2026-03-04T10:00:00Z,Silent,Night,0,AUDIO,f,28800',
    'PLAY_START,2026-03-05T10:00:00Z,Start,Night,240000,AUDIO,g,28800',
  ].join('\n');
  const clock = Array.from({ length: 24 }, (_, hour) => ({ 0: 300000, 22: 1800000, 23: 2400000 })[hour] ?? 0);
  const direct = parsePlayHistoryCsvText(events, activityName);
  expect(direct.tierB).toMatchObject({ recordKind: 'activity', firstPlayDate: '2026-03-01', lastPlayDate: '2026-03-03' });
  expect(direct.dataset.insights?.hourlyMs).toEqual(clock);
  const stats = 'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds\n20260301,101,A - Late,1,3600000';
  const { dataset } = await parsePlayHistoryImport(await zipped(new JSZip().file(dailyName, stats).file(activityName, events)));
  expect(dataset.insights).toEqual({
    totalMinutes: 60, monthlyMs: [0, 0, 3600000, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: clock,
    clockSongs: direct.dataset.insights?.clockSongs,
  });
  expect(clockSelection(dataset.insights!, clockRange(22, 2))).toMatchObject({
    ms: 4500000,
    songs: [
      { song: { name: 'Late' }, ms: 3600000 },
      { song: { name: 'Eve' }, ms: 600000 },
      { song: { name: 'Dawn' }, ms: 300000 },
    ],
  });
  const unknown = events.replace(/,-?\d+$/gm, ',');
  expect(parsePlayHistoryCsvText(unknown, activityName).dataset.insights?.hourlyMs).toBeNull();
});

it('keeps unidentified time out of song rankings and separates same titles across local midnight', () => {
  const events = [
    'Event Type,Event Start Timestamp,Song Name,Artist Name,Play Duration Milliseconds,UTC Offset In Seconds',
    'PLAY_END,2026-05-01T16:00:00Z,Unknown,N/A,120000,28800',
    'PLAY_END,2026-05-02T16:00:00Z,Alone,,60000,28800',
    'PLAY_END,2026-05-02T15:59:00Z,Light,A,180000,28800',
    'PLAY_END,2026-05-02T23:59:00Z,Light,B,90000,0',
    'PLAY_END,2026-05-03T00:00:00Z,Light,B,90000,0',
    'PLAY_END,2026-05-03T01:00:00Z,N/A,B,60000,0',
    'PLAY_END,2026-05-03T02:00:00Z,Noise,B,60000,99999',
  ].join('\n');
  const { insights } = parsePlayHistoryCsvText(events, activityName).dataset;
  expect(clockSelection(insights!, [0])).toMatchObject({
    ms: 420000,
    songs: [{ song: { artistName: 'A' }, ms: 120000 }, { song: { artistName: 'B' }, ms: 120000 }],
  });
  expect(clockSelection(insights!, [1])).toEqual({ ms: 60000, songs: [] });
  expect(clockSelection(insights!, [2])).toEqual({ ms: 0, songs: [] });
});

it('joins split activity events by day, title and exact playback time without counting them twice', async () => {
  const stats = [
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,101,One - Pieces,1,245678',
    '20260101,102,Two - Seconds,2,90000',
  ].join('\n');
  const events = [
    'Event Type,Event Start Timestamp,Song Name,Album Name,Play Duration Milliseconds,Media Duration In Milliseconds',
    'PLAY_START,2026-01-01T08:00:00Z,Pieces,Unrelated,64500,340000',
    'PLAY_END,2026-01-01T08:00:00Z,Pieces,Original,64500,245000',
    'PLAY_END,2026-01-01T08:01:04Z,Pieces,,181178,245000',
    'PLAY_END,2026-01-01T09:00:00Z,Seconds,Remix,90001,224000',
    'PLAY_END,2026-01-02T10:00:00Z,Seconds,Remix,90000,224000',
  ].join('\n');
  const zip = await zipped(new JSZip().file(dailyName, stats).file(activityName, events));
  const { tierB, dataset } = await parsePlayHistoryImport(zip);
  expect(tierB).toMatchObject({ totalPlays: 3, rowCount: 2, activeDays: 1, activityCoverage: { activeDays: 2 } });
  const pieces = dataset.songs.find(song => song.id === '101');
  expect(pieces).toMatchObject({
    albumName: 'Original', durationInMillis: 245000, estimatedDuration: false, history: { plays: 1, ms: 245678 },
  });
  expect(dataset.albums.map(album => album.name)).toEqual(['Original']);
  expect(dataset.songs.find(song => song.id === '102')).toMatchObject({ albumName: '', estimatedDuration: true });
  expect((await parseTierBFile(zip)).totalPlays).toBe(3);
});

it('leaves ambiguous album and duration matches out of the daily report', async () => {
  const stats = [
    'Date Played,Track Identifier,Track Description,Play Count,Play Duration Milliseconds',
    '20260101,101,A - Repeated,1,50000',
    '20260101,102,B - Repeated,1,30000',
    '20260101,103,C - Alternate,1,60000',
    '20260102,103,C - Alternate,1,60000',
    '20260101,104,D - Mismatch,1,90000',
    '20260101,105,E - Conflict,1,120000',
  ].join('\n');
  const events = [
    'Event Type,Event Start Timestamp,Song Name,Album Name,Artist Name,Play Duration Milliseconds,Media Duration In Milliseconds',
    'PLAY_END,2026-01-01T08:00:00Z,Repeated,Live,,50000,120000',
    'PLAY_END,2026-01-01T08:00:00Z,Alternate,Studio,C,60000,240000',
    'PLAY_END,2026-01-02T08:00:00Z,Alternate,Live,C,60000,240000',
    'PLAY_END,2026-01-01T09:00:00Z,Mismatch,Studio,Wrong,90000,92000',
    'PLAY_END,2026-01-01T09:00:00Z,Conflict,Studio,E,60000,120000',
    'PLAY_END,2026-01-01T09:01:00Z,Conflict,Studio,E,60000,220000',
  ].join('\n');
  const zip = await zipped(new JSZip().file(dailyName, stats).file(activityName, events));
  const { dataset } = await parsePlayHistoryImport(zip);
  expect(dataset.songs).toHaveLength(5);
  expect(dataset.songs.every(song => song.albumName === '' && song.estimatedDuration)).toBe(true);
});

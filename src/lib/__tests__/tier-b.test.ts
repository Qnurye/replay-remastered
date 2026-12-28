import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';
import { parsePlayHistoryCsvText, parsePlayHistoryImport, parseTierBCsvText, parseTierBFile } from '../tier-b';
import { createCsvReader } from '../tier-b-csv';
import { busiestDayFact, historyHint, historySpan, historyStats } from '../history-summary';
import { LOCALE_LIST } from '../i18n';
import { buildReportState } from '../analytics';

const csv = [
  '\uFEFF"Date Played","Play Duration Milliseconds","Track Description","End Reason Type"',
  '2026-02-01T14:10:00Z,120000,"Liu - Song ""B""",NATURAL_END',
  '2026-01-31 23:00:00,60000,"Lee - Song, A",SKIP',
  '2026-01-30 14:20:00,90000,"Lee - Song, A",NATURAL_END',
  '2026-02-01T15:00:00Z,30000,"Liu - Song ""B""",NEXT_BUTTON',
  '2026-02-10 00:00:00,60000,"Lee - Song, A",NATURAL_END',
  'not-a-date,100000,"Unknown",SKIP',
].join('\r\n');

it('groups plays by calendar day and month regardless of file order', () => {
  const result = parseTierBCsvText(csv, 'export.csv');
  expect(result).toMatchObject({
    sourceFileName: 'export.csv', rowCount: 5, totalPlays: 5, totalMinutes: 6, skipRate: 0.4,
    longestStreakDays: 3,
    busiestDay: { date: '2026-02-01', minutes: 3, plays: 2, topTrack: 'Song "B"' },
    monthlyTop: [
      { month: '2026-01', minutes: 3, topTrack: 'Song, A', topArtist: 'Lee' },
      { month: '2026-02', minutes: 4, topTrack: 'Song "B"', topArtist: 'Liu' },
    ],
  });
  expect(parsePlayHistoryCsvText(csv, 'export.csv').dataset.insights).toEqual({
    totalMinutes: 6, monthlyMs: [150000, 210000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: null,
  });
});

it('opens a regional catalog search with the local song and artist in one parameter', () => {
  const input = 'Date Played,Play Duration Milliseconds,Track Description\n2026-01-01,60000,林 & 李 - A+B #1?';
  const { dataset } = parsePlayHistoryCsvText(input, 'sample.csv');
  const url = new URL(dataset.songs[0].appleMusicUrl);
  expect(url.origin).toBe('https://music.apple.com');
  expect(url.pathname).toMatch(/^\/[a-z]{2}\/search$/);
  expect([...url.searchParams]).toEqual([['term', 'A+B #1? 林 & 李']]);
  expect(url.hash).toBe('');
});

it('carries the selected script into local covers without a document in the CSV worker', () => {
  const reader = createCsvReader('daily.csv', { includeDataset: true, language: 'zh-TW' });
  reader.write('Date Played,Play Duration Milliseconds,Track Description\n20260101,180000,林 - 月光');
  const { dataset } = reader.finishFull();
  const [song] = dataset.songs;
  expect(song.name).toBe('月光');
  expect(song.artistName).toBe('林');
  const svg = decodeURIComponent(song.artwork.url);
  expect(svg).toContain('xml:lang="zh-Hant"');
  expect(svg).toContain('PingFang TC');
  expect(svg).not.toContain('PingFang SC');
});

it('supports aggregate play counts, skipped plays and separate hours', () => {
  const text = [
    'Play Date UTC;Play Duration (ms);Song Name;Artist Name;Hours;Play Count;Skip Count',
    '2024-02-28;120000;晨;甲;08;2;0',
    '2024-02-29;180000;雨;乙;09;3;1',
    '2024-03-01;60000;夜;丙;23;1;0',
  ].join('\n');
  const result = parseTierBCsvText(text, 'daily.csv', 2024);
  expect(result).toMatchObject({ totalMinutes: 6, totalPlays: 6, rowCount: 3, longestStreakDays: 3 });
  expect(result.skipRate).toBeCloseTo(1 / 6);
  expect(result.monthlyTop[0]).toMatchObject({ topTrack: '雨', topArtist: '乙' });
});

const multiYear = [
  'Date Played,Play Duration Milliseconds,Track Description,Play Count,Skip Count,Hour,Release Year',
  '20251231,180000,Past - Other,120,45,10,2011',
  '2026-12-31T23:59:59Z,60000,Present - Last,1,1,23,2026',
  '20260101,120000,Present - First,2,0,1,1998',
  '1/1/2027,660000,Future - Other,90,22,0,1990',
].join('\r\n');

it('filters before ranking, counting, choosing a favorite, or computing a streak', async () => {
  const result = parsePlayHistoryCsvText(multiYear, 'daily.csv');
  expect(result.tierB).toMatchObject({
    firstPlayDate: '2026-01-01', lastPlayDate: '2026-12-31',
    totalMinutes: 3, totalPlays: 3, skipRate: 1 / 3, rowCount: 2, longestStreakDays: 1,
    busiestDay: { date: '2026-01-01', topTrack: 'First' },
    monthlyTop: [{ month: '2026-01' }, { month: '2026-12' }],
  });
  expect(result.dataset.insights).toEqual({
    totalMinutes: 3, monthlyMs: [120000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60000], hourlyMs: null,
  });
  expect(result.dataset.songs.map(song => song.history?.months)).toEqual([
    [120000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60000],
  ]);
  expect(result.dataset).toMatchObject({
    year: 2026, expectedYear: 2026,
    songs: [{ name: 'First', releaseYear: 1998 }, { name: 'Last' }],
    artists: [{ name: 'Present' }],
    extended: { monthly: [{ month: 1 }, { month: 12 }] },
  });
  const reader = createCsvReader('daily.csv', { includeDataset: true });
  for (let i = 0; i < multiYear.length; i += 11) reader.write(multiYear.slice(i, i + 11));
  expect(reader.finishFull()).toEqual(result);
  expect(parseTierBCsvText(multiYear, 'daily.csv')).toEqual(result.tierB);
  const zip = new JSZip().file('nested/Play Activity.csv', multiYear);
  const archive = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'history.zip');
  expect((await parsePlayHistoryImport(archive)).dataset).toEqual(result.dataset);
  expect(await parseTierBFile(archive, 2025)).toMatchObject({
    firstPlayDate: '2025-12-31', lastPlayDate: '2025-12-31', totalPlays: 120, totalMinutes: 3,
  });
  await expect(parsePlayHistoryImport(archive, 2024)).rejects.toThrow('no-plays-in-year');
  expect(() => parseTierBCsvText('Date Played\n2026-01-99', 'invalid.csv')).toThrow('没有可识别');
});

it('uses fractional hours if there is no duration column', () => {
  const result = parseTierBCsvText('Date Played,Hours,Song Name,Artist Name\n12/1/2026,0.5,秋,乙', 'log.csv');
  expect(result.totalMinutes).toBe(30);
  expect(result.busiestDay.date).toBe('2026-12-01');
  expect(result.skipRate).toBeNull();
});

it('keeps playback estimates separate from known track lengths, even for a single play', () => {
  const { dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Description,Play Count,Play Duration Milliseconds,Track Duration Milliseconds',
    '2026-01-01,A - Short,1,20000,',
    '2026-01-02,B - Long,1,1200000,',
    '2026-01-03,C - Known,1,30000,169000',
    '2026-01-04,A - Short,1,,',
  ].join('\n'), 'durations.csv');
  expect(dataset.songs).toMatchObject([
    { name: 'Short', durationInMillis: 45000, estimatedDuration: true },
    { name: 'Long', durationInMillis: 900000, estimatedDuration: true },
    { name: 'Known', durationInMillis: 169000, estimatedDuration: false },
  ]);
});

it('does not invent plays, time or skip rates for missing, malformed or partial columns', () => {
  const { tierB, dataset } = parsePlayHistoryCsvText([
    'Date Played,Track Description,Play Count,Hours,Play Duration Milliseconds,Skip Count',
    '2026-01-01,A - Past,0,11,900000,0',
    '2026-02-07,A - Known,2,14,800000,0',
    '2026-02-08,B - Untimed,5,"23, 0, 1",,',
    '2026-02-09,A - Known,1,10,error,unknown',
    '2026-12-31,A - Uncountable,invalid,1,1000,0',
  ].join('\n'), 'partial.csv');
  expect(tierB).toMatchObject({
    firstPlayDate: '2026-02-07', lastPlayDate: '2026-02-09', totalPlays: 8,
    timedPlays: 2, playsWithSkipData: 2, totalMinutes: null, skipRate: null,
    busiestDay: { date: '2026-02-08', plays: 5, minutes: null },
    monthlyTop: [{ month: '2026-02', minutes: null, topTrack: 'Untimed' }],
  });
  expect(dataset.songs).toMatchObject([
    { name: 'Untimed', durationInMillis: 0 }, { name: 'Known', durationInMillis: 400000 },
  ]);
  expect(dataset.insights).toBeUndefined();
  expect(busiestDayFact(tierB, 'zh')).toMatchObject({ label: '播放次数最多的一天', detail: '5 次，Untimed' });
  for (const { value: locale } of LOCALE_LIST) {
    const stats = historyStats(tierB, locale);
    expect(stats[0].value).toBe('-');
    expect(stats[2].value).toBe('-');
    expect(stats[2].detail).toContain('6');
    expect(historyHint(tierB, locale)).toContain('8');
    expect(historySpan(tierB, locale)).toMatch(/7.*9/);
    expect(historyHint(tierB, locale, true)).toContain('partial.csv');
    expect(JSON.stringify([stats, busiestDayFact(tierB, locale)])).not.toMatch(/null|NaN|\{\w+\}/);
  }
});

it('reports total time from timed plays only when they cover nearly every play', () => {
  const rows = (untimed: number) => [
    'Date Played,Track Description,Play Count,Play Duration Milliseconds',
    '2026-01-05,A - Timed,19,1140000',
    '2026-03-05,A - Timed,1,60000',
    `2026-02-05,B - Untimed,${untimed},`,
  ].join('\n');
  const nearly = parsePlayHistoryCsvText(rows(1), 'nearly.csv');
  expect(nearly.tierB).toMatchObject({ totalPlays: 21, timedPlays: 20, totalMinutes: 20 });
  expect(nearly.dataset.insights).toEqual({
    totalMinutes: 20, monthlyMs: [1140000, 0, 60000, 0, 0, 0, 0, 0, 0, 0, 0, 0], hourlyMs: null,
  });
  expect(nearly.dataset.songs[0].history).toEqual({ plays: 20, ms: 1200000, months: nearly.dataset.insights?.monthlyMs });
  expect(nearly.dataset.songs[1].history?.monthWeights).toEqual([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const partial = parsePlayHistoryCsvText(rows(2), 'partial.csv');
  expect(partial.tierB).toMatchObject({ totalPlays: 22, timedPlays: 20, totalMinutes: null });
  expect(partial.dataset.insights).toBeUndefined();
  const silent = parsePlayHistoryCsvText('Date Played,Track Description,Play Duration Milliseconds\n2026-04-01,A - Blip,20000', 'blip.csv');
  expect(silent.tierB.totalMinutes).toBe(0);
  expect(silent.dataset.insights).toBeUndefined();
});

it('keeps real zeroes and treats clock hour lists separately from playback durations', () => {
  const known = parseTierBCsvText('Date Played,Minutes Played,Skipped\n2026-12-21,0,false', 'zero.csv');
  expect(known).toMatchObject({ totalPlays: 1, totalMinutes: 0, skipRate: 0 });
  expect(historyStats(known, 'zh')[2].value).toBe('0%');
  const time = parseTierBCsvText('Date Played,Hours Played,Skip Count\n2026-06-01,2,0', 'hours.csv');
  expect(time.totalMinutes).toBe(120);
  const missing = parseTierBCsvText('Date Played,Hours\n2026-02-05,"23, 0, 1"\n2026-08-06,13', 'clock.csv');
  expect(missing.totalMinutes).toBeNull();
  expect(missing.skipRate).toBeNull();
});

it('identifies a blocked worker as a load failure before reading the file', async () => {
  const cause = new DOMException('Blocked', 'SecurityError');
  vi.stubGlobal('Worker', class {
    constructor() {
      throw cause;
    }
  });
  try {
    await expect(parsePlayHistoryImport(new File([csv], 'plays.csv'))).rejects.toMatchObject({
      message: 'history-load-failed', cause,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});

it('separates a missing history worker after deployment from unreadable files', async () => {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class {
    onerror?: () => void;
    terminate = terminate;
    postMessage() {
      this.onerror?.();
    }
  });
  try {
    await expect(parsePlayHistoryImport(new File([csv], 'plays.csv'))).rejects.toThrow('history-load-failed');
    expect(terminate).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('stops a stalled worker download without timing out local file parsing', async () => {
  const terminate = vi.fn();
  let reply: (data: unknown) => void;
  vi.useFakeTimers();
  vi.stubGlobal('Worker', class {
    onmessage?: (message: { data: unknown }) => void;
    terminate = terminate;
    postMessage() {
      reply = data => this.onmessage?.({ data });
    }
  });
  try {
    const file = new File([csv], 'plays.csv');
    const stalled = expect(parseTierBFile(file)).rejects.toMatchObject({
      message: 'history-load-failed', cause: { name: 'TimeoutError' },
    });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(terminate).toHaveBeenCalledOnce();
    await stalled;

    const reading = parseTierBFile(file);
    reply!('reading');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(terminate).toHaveBeenCalledOnce();
    const report = parseTierBCsvText(csv, file.name);
    reply!(report);
    await expect(reading).resolves.toEqual(report);
    expect(terminate).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

it('parses a local CSV and a ZIP with a preferred nested history file', async () => {
  const direct = await parseTierBFile(new File([csv], 'plays.csv'));
  const zip = new JSZip();
  zip.file('other.csv', 'unrelated');
  zip.file('history/Apple Music - Play History Daily Tracks.csv', csv);
  const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'export.zip');
  expect(await parseTierBFile(file)).toEqual({ ...direct, sourceFileName: 'export.zip' });
  expect(direct).toEqual(parseTierBCsvText(csv, 'plays.csv'));
});

it('accepts a renamed CSV inside a ZIP and rejects invalid history', async () => {
  const zip = new JSZip().file('log.CSV', csv);
  const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'export.zip');
  expect((await parseTierBFile(file)).totalPlays).toBe(5);
  expect(() => parseTierBCsvText('Song Name\nsong', 'bad.csv')).toThrow();
  expect(() => parseTierBCsvText('Date Played\n2026-02-30', 'bad.csv')).toThrow();
});

it('builds a standalone ReplayDataset from an imported play history ZIP', async () => {
  const zip = new JSZip().file('Apple Music - Play History Daily Tracks.csv', csv);
  const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'Apple_Media_Services.zip');
  const imported = await parsePlayHistoryImport(file);
  expect(imported.tierB.totalPlays).toBe(5);
  expect(imported.dataset.source).toBe('local');
  expect(imported.dataset.songs.length).toBe(2);
  expect(imported.dataset.songs[0].name).toBe('Song, A');
  expect(imported.dataset.songs[0].artwork.url).toMatch(/^data:image\/svg\+xml/);
  const reportState = buildReportState(imported.dataset, imported.tierB);
  expect(reportState.kind).toBe('sparse');
});

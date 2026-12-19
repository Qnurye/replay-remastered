import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';
import { parsePlayHistoryCsvText, parsePlayHistoryImport, parseTierBCsvText, parseTierBFile } from '../tier-b';
import { createCsvReader } from '../tier-b-csv';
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

it('groups plays by calendar day, month and hour regardless of file order', () => {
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
  expect(result.hourlyDistribution).toHaveLength(24);
  expect(result.hourlyDistribution[14]).toBe(2);
  expect(result.hourlyDistribution[0]).toBe(1);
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
  expect(result.hourlyDistribution[9]).toBe(3);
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
  expect(result.tierB.hourlyDistribution.reduce((sum, plays) => sum + plays)).toBe(3);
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
  expect(result.skipRate).toBe(0);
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

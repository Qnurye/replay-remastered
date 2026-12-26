import { expect, it } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { mockPage } from '../../poster/__tests__/mock-page';
import { topSongPoster } from '../../poster/pages/library';
import { parsePlayHistoryCsvText } from '../../tier-b';
import { LOCALE_LIST } from '../index';
import { topSongNote } from '../song-note';

function fixture() {
  const demo = loadDemoScenario('curator-2026');
  if (demo.kind !== 'dataset') throw new Error(demo.kind);
  return buildReplayReport(structuredClone(demo.dataset), undefined, 'zh');
}

it('only treats an actual previous-year appearance as a return', () => {
  const report = fixture();
  const [first, second] = report.portrait.tracks;
  expect(topSongNote(report, first, 'zh')).toBe('去年也上了榜，今年排第一。');
  expect(topSongNote(report, second, 'zh')).toBeNull();
  report.portrait.pulse.previousYear!.year -= 1;
  expect(topSongNote(report, first, 'zh')).not.toContain('去年');
  report.portrait.pulse.previousYear!.year = report.year - 1;
  report.portrait.pulse.previousYear!.returningSongRanks = [2];
  expect(topSongNote(report, first, 'zh')).not.toContain('去年');
});

it('finds album mates by release and keeps namesakes and collaborators out of the artist comparison', () => {
  const report = fixture();
  report.portrait.pulse.previousYear = null;
  const [first, second, third] = report.portrait.tracks;
  first.albumId = 'a';
  second.albumId = 'a';
  third.albumId = 'b';
  third.albumName = first.albumName;
  const artist = report.artistsAndAlbums.artists[0];
  artist.name = 'Miles Davis';
  first.artistName = 'Miles Davis & Friends';
  expect(topSongNote(report, first, 'zh')).toBeNull();
  first.artistName = 'Another Band';
  expect(topSongNote(report, first, 'zh')).toBe('艺人榜第一倒是 Miles Davis。');
  third.albumId = 'a';
  expect(topSongNote(report, first, 'zh')).toBe('算上这首，这张专辑有 3 首歌上榜。');
  expect(topSongNote(report, first, 'zh-TW')).toBe('這張專輯就有 3 首上榜。');
});

it.each(LOCALE_LIST)('prints the same live take in the story and PNG for $value', ({ value }) => {
  const report = fixture();
  const first = report.portrait.tracks[0];
  const plain = topSongNote(report, first, value);
  first.name = 'Live and Let Live';
  expect(topSongNote(report, first, value)).toBe(plain);
  first.name = 'Encore (Live at the Club)';
  const note = topSongNote(report, first, value);
  expect(note).toBeTruthy();
  expect(note).not.toBe(plain);
  if (value === 'zh') expect(note).toBe('想听安可，按重播就行。');
  const page = mockPage(report, value);
  topSongPoster(page, first, '1', true, note);
  expect(page.text.mock.calls.at(-1)?.[0]).toBe(note);
});

it('uses counts from a play-history file and never turns activity rows into plays', () => {
  const csv = 'Date Played,Play Duration Milliseconds,Track Description,Play Count\n20260101,120000,Test Artist - Test Track,612';
  const { dataset, tierB } = parsePlayHistoryCsvText(csv, 'plays.csv');
  const report = buildReplayReport(dataset, tierB, 'zh');
  const first = report.portrait.tracks[0];
  expect(topSongNote(report, first, 'zh')).toBe('光这一首我就听了 612 次。');
  expect(topSongNote(report, first, 'zh-TW')).toBe('光這首歌我就聽了 612 次。');
  for (const { value } of LOCALE_LIST) expect(topSongNote(report, first, value)).toContain('612');
  report.tierB!.recordKind = 'activity';
  expect(topSongNote(report, first, 'zh')).toBeNull();
});

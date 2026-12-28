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
  expect(topSongNote(report, first, 'zh')).toBe('这首歌去年就在榜上，明年不会还是你吧。');
  expect(topSongNote(report, second, 'zh')).toBeNull();
  report.portrait.pulse.previousYear!.year -= 1;
  expect(topSongNote(report, first, 'zh')).not.toContain('去年就在榜上');
  report.portrait.pulse.previousYear!.year = report.year - 1;
  report.portrait.pulse.previousYear!.returningSongRanks = [2];
  expect(topSongNote(report, first, 'zh')).not.toContain('去年就在榜上');
});

it('finds album mates by release and keeps namesakes and collaborators out of the joke', () => {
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
  expect(topSongNote(report, first, 'zh')).toBe('最常听的艺人是 Miles Davis，单曲第一另有其人，先别说出去。');
  artist.name = 'R.E.M.';
  expect(topSongNote(report, first, 'en')).toBe('My top artist is R.E.M., but my top song is someone else’s. Let’s keep this page between us.');
  third.albumId = 'a';
  expect(topSongNote(report, first, 'zh')).toBe('《Modal Soul》一张专辑就有 3 首歌上榜，干脆单开一张榜算了。');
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
  if (value === 'zh') expect(note).toBe('最常听的居然是现场版，好想把我的掌声也录进去。');
  const page = mockPage(report, value);
  topSongPoster(page, first, '1', true, note);
  expect(page.text.mock.calls.at(-1)?.[0]).toBe(note);
});

it('uses counts from a play-history file and never turns activity rows into plays', () => {
  const csv = 'Date Played,Play Duration Milliseconds,Track Description,Play Count\n20260101,120000,Test Artist - Test Track,612';
  const { dataset, tierB } = parsePlayHistoryCsvText(csv, 'plays.csv');
  const report = buildReplayReport(dataset, tierB, 'zh');
  const first = report.portrait.tracks[0];
  expect(topSongNote(report, first, 'zh')).toBe('光这首歌就放了 612 遍，反正没听腻。');
  for (const { value } of LOCALE_LIST) expect(topSongNote(report, first, value)).toContain('612');
  report.tierB!.recordKind = 'activity';
  expect(topSongNote(report, first, 'zh')).toBeNull();
});

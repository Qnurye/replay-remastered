import { expect, it, vi } from 'vitest';
import { buildReportState } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { mockPage } from '../__tests__/mock-page';
import { artistsAlbumsPoster, colorRibbonPoster, topSongPoster, topSongsPoster } from './library';

const demo = loadDemoScenario('curator-2026');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const state = buildReportState(demo.dataset);
if (!('report' in state)) throw new Error(state.kind);
const { report } = state;
const songs = report.topSongs;

function canvas() {
  return mockPage(report, 'zh');
}

it('centers the selected sleeve and freezes the original ribbon weights with or without minutes', () => {
  const bands = structuredClone(report.colorRibbon);
  const story = { tracks: songs, center: 7, bands, minuteUnit: '分钟', words: ['冷暖', '交错'] };
  const page = canvas();
  colorRibbonPoster(page, { ...story, minutes: '32,100' });
  expect(page.cover.mock.calls.at(-1)?.[0]).toBe(songs[7].artwork);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([
    '全年听歌总时长', '32,100', '分钟', '年度单曲榜第 8 名', songs[7].name, songs[7].artistName,
  ]);
  const fallback = canvas();
  colorRibbonPoster(fallback, story);
  expect(fallback.text.mock.calls.slice(0, 2).map(([text]) => text)).toEqual(story.words);
  bands.length = 0;
  const fillRect = vi.fn<CanvasRenderingContext2D['fillRect']>();
  page.draw.mock.calls[0][0]({ fillRect } as unknown as CanvasRenderingContext2D);
  expect(fillRect).toHaveBeenCalledTimes(report.colorRibbon.length);
  expect(fillRect.mock.calls.reduce((width, rect) => width + rect[2], 0)).toBe(936);
});

it('features the artist for a triple first and otherwise prints the actual song rank', () => {
  const page = canvas();
  topSongPoster(page, songs[0], 'rank', true);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([
    songs[0].artistName, '最常听的单曲\u2003最常听的专辑\u2003最常听的艺人', `《${songs[0].name}》`,
  ]);
  const single = canvas();
  topSongPoster(single, songs[2], '第三常听的单曲', false);
  expect(single.text.mock.calls.map(([text]) => text)).toEqual(['第三常听的单曲', songs[2].name, songs[2].artistName]);
});

it('shows both song lengths and whole repeats above the selected row without a total', () => {
  const page = canvas();
  const extremes = {
    longest: { ...songs[4], durationInMillis: 517000 },
    shortest: { ...songs[0], durationInMillis: 142000 },
  };
  topSongsPoster(page, { songs, active: songs[8], extremes, seconds: () => '≈4:12' });
  const rows = page.row.mock.calls.map(([row]) => row);
  expect(rows).toHaveLength(10);
  expect(rows.map(row => row.title)).toEqual(songs.map(song => song.name));
  expect(rows.map(row => row.detail)).toEqual(songs.map(song => song.artistName || song.albumName));
  expect(rows.filter(row => row.highlight)).toMatchObject([{ leading: '09', trailing: '≈4:12', artwork: songs[8].artwork }]);
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([
    '最长的一首', '8 分 37 秒', '最短的一首 2 分 22 秒，可以循环 3 次',
  ]);
});

it('shows only the title for a track without artist or duration', () => {
  const active = { ...songs[1], artistName: '', albumName: '', durationInMillis: 0 };
  const single = canvas();
  topSongPoster(single, active, 'rank', false);
  expect(single.text.mock.calls.map(([text]) => text)).toEqual(['rank', active.name]);
  const page = canvas();
  topSongsPoster(page, {
    songs: [songs[0], active], active, extremes: null, seconds: () => '3:00',
  });
  expect(page.headline).not.toHaveBeenCalled();
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([active.name]);
  expect(page.row.mock.calls.map(([row]) => row.trailing)).toEqual(['3:00', undefined]);
  expect(page.cover.mock.calls[0][0]).toBe(active.artwork);
});

it('shows the selected track and original ranks without a partial duration comparison', () => {
  const state = buildReportState({
    ...demo.dataset, source: 'apple-music',
    songs: demo.dataset.songs.filter(song => [4, 6, 10, 11, 17].includes(song.rank)),
  });
  if (!('report' in state)) throw new Error(state.kind);
  const page = mockPage(state.report, 'zh');
  const songs = state.report.topSongs;
  const extra = state.report.portrait.tracks.at(-1)!;
  topSongsPoster(page, {
    songs, active: songs[1], extremes: { longest: extra, shortest: songs[1] }, seconds: () => '3:00',
  });
  expect(page.headline).not.toHaveBeenCalled();
  expect(page.text.mock.calls.map(([text]) => text)).toEqual([songs[1].name, songs[1].artistName]);
  expect(page.row.mock.calls.map(([row]) => row.leading)).toEqual(['04', '06', '10']);
});

it('keeps a late track in the artist selection and supports an album with no matching tracks', () => {
  const page = canvas();
  const story = { kicker: '来自这位艺人的有', countUnit: '首', title: '艺人名', artist: '', outlier: null };
  artistsAlbumsPoster(page, { ...story, tracks: songs, focus: 9, artwork: songs[9].artwork });
  expect(page.cover.mock.calls.at(-1)?.[0]).toBe(songs[9].artwork);
  const rows = page.row.mock.calls.map(([row]) => row);
  expect(rows.filter(row => row.highlight)).toMatchObject([{ title: songs[9].name }]);
  const album = canvas();
  const selected = report.artistsAndAlbums.albums[2];
  artistsAlbumsPoster(album, {
    ...story, tracks: [], title: selected.name, artist: selected.artistName, artwork: selected.artwork,
  });
  expect(album.row).not.toHaveBeenCalled();
  expect(album.cover.mock.calls[0][0]).toBe(selected.artwork);
  expect(album.text.mock.calls.map(([text]) => text)).toContain(selected.name);
});

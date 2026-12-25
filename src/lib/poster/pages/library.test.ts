import { expect, it } from 'vitest';
import { buildReportState, ribbonSongStops } from '../../analytics';
import { coverSwatch } from '../../color';
import { loadDemoScenario } from '../../demo/datasets';
import { LOCALE_LIST, t } from '../../i18n';
import { mockPage } from '../__tests__/mock-page';
import { capturePage } from '../compose-page';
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

const story = { tracks: songs, center: 7, bands: report.colorRibbon, minuteUnit: '分钟' };

function paintRail(page: ReturnType<typeof canvas>) {
  const shapes: { x: number; width: number; color: string }[] = [];
  const bands: number[] = [];
  let shape = { x: 0, width: 0 };
  const ctx = {
    fillStyle: '', save() {}, restore() {}, beginPath() {}, clip() {}, stroke() {},
    roundRect(x: number, _y: number, width: number) { shape = { x, width }; },
    fill() { shapes.push({ ...shape, color: this.fillStyle }); },
    fillRect(_x: number, _y: number, width: number) { bands.push(width); },
  };
  page.draw.mock.calls.at(-1)![0](ctx as unknown as CanvasRenderingContext2D);
  return { shapes, bands };
}

it.each(LOCALE_LIST)('prints the total or the player title above the same selected song in $value', ({ value: locale }) => {
  const label = (key: Parameters<typeof t>[0], params?: Parameters<typeof t>[1]) => t(key, params, locale);
  const selected = [label('poster.songRank', { rank: 8 }), songs[7].name, songs[7].artistName];
  const headings = [
    [{ minutes: '32,100' }, [label('poster.totalTime'), '32,100', '分钟']],
    [{}, [label('slide01.heroPlayer')]],
  ] as const;
  for (const [total, heading] of headings) {
    const page = mockPage(report, locale);
    colorRibbonPoster(page, { ...story, ...total });
    expect(page.text.mock.calls.map(([text]) => text)).toEqual([...heading, ...selected]);
    expect(page.cover.mock.calls.at(-1)?.[0]).toBe(songs[7].artwork);
  }
});

it('identifies an older chart when the poster wordmark names a different year', () => {
  const page = mockPage({ ...report, year: 2025 }, 'zh');
  colorRibbonPoster(page, story);
  expect(page.text.mock.calls.slice(0, 2).map(([line]) => line)).toEqual(['我的 2025', '年度随身听']);
});

it.each([undefined, '32,100'])('stacks the heading, sleeve, player and rail without collisions, minutes=%s', minutes => {
  const { blocks } = capturePage(
    { report, locale: 'zh', palette: report.masterPalette, heavy: false },
    page => colorRibbonPoster(page, { ...story, minutes }),
  );
  const copy = blocks.filter(block => block.kind === 'text');
  const sleeve = blocks.filter(block => block.kind === 'art').at(-1)!;
  const column = [...copy.slice(0, -3), sleeve, ...copy.slice(-3)];
  for (const [index, block] of column.entries()) {
    expect(block.x).toBeGreaterThanOrEqual(72);
    expect(block.x + block.width).toBeLessThanOrEqual(1008);
    if (index) expect(block.y).toBeGreaterThanOrEqual(column[index - 1].y + column[index - 1].height);
  }
});

it('keeps the ribbon weights and rests the thumb on the selected song', () => {
  const bands = structuredClone(report.colorRibbon);
  const stops = ribbonSongStops(bands);
  const pages = songs.map((_, center) => {
    const page = canvas();
    colorRibbonPoster(page, { ...story, bands, center });
    return page;
  });
  bands.length = 0;
  const thumbs = pages.map((page, center) => {
    const rail = paintRail(page);
    expect(rail.bands).toHaveLength(report.colorRibbon.length);
    expect(rail.bands.reduce((sum, width) => sum + width, 0)).toBe(936);
    const { x, width, color } = rail.shapes.at(-1)!;
    const stop = stops.find(({ rank }) => rank === songs[center].rank)!;
    expect(x + width / 2).toBeCloseTo(72 + 936 * (stop.start + stop.end) / 2);
    expect(color).toBe(coverSwatch(songs[center].artwork));
    return x;
  });
  expect(new Set(thumbs).size).toBe(songs.length);
});

it('leaves the thumb off when the ribbon has no place for the song', () => {
  const page = canvas();
  const bands = report.colorRibbon.filter(band => !band.ranks.includes(songs[7].rank));
  colorRibbonPoster(page, { ...story, bands });
  expect(paintRail(page).shapes).toEqual([]);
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

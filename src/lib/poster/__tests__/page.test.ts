import { expect, it, vi } from 'vitest';
import { buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import { APP_TITLE, POSTER_ADDRESS } from '../../season';
import { fontFamilies } from '../../styles/font-stacks';
import { capturePage } from '../compose-page';
import { type TextBlock } from '../layout';
import { composerPoster } from '../pages/composers';
import { genrePoster } from '../pages/genres';
import { topSongPoster } from '../pages/library';
import { setText } from '../print';
import { pageLayout } from '../render-page';

const demo = loadDemoScenario('classical-archivist');
if (demo.kind !== 'dataset') throw new Error(demo.kind);
const report = buildReplayReport(demo.dataset);
const context = { report, locale: 'zh', palette: report.masterPalette, heavy: false } as const;

function measure(glyphWidthEm = 1) {
  const ctx = {
    font: '',
    measureText(value: string) {
      const size = Number(/(\d+)px/.exec(this.font)?.[1]);
      return { width: size * glyphWidthEm * Array.from(value).length };
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

it('captures the selection once before fonts load and adds the same imprint to every print', () => {
  let selection = report.topSongs[0];
  const snapshot = capturePage(context, page => {
    page.headline(selection.name);
    page.cover(selection.artwork, 72, 490, 936);
  });
  selection = report.topSongs[1];
  const [draft, final] = [pageLayout(snapshot, null), pageLayout(snapshot, measure())];
  for (const layout of [draft, final]) {
    expect([layout.width, layout.height]).toEqual([1080, 1920]);
    const copy = layout.blocks.filter(block => block.kind === 'text');
    expect(copy.filter(block => block.brand).map(block => block.text)).toEqual([APP_TITLE, 'https://', POSTER_ADDRESS]);
    expect(copy.filter(block => !block.brand).map(block => block.text)).toEqual(['示例', report.topSongs[0].name]);
    expect(layout.blocks.find(block => block.kind === 'art')).toMatchObject({ url: report.topSongs[0].artwork.url });
    expect(copy.at(-1)!.y).toBeGreaterThan(1750);
  }
  expect(snapshot.blocks).toHaveLength(2);
});

it('keeps deliberate line breaks and closing punctuation with its phrase', () => {
  const page = capturePage(context, writer => {
    writer.headline('7 月起，氛围音乐\n取代了摇滚');
    writer.text('和朋友聊到巴赫，你可能会问：「你听的是哪个版本？」', 72, 520, 936, 38, { lines: 4 });
  });
  const [headline, caption] = page.blocks as TextBlock[];
  expect(setText(measure(), headline).lines).toEqual(['7 月起，氛围音乐', '取代了摇滚']);
  expect(setText(measure(), caption).lines).toEqual(['和朋友聊到巴赫，你可能会问：「你听的是哪个版本？」']);
});

it.each([false, true])('matches chapter headings and numbers to the report typeface, heavy=%s', heavy => {
  const { blocks } = capturePage({ ...context, heavy }, page => {
    page.headline('今年你听了');
    page.text('26,689', 72, 500, 936, 182, { family: 'display' });
    page.text('分钟', 72, 760, 936, 54);
  });
  const fonts = fontFamilies(context.locale);
  const [headline, total, unit] = blocks as TextBlock[];
  const style = { family: heavy ? fonts.heavy : fonts.display, weight: heavy ? '900' : '' };
  expect(headline.style).toMatchObject(style);
  expect(total.style).toMatchObject(style);
  expect(unit.style.family).toBe(fonts.body);
});

it.each([false, true])('uses the same Traditional face for a song and its artist, heavy=%s', heavy => {
  const song = { ...report.topSongs[0], name: '月亮代表我的心', artistName: '鄧麗君' };
  const { blocks } = capturePage({ ...context, heavy }, page => topSongPoster(page, song, '年度单曲', false));
  const faces = fontFamilies('zh-TW', 'catalog');
  const [rank, title, artist] = blocks.filter(block => block.kind === 'text');
  expect(rank.style.family).toBe(fontFamilies('zh').body);
  expect(title.text).toBe(song.name);
  expect(title.style.family).toBe(heavy ? faces.heavy : faces.display);
  expect(artist.style.family).toBe(faces.body);
});

it('preserves the interface heading weight when Traditional titles prefer a native face', () => {
  const { blocks } = capturePage({ ...context, locale: 'zh-TW', heavy: true }, page => {
    page.headline('今年你聽了');
    page.text('愛的代價', 72, 550, 936, 60, { family: 'display', catalogContext: '李宗盛' });
  });
  const [heading, track] = blocks as TextBlock[];
  expect(heading.style.family).toBe(fontFamilies('zh-TW').heavy);
  expect(track.style.family).toBe(fontFamilies('zh-TW', 'catalog').heavy);
});

it('shares script hints within a chart row without changing neighbouring songs', () => {
  const { blocks } = capturePage(context, page => {
    page.row({ title: '愛的代價', detail: '李宗盛' }, 200, 112);
    page.row({ title: '月光', detail: '胡彦斌' }, 312, 112);
    page.row({ title: '月光', detail: '月光集', catalogContext: '鄧麗君' }, 424, 112);
  });
  const tc = fontFamilies('zh-TW').body;
  const sc = fontFamilies('zh').body;
  expect(blocks.flatMap(block => block.kind === 'text' ? [block.style.family] : [])).toEqual([tc, tc, sc, sc, tc, tc]);
});

it('keeps both covers square and preserves the selected composer and their performer rows', () => {
  const [first, second] = report.topSongs;
  const page = capturePage(context, writer => composerPoster(writer, {
    name: 'Jean-Philippe Rameau', stats: '9 首', label: '演绎艺人', columns: 12, bands: 6,
    mosaic: [
      { url: first.artwork.url, tone: first.artwork.bgColor, cell: [1, 1, 8, 6] },
      { url: second.artwork.url, tone: second.artwork.bgColor, cell: [9, 1, 4, 6] },
    ],
    rows: [{ title: '演奏者', detail: '曲目', trailing: '9 首' }],
  }));
  const covers = page.blocks.filter(block => block.kind === 'art');
  expect(covers).toHaveLength(2);
  expect(covers.every(c => c.width === c.height && c.x >= 72 && c.x + c.width <= 1008)).toBe(true);
  expect(page.blocks.flatMap(b => b.kind === 'text' ? [b.text] : [])).toEqual([
    '最爱作曲人', 'Jean-Philippe Rameau', '9 首', '演绎艺人', '9 首', '演奏者', '曲目',
  ]);
});

it.each([null, 'solo'])('centers all four corners of a single genre cover inside its frame, selected=%s', selectedKey => {
  const genres = [{ key: 'solo', name: '古典', count: 1, songs: [report.topSongs[0]], color: '#234567' }];
  const { blocks } = capturePage(context, writer => genrePoster(writer, { genres, selectedKey, total: 1 }));
  const art = blocks.find(block => block.kind === 'art')!;
  const ctx = { roundRect: vi.fn(), fill: vi.fn() };
  blocks.find(block => block.kind === 'drawing')!.paint(ctx as unknown as CanvasRenderingContext2D);
  const [x, y, width, height, radius] = ctx.roundRect.mock.calls[0];
  const inset = art.x - x;
  expect(inset).toBeGreaterThan(0);
  expect(art.y - y).toBeCloseTo(inset);
  expect(width - art.width).toBeCloseTo(2 * inset);
  expect(height - art.height).toBeCloseTo(2 * inset);
  expect(art.options?.radius).toBeCloseTo(radius - inset);
});

it('prints only the selected genre’s titles with its real share and the full album map', () => {
  const songs = report.topSongs;
  const groups = [
    { key: 'first', name: '古典', count: 8, songs: songs.slice(0, 8), color: '#234567' },
    { key: 'last', name: '原声', count: 2, songs: songs.slice(8), color: '#b5c6e7' },
  ];
  const overview = capturePage(context, writer => genrePoster(writer, { genres: groups, selectedKey: null, total: 10 }));
  const [kicker, value] = overview.blocks.filter(block => block.kind === 'text');
  expect(kicker.text).toBe('最爱流派');
  expect(value.text).toBe('古典');
  expect(kicker.y + kicker.height).toBeLessThan(value.y);
  expect(kicker.style.size).toBeLessThan(value.style.size);
  expect(overview.blocks.filter(block => block.kind === 'text' && block.text.includes('80%'))).toHaveLength(1);
  const page = capturePage(context, writer => genrePoster(writer, { genres: groups, selectedKey: 'last', total: 10 }));
  const labels = page.blocks.flatMap(b => b.kind === 'text' ? [b.text] : []);
  expect(labels).toEqual(expect.arrayContaining(['原声', '音乐流派 20%', songs[8].name, songs[9].name]));
  expect(labels).not.toContain(songs[0].name);
  expect(labels.filter(label => /^#?\d+$/.test(label))).toEqual([]);
  const colors = new Set<string>();
  const ctx = { fillStyle: '', roundRect: vi.fn(), fill() { colors.add(this.fillStyle); } };
  for (const layer of page.blocks) {
    if (layer.kind === 'drawing') layer.paint(ctx as unknown as CanvasRenderingContext2D);
  }
  expect(colors.has(groups[0].color) && colors.has(groups[1].color)).toBe(true);
});

it('ranks named genres before grouping the long tail and shows ties without picking a winner', () => {
  const allGenres = ['古典', '原声', '爵士', '摇滚', '金属'].map((name, index) => ({
    key: name, name, count: 2, songs: report.topSongs.slice(index * 2, index * 2 + 2), color: '#123456',
  }));
  const other = { key: '__other__', name: '其他', count: 6, songs: report.topSongs.slice(4), color: '#456789' };
  const genres = [...allGenres.slice(0, 2), other];
  function headings(groups: typeof genres) {
    const page = capturePage(context, writer => genrePoster(writer, { genres, allGenres: groups, selectedKey: null, total: 10 }));
    return page.blocks.flatMap(block => block.kind === 'text' ? [block.text] : []).slice(0, 2);
  }
  expect(headings(allGenres)).toEqual(['最爱流派', '5 种流派并列第一']);
  expect(headings(genres)).toEqual(['最爱流派', '古典和原声']);
  expect(headings([genres[0], other])).toEqual(['最爱流派', '古典']);
  expect(headings([other])[0]).toBe('音乐流派');
});

it('keeps the extra song’s rank in the left column and its duration on the right', () => {
  const { blocks } = capturePage(context, page => {
    const row = { artwork: report.topSong.artwork, title: 'Feather', detail: 'Nujabes', trailing: '2:22' };
    page.row({ ...row, leading: '10' }, 1470, 107);
    page.row({ ...row, leading: '37', trailing: '8:37' }, 1609, 107);
  });
  const covers = blocks.filter(block => block.kind === 'art');
  expect(covers[1]).toMatchObject({ x: covers[0].x, width: covers[0].width, height: covers[0].height });
  const texts = blocks.filter(block => block.kind === 'text');
  const titles = texts.filter(block => block.text === 'Feather');
  expect(titles[1].x).toBe(titles[0].x);
  const rank = texts.find(block => block.text === '37')!;
  const duration = texts.find(block => block.text === '8:37')!;
  expect(rank.x).toBe(texts.find(block => block.text === '10')!.x);
  expect(rank.x + rank.width).toBeLessThan(covers[1].x);
  expect(rank.y).toBe(duration.y);
  expect(duration.align).toBe('right');
});

it('keeps catalog words readable without separator marks in headings, details or multiline text', () => {
  const page = capturePage(context, p => {
    p.headline('音乐\u00b7流派');
    p.row({ title: 'Debussy \u00b7 Rameau', detail: 'A\u00b7\u00b7B' }, 702, 134);
    p.text('C \u00b7 D\nE\u00b7F', 72, 1100, 936, 48, { lines: 2 });
  });
  const lines = page.blocks.flatMap(b => b.kind === 'text' ? [b.text] : []);
  expect(lines).toEqual(['音乐 流派', 'Debussy Rameau', 'A B', 'C D\nE F']);
});

it('keeps the movement number beside a duration with wider fallback fonts', () => {
  const title = 'Goldberg Variations, BWV 988: Variation 5';
  const { blocks } = capturePage(context, page => {
    page.row({ leading: '05', artwork: report.topSong.artwork, title, detail: 'Glenn Gould', trailing: '5:03' }, 524, 121);
  });
  const row = blocks.filter(block => block.kind === 'text');
  const song = row.find(block => block.text === title)!;
  const time = row.find(block => block.text === '5:03')!;
  expect(setText(measure(0.56), song).lines).toEqual([title]);
  expect(setText(measure(0.56), time).lines).toEqual(['5:03']);
  expect(song.x + song.width).toBeLessThan(time.x);
});

it('fits long artist credits and album titles on two lines without moving adjoining rows', () => {
  const credits = '久石譲とロンドン交響楽団と東京フィルハーモニー交響楽団による映画音楽コンサート';
  const album = 'ゴルトベルク変奏曲バッハ作品集ピアノとオーケストラのための古典音楽コレクション';
  const page = capturePage(context, p => {
    p.row({ leading: '04', title: '第四楽章', artwork: report.topSong.artwork, detail: credits, trailing: '8:36' }, 524, 121);
    p.row({ leading: '05', title: album }, 645, 112);
  });
  for (const [value, top, bottom] of [[credits, 524, 645], [album, 645, 757]] as const) {
    const block = page.blocks.find(b => b.kind === 'text' && b.text === value) as TextBlock;
    const { lines, centers, leading, clipped } = setText(measure(), block);
    expect(lines.join('')).toBe(value);
    expect(lines).toHaveLength(2);
    expect(clipped).toBe(false);
    expect(centers[0] - leading / 2).toBeGreaterThanOrEqual(top);
    expect(centers[1] + leading / 2).toBeLessThanOrEqual(bottom);
  }
});

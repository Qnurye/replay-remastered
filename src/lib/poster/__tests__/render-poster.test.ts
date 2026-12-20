import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../../analytics';
import { buildSlidePalette } from '../../color';
import { loadDemoScenario } from '../../demo/datasets';
import { LOCALE_LIST, t, type Locale } from '../../i18n';
import type { ReplayReport } from '../../types';
import { computePosterLayout, posterSides, posterSilhouette, renderSharePoster } from '../render-poster';
import { canvasToPngBlob, sharePosterBlob } from '../share';

function fixture(scenario: 'curator-2026' | 'edge-sparse' = 'curator-2026') {
  const demo = loadDemoScenario(scenario);
  if (demo.kind !== 'dataset') throw new Error(scenario);
  const state = buildReportState(structuredClone(demo.dataset));
  if (!('report' in state)) throw new Error(scenario);
  const { report } = state;
  const sparse = scenario === 'edge-sparse';
  report.portrait.sides = { a: 1, b: sparse ? 3 : 91, match: 'same', sideYearGap: sparse ? 0 : 9 };
  report.portrait.age.listeningAge = sparse ? 24 : 30;
  report.portrait.verdict.title = '唱片架的两面';
  return report;
}

function labels(report: ReplayReport, locale?: Locale) {
  return computePosterLayout(report, 'a-front', locale).blocks.filter(block => block.kind === 'text').map(block => block.text);
}

function mockCanvas(withPathApi = false) {
  const ctx: Record<string, unknown> = {
    font: '40px sans-serif',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: vi.fn((_x: number, _y: number, _width: number, _height: number) => ctx.fillStyle),
    drawImage: vi.fn(),
    strokeRect: vi.fn(),
    getImageData: vi.fn(),
    measureText: (value: string) => ({ width: Array.from(value).length * Number(/(\d+)px/.exec(String(ctx.font))![1]) / 2 }),
    fillText: vi.fn(),
  };
  if (withPathApi) {
    Object.assign(ctx, {
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      arc: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      moveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
    });
  }
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  return {
    canvas,
    ctx: ctx as unknown as CanvasRenderingContext2D & {
      font: string;
      fillStyle: string;
      fillRect: ReturnType<typeof vi.fn>;
      drawImage: ReturnType<typeof vi.fn>;
      strokeRect: ReturnType<typeof vi.fn>;
      getImageData: ReturnType<typeof vi.fn>;
      measureText: (value: string) => { width: number };
      fillText: ReturnType<typeof vi.fn>;
      roundRect?: ReturnType<typeof vi.fn>;
      clip?: ReturnType<typeof vi.fn>;
    },
  };
}

function mockImages(failedUrl?: string) {
  const requests: string[] = [];
  vi.stubGlobal('Image', class {
    crossOrigin = '';
    onload!: () => void;
    onerror!: () => void;
    set src(url: string) {
      expect(this.crossOrigin).toBe('anonymous');
      requests.push(url);
      if (url === failedUrl) this.onerror();
      else this.onload();
    }
  });
  return requests;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(['a-front', 'b-front'] as const)('%s poster', variant => {
  it('switches covers and ink while keeping original track rows, years, stat strip, and full ribbon', async () => {
    const report = fixture();
    const { width, height, palette, blocks } = computePosterLayout(report, variant);
    expect([width, height]).toEqual([1080, 1920]);
    const [front, back] = variant === 'a-front' ? [1, 91] : [91, 1];
    const covers = blocks.filter(block => block.kind === 'cover');
    expect(covers).toMatchObject([
      { rank: front, x: 72, y: 340, width: 740, height: 740 },
      { rank: back, x: 604, y: 824, width: 324, height: 324 },
    ]);
    expect(palette).toEqual(buildSlidePalette(report.portrait.tracks[front - 1].artwork));
    expect(palette.contrastPrimary).toBeGreaterThanOrEqual(4.5);
    expect(palette.contrastSecondary).toBeGreaterThanOrEqual(4.5);
    const colors = report.colorRibbon.map(stop => stop.hex);
    expect(blocks.find(block => block.kind === 'spectrum')).toMatchObject({ x: 960, y: 72, width: 48, height: 1776, colors });
    const text = blocks.filter(block => block.kind === 'text').map(block => block.text);
    expect(text.filter(label => label.startsWith('#'))).toEqual([]);
    expect(text).not.toEqual(expect.arrayContaining(['A']));
    expect(text).not.toEqual(expect.arrayContaining(['B']));
    expect(text).toEqual(expect.arrayContaining([
      '2026', '唱片架的两面', '示例', '你今年听得最多', 'Feather', '代表你的音乐年龄', 'Blurred', '2005', '2014',
      '音乐年龄', '30 岁', '作品跨度',
      'replay.qnury.es/26', '与 Apple 无关',
    ]));
    expect(text.indexOf('你今年听得最多')).toBeLessThan(text.indexOf('Feather'));
    expect(text.indexOf('代表你的音乐年龄')).toBeLessThan(text.indexOf('Blurred'));
    expect(text.join(' ')).not.toContain('×');
    for (const block of blocks) {
      const { x, y, width: w, height: h } = block;
      expect([x, y, w, h].every(Number.isFinite)).toBe(true);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(72);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(x + w).toBeLessThanOrEqual(block.kind === 'text' ? 928 : width - 72);
      expect(y + h).toBeLessThanOrEqual(height);
    }

    const { canvas, ctx } = mockCanvas();
    const requests = mockImages();
    await renderSharePoster(canvas, report, variant);
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(requests).toEqual(covers.map(cover => cover.artwork.url));
    expect(ctx.drawImage.mock.calls.map(args => args.slice(1))).toEqual([[72, 340, 740, 740], [604, 824, 324, 324]]);
    const fills = ctx.fillRect.mock.results.map(result => result.value);
    expect(fills[0]).toBe(palette.bg);
    expect(fills.slice(1, colors.length + 1)).toEqual(colors);
    expect(ctx.fillText.mock.calls.map(([value]) => value).filter(value => value.startsWith('#'))).toEqual([]);
    const coordinates = [
      ...ctx.fillRect.mock.calls, ...ctx.strokeRect.mock.calls,
      ...ctx.drawImage.mock.calls.map(args => args.slice(1)),
      ...ctx.fillText.mock.calls.map(args => args.slice(1)),
    ];
    expect(coordinates.flat().every(Number.isFinite)).toBe(true);
  });

  it.each(['local', 'apple-music'] as const)('uses only original rank sleeves for %s in every language', async source => {
    const report = fixture();
    report.source = source;
    const requests = mockImages();
    const { a, b } = posterSides(report);
    for (const song of [a, b!]) {
      song.name = 'Private Track';
      song.artistName = 'Private Artist';
      song.artwork.url = 'https://example.org/secret-artwork.jpg';
    }
    expect(posterSides(report).canFlip).toBe(true);
    for (const { value: locale } of LOCALE_LIST) {
      const { canvas, ctx } = mockCanvas(true);
      const { blocks } = computePosterLayout(report, variant, locale, ctx);
      const fronts = blocks.filter(block => block.kind === 'sleeve');
      expect(fronts.map(item => item.sleeve.rank)).toEqual(variant === 'a-front' ? [1, 91] : [91, 1]);
      expect(blocks.some(block => block.kind === 'cover')).toBe(false);
      expect(JSON.stringify(blocks)).not.toMatch(/Private|secret-artwork/);
      expect(posterSilhouette(report, variant, locale, ctx).description).not.toContain('Private');
      await renderSharePoster(canvas, report, variant, locale);
      const printed = ctx.fillText.mock.calls.map(([value]) => value);
      expect(printed).toContain('#91');
      expect(printed.slice(-2)).toEqual(['replay.qnury.es/26', t('poster.independent', undefined, locale)]);
      expect(printed.join('')).not.toMatch(/Private|secret-artwork/);
      expect(ctx.drawImage).not.toHaveBeenCalled();
    }
    expect(requests).toEqual([]);
  });

  it.each(['solo', 'same artwork'])('prints one cover for %s', async mode => {
    const report = fixture('edge-sparse');
    if (mode === 'solo') {
      report.portrait.tracks = report.portrait.tracks.slice(0, 1);
      report.portrait.sides = { a: 1, b: null, match: 'solo', sideYearGap: null };
      report.portrait.age.listeningAge = null;
    }
    expect(posterSides(report).canFlip).toBe(false);
    const { blocks } = computePosterLayout(report, variant);
    expect(blocks.filter(block => block.kind === 'cover')).toMatchObject([{ rank: 1, x: 72, y: 340, width: 740, height: 740 }]);
    const { canvas, ctx } = mockCanvas();
    mockImages();
    await renderSharePoster(canvas, report, variant);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    const printed = ctx.fillText.mock.calls.map(([value]) => value);
    expect(printed.includes('代表你的音乐年龄')).toBe(mode !== 'solo');
    expect(printed.includes('作品跨度')).toBe(mode !== 'solo');
    expect(printed.includes('2016–2023（7 年）')).toBe(mode !== 'solo');
    expect(printed.join('')).not.toMatch(/null|NaN|×/);
  });
});

it('keeps private data out, prints masthead wordmark for non-demo, and omits missing metrics', () => {
  const report = fixture();
  report.source = 'apple-music';
  report.portrait.verdict.title = '';
  report.tierB = { totalMinutes: 12345, sourceFileName: 'private.csv' } as ReplayReport['tierB'];
  report.portrait.age.listeningAge = null;
  report.portrait.age.effectiveYears = {};
  report.portrait.tracks.forEach(track => track.releaseYear = 0);
  const printed = labels(report);
  expect(printed).toContain(report.identity.label);
  expect(printed).toContain('REPLAY, REWRITTEN');
  expect(printed.join('')).not.toMatch(/示例|12345|分钟|private|音乐年龄|作品跨度|×|同年/);
  expect(printed).toContain('你今年也常听');
});

it('names each record by what it is to the listener in every locale', () => {
  const report = fixture();
  expect(labels(report, 'en')).toEqual(expect.arrayContaining(['Your most played this year', 'Sums up your listening age']));
  expect(labels(report, 'ja')).toEqual(expect.arrayContaining(['今年いちばん聴いた曲', '音楽年齢を象徴する一曲']));
  report.portrait.sides.match = 'rank';
  expect(posterSides(report).bByAge).toBe(false);
  expect(labels(report, 'zh')).toEqual(expect.arrayContaining(['你今年听得最多', '你今年也常听']));
  expect(labels(report, 'en')).toEqual(expect.arrayContaining(['Your most played this year', 'Also on repeat this year']));
});

it.each([
  ['en', 'My B-side ranked #91.', 'Can you guess the song?'],
  ['fr', 'Ma face B est nº 91.', 'Devinez le titre !'],
] as const)('keeps the %s poster question and its punctuation on one line', async (locale, rank, question) => {
  const report = fixture();
  report.source = 'apple-music';
  const { canvas, ctx } = mockCanvas(true);
  await renderSharePoster(canvas, report, 'b-front', locale);
  const printed = ctx.fillText.mock.calls.map(([value]) => value);
  expect(printed).toEqual(expect.arrayContaining([rank, question]));
});

it('prints composition years on track rows and clear labeled age and era span stats', () => {
  const report = fixture();
  report.portrait.isClassical = true;
  report.portrait.age.basis = 'composition';
  report.portrait.age.listeningAge = 208;
  report.portrait.age.birthYear = 1818;
  report.portrait.tracks.forEach(track => track.releaseYear = 2026);
  report.portrait.age.effectiveYears = {
    1: { year: 1741, source: 'composition', workLabel: 'BWV 988' },
    91: { year: 1824, source: 'composition' },
  };
  const printed = labels(report);
  expect(printed).toEqual(expect.arrayContaining([
    '1741', '1824', '音乐年龄', '208 岁', '作品跨度', '1741–2026（285 年）',
  ]));
  expect(printed.join('')).not.toMatch(/×|发行年/);

  const englishPrinted = labels(report, 'en');
  expect(englishPrinted).toEqual(expect.arrayContaining([
    '1741', '1824', 'Listening Age', '208 yrs', 'Era Span', '1741–2026, 285 yrs',
  ]));

  report.portrait.tracks.forEach(track => track.releaseYear = 0);
  report.portrait.age.effectiveYears = {
    1: { year: 1741, source: 'composition' },
    91: { year: 1741, source: 'composition' },
  };
  expect(labels(report)).toEqual(expect.arrayContaining(['作品跨度', '同年 1741']));
});

it('renders rounded corners and capsule clipping when Canvas 2D path API is available', async () => {
  const report = fixture();
  const { canvas, ctx } = mockCanvas(true);
  mockImages();
  await renderSharePoster(canvas, report, 'a-front');
  expect(ctx.roundRect).toHaveBeenCalled();
  expect(ctx.clip).toHaveBeenCalled();
  expect(ctx.drawImage).toHaveBeenCalledTimes(2);
});

it('wraps long CJK titles in full and clips only titles too long for three lines without splitting graphemes', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const symbols = '\u{1F469}\u200D\u{1F3A4}\u{1F3FD}\uFE0F\u{1F1EF}\u{1F1F5}1\uFE0F\u20E3';
  report.portrait.verdict.title = symbols + '唱片架的两面';
  a.artistName = '乐队42' + symbols;
  a.name = symbols + '夜曲'.repeat(50);
  b!.name = 'e\u0301'.repeat(400) + symbols;
  const { canvas, ctx } = mockCanvas();
  const fonts: string[] = [];
  const fillText = ctx.fillText.getMockImplementation();
  ctx.fillText.mockImplementation((...args: Parameters<CanvasRenderingContext2D['fillText']>) => {
    fonts.push(ctx.font);
    return fillText?.(...args);
  });
  const clipped = await renderSharePoster(canvas, report);
  expect(clipped).toEqual(['e\u0301'.repeat(400)]);
  const printed = ctx.fillText.mock.calls.map(([value]) => value);
  expect(printed).toContain('乐队42');
  expect(printed).toContain('唱片架的两面');
  expect(printed.join('')).not.toMatch(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0F\u20E3]/u);
  const titles = ctx.fillText.mock.calls.flatMap(([value, x, y, width], index) =>
    /^[夜曲e]/u.test(value) ? [{ value, x, y, width: width!, font: fonts[index] }] : []);
  const cjk = titles.filter(title => title.value.startsWith('夜'));
  const latin = titles.filter(title => title.value.startsWith('e'));
  expect(cjk.map(title => title.value).join('')).toBe('夜曲'.repeat(50));
  expect(cjk).toHaveLength(2);
  expect(cjk.every(title => title.font.startsWith('34px'))).toBe(true);
  expect(latin).toHaveLength(3);
  expect(latin.every(title => title.font.startsWith('28px'))).toBe(true);
  expect(latin.slice(0, 2).every(title => /^(e\u0301)+$/u.test(title.value))).toBe(true);
  expect(latin[2].value).toMatch(/^(e\u0301)+…$/u);
  for (const { value, x, width, font } of titles) {
    ctx.font = font;
    expect(ctx.measureText(value).width).toBeLessThanOrEqual(width);
    expect(x + width).toBeLessThanOrEqual(928);
  }
  const artist = ctx.fillText.mock.calls.find(([value]) => value === '乐队42')!;
  expect(artist[2]).toBeGreaterThan(cjk[1].y + 34 / 2);
  const ageRule = ctx.fillRect.mock.calls.find(([x, y, width]) => x === 72 && y === 1604 && width === 856);
  expect(ageRule).toBeDefined();
  expect(latin[2].y + 28).toBeLessThan(1604);
});

it('wraps long artist credits before shrinking them and never offers private text as overflow', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const artist = '交响乐团'.repeat(18);
  a.artistName = artist;
  b!.artistName = 'another'.repeat(100);
  const { canvas, ctx } = mockCanvas(true);
  expect(await renderSharePoster(canvas, report)).toEqual([b!.artistName]);
  const credits = ctx.fillText.mock.calls.map(([value]) => value).filter(value => artist.includes(value));
  expect(credits).toHaveLength(2);
  expect(credits.join('')).toBe(artist);
  report.source = 'apple-music';
  ctx.fillText.mockClear();
  expect(await renderSharePoster(canvas, report)).toEqual([]);
  expect(ctx.fillText.mock.calls.flat().join('')).not.toMatch(/交响乐团|another/);
});

it('traces a skeleton silhouette from the same layout as the drawn poster', () => {
  const report = fixture();
  const { ctx } = mockCanvas();
  const { palette, shapes } = posterSilhouette(report, 'b-front', 'zh', ctx);
  expect(palette).toEqual(computePosterLayout(report, 'b-front', 'zh').palette);
  expect(shapes).toEqual(expect.arrayContaining([
    { x: 960, y: 72, width: 48, height: 1776, radius: 24 },
    { x: 72, y: 340, width: 740, height: 740, radius: 16 },
    { x: 596, y: 816, width: 340, height: 340, radius: 22, cutout: true },
    { x: 604, y: 824, width: 324, height: 324, radius: 16 },
  ]));
  const cutout = shapes.findIndex(shape => shape.cutout);
  expect(shapes[cutout + 1]).toMatchObject({ x: 604, y: 824 });
  for (const shape of shapes) {
    expect([shape.x, shape.y, shape.width, shape.height, shape.radius].every(Number.isFinite)).toBe(true);
    expect(shape.x).toBeGreaterThanOrEqual(shape.cutout ? 596 : 72);
    expect(shape.x + shape.width).toBeLessThanOrEqual(shape.cutout ? 936 : 1008);
    expect(shape.y + shape.height).toBeLessThanOrEqual(1920 - 72);
  }
  const caption = shapes.find(shape => shape.y > 1180 && shape.y < 1180 + 56 && shape.x === 72)!;
  ctx.font = '500 26px sans-serif';
  expect(caption.width).toBe(ctx.measureText('你今年听得最多').width);
  expect(posterSilhouette(report, 'a-front', 'zh', null).shapes.length).toBeGreaterThan(10);
});

it('waits for fonts and replaces a failed image with its rank', async () => {
  const report = fixture();
  const { canvas, ctx } = mockCanvas();
  mockImages(posterSides(report).b!.artwork.url);
  let resolveFonts!: () => void;
  const ready = new Promise<void>(resolve => { resolveFonts = resolve; });
  vi.stubGlobal('document', { fonts: { ready } });
  const render = renderSharePoster(canvas, report);
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(ctx.fillText).not.toHaveBeenCalled();
  resolveFonts();
  await render;
  expect(ctx.drawImage).toHaveBeenCalledOnce();
  expect(ctx.fillText).toHaveBeenCalledWith('#91', 766, 986, 324);
});

it('repaints a tainted canvas with exportable solid covers', async () => {
  const { canvas, ctx } = mockCanvas();
  mockImages();
  const fresh = mockCanvas();
  Object.assign(canvas, { ownerDocument: { createElement: () => fresh.canvas } });
  ctx.getImageData.mockImplementationOnce(() => { throw new DOMException('', 'SecurityError'); });
  await renderSharePoster(canvas, fixture());
  expect(fresh.ctx.drawImage).not.toHaveBeenCalled();
  expect(fresh.ctx.fillText).toHaveBeenCalledWith('#01', 442, 710, 740);
  expect(fresh.ctx.fillText).toHaveBeenCalledWith('#91', 766, 986, 324);
  expect(ctx.drawImage).toHaveBeenLastCalledWith(fresh.canvas, 0, 0);
});

describe('PNG export', () => {
  const fileName = 'replay-rewritten-2026-rank-01.png';
  const title = 'Replay, Rewritten';
  const canvas = {
    toBlob(callback: BlobCallback, type: string) {
      callback(new Blob(['sample'], { type }));
    },
  } as HTMLCanvasElement;

  const png = () => canvasToPngBlob(canvas);

  it.each([undefined, { share: vi.fn(), canShare: () => false }])('downloads when file sharing is unavailable (%j)', async (api) => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', api);
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal('document', { createElement: () => link, body: { appendChild: vi.fn() } });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:poster'), revokeObjectURL: vi.fn() });
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'download', fileName });
    expect(URL.createObjectURL).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png' }));
    expect(link.href).toBe('blob:poster');
    expect(link.download).toBe(fileName);
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.remove).toHaveBeenCalledOnce();
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:poster');
  });

  it('shares the checked PNG file and treats dismissal as cancellation', async () => {
    const share = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new DOMException('', 'AbortError'));
    const canShare = vi.fn(() => true);
    vi.stubGlobal('navigator', { share, canShare });
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'web-share', fileName });
    const { files } = share.mock.calls[0][0];
    expect(files[0]).toBeInstanceOf(File);
    expect(files[0]).toMatchObject({ name: fileName, type: 'image/png' });
    expect(canShare).toHaveBeenCalledWith({ files });
    expect(share).toHaveBeenCalledWith({ files, title });
    const createObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL });
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'cancelled', fileName });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('rejects a failed PNG encoding', async () => {
    const failed = { toBlob: (callback: BlobCallback) => callback(null) } as HTMLCanvasElement;
    await expect(canvasToPngBlob(failed)).rejects.toThrow();
  });
});

it('replaces the song-derived short-chart title even in the canvas description', async () => {
  const report = fixture('edge-sparse');
  report.source = 'apple-music';
  report.identity.label = report.portrait.verdict.title = '《Private Single》的选曲人';
  report.portrait.sides = { a: 1, b: null, match: 'solo', sideYearGap: null };
  const { canvas, ctx } = mockCanvas(true);
  const requests = mockImages();
  const { description } = posterSilhouette(report, 'a-front', 'zh', ctx);
  expect(description).toContain('猜猜我今年最常听哪首');
  expect(description).not.toMatch(/Private Single|B 面/);
  await renderSharePoster(canvas, report);
  expect(requests).toEqual([]);
  expect(ctx.fillText.mock.calls.map(([value]) => value)).toContain('我的年度唱片');
});

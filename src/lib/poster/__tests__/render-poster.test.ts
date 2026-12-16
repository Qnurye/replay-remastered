import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../../analytics';
import { buildSlidePalette } from '../../color';
import { loadDemoScenario } from '../../demo/datasets';
import type { ReplayReport } from '../../types';
import { computePosterLayout, posterSides, renderSharePoster } from '../render-poster';
import { canvasToPngBlob, sharePosterPng } from '../share';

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

function labels(report: ReplayReport) {
  return computePosterLayout(report).blocks.filter(block => block.kind === 'text').map(block => block.text);
}

function mockCanvas() {
  const ctx = {
    fillStyle: '',
    fillRect: vi.fn((_x: number, _y: number, _width: number, _height: number) => ctx.fillStyle),
    drawImage: vi.fn(),
    strokeRect: vi.fn(),
    getImageData: vi.fn(),
    measureText: (value: string) => ({ width: Array.from(value).length * 20 }),
    fillText: vi.fn(),
  };
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, ctx };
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
  it('switches covers and ink while keeping the original track index and full ribbon', async () => {
    const report = fixture();
    const { width, height, palette, blocks } = computePosterLayout(report, variant);
    expect([width, height]).toEqual([1080, 1920]);
    const [front, back] = variant === 'a-front' ? [1, 91] : [91, 1];
    const covers = blocks.filter(block => block.kind === 'cover');
    expect(covers).toMatchObject([
      { rank: front, x: 72, y: 360, width: 760, height: 760 },
      { rank: back, x: 616, y: 832, width: 324, height: 324 },
    ]);
    expect(palette).toEqual(buildSlidePalette(report.portrait.tracks[front - 1].artwork));
    expect(palette.contrastPrimary).toBeGreaterThanOrEqual(4.5);
    expect(palette.contrastSecondary).toBeGreaterThanOrEqual(4.5);
    const colors = report.colorRibbon.map(stop => stop.hex);
    expect(blocks.find(block => block.kind === 'spectrum')).toMatchObject({ x: 960, y: 72, width: 48, colors });
    const text = blocks.filter(block => block.kind === 'text').map(block => block.text);
    expect(text.filter(label => label.startsWith('#'))).toEqual(['#01', '#91']);
    expect(text).toEqual(expect.arrayContaining([
      '唱片架的两面', '示例', 'Feather', 'Blurred', '音乐年龄 30 岁', '2005 × 2014',
      'Replay, Rewritten · 与 Apple 无关 · 示例',
    ]));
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
    expect(ctx.drawImage.mock.calls.map(args => args.slice(1))).toEqual([[72, 360, 760, 760], [616, 832, 324, 324]]);
    const fills = ctx.fillRect.mock.results.map(result => result.value);
    expect(fills[0]).toBe(palette.bg);
    expect(fills.slice(1, colors.length + 1)).toEqual(colors);
    expect(ctx.fillText.mock.calls.map(([value]) => value).filter(value => value.startsWith('#'))).toEqual(['#01', '#91']);
    const coordinates = [
      ...ctx.fillRect.mock.calls, ...ctx.strokeRect.mock.calls,
      ...ctx.drawImage.mock.calls.map(args => args.slice(1)),
      ...ctx.fillText.mock.calls.map(args => args.slice(1)),
    ];
    expect(coordinates.flat().every(Number.isFinite)).toBe(true);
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
    expect(blocks.filter(block => block.kind === 'cover')).toMatchObject([{ rank: 1, width: 760 }]);
    const { canvas, ctx } = mockCanvas();
    mockImages();
    await renderSharePoster(canvas, report, variant);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    const printed = ctx.fillText.mock.calls.map(([value]) => value);
    expect(printed.includes('#03')).toBe(mode !== 'solo');
    expect(printed.includes('同年 2020')).toBe(mode !== 'solo');
    expect(printed.join('')).not.toMatch(/null|NaN/);
  });
});

it('keeps private data out and omits missing metrics', () => {
  const report = fixture();
  report.source = 'apple-music';
  report.portrait.verdict.title = '';
  report.tierB = { totalMinutes: 12345, sourceFileName: 'private.csv' } as ReplayReport['tierB'];
  report.portrait.age.listeningAge = null;
  report.portrait.age.effectiveYears = {};
  report.portrait.tracks.forEach(track => track.releaseYear = 0);
  expect(labels(report)).toContain(report.identity.label);
  expect(labels(report).join('')).not.toMatch(/示例|12345|分钟|private|音乐年龄|×|同年/);
});

it('prints the composition-based age and both side years without a release-year prefix', () => {
  const report = fixture();
  report.portrait.isClassical = true;
  report.portrait.age.basis = 'composition';
  report.portrait.age.listeningAge = 303;
  report.portrait.age.birthYear = 1741;
  report.portrait.age.effectiveYears = {
    1: { year: 1741, source: 'composition', workLabel: 'BWV 988' },
    91: { year: 1935, source: 'composition' },
  };
  const printed = labels(report);
  expect(printed).toEqual(expect.arrayContaining(['音乐年龄 303 岁', '1741 × 1935']));
  expect(printed.join('')).not.toMatch(/发行年|相隔/);
  report.portrait.age.effectiveYears[91] = { year: 1741, source: 'composition' };
  expect(labels(report)).toContain('同年 1741');
});

it('fits long CJK and Latin titles in two measured lines without splitting graphemes', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const symbols = '\u{1F469}\u200D\u{1F3A4}\u{1F3FD}\uFE0F\u{1F1EF}\u{1F1F5}1\uFE0F\u20E3';
  report.portrait.verdict.title = symbols + '唱片架的两面';
  a.artistName = '乐队42' + symbols;
  a.name = symbols + '夜曲'.repeat(80);
  b!.name = 'e\u0301'.repeat(90) + symbols;
  const { canvas, ctx } = mockCanvas();
  await renderSharePoster(canvas, report);
  const printed = ctx.fillText.mock.calls.map(([value]) => value);
  expect(printed).toContain('乐队42');
  expect(printed).toContain('唱片架的两面');
  expect(printed.join('')).not.toMatch(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0F\u20E3]/u);
  const titles = ctx.fillText.mock.calls.filter(([value]) => /^[夜曲e]/u.test(value));
  expect(titles).toHaveLength(4);
  expect(titles[1][0]).toMatch(/…$/u);
  expect(titles[2][0]).toMatch(/^(e\u0301)+$/u);
  expect(titles[3][0]).toMatch(/^(e\u0301)+…$/u);
  for (const [line, x, , width] of titles) {
    expect(ctx.measureText(line).width).toBeLessThanOrEqual(width);
    expect(x + width).toBeLessThanOrEqual(928);
  }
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
  expect(ctx.fillText).toHaveBeenCalledWith('#91', 778, 994, 324);
});

it('repaints a tainted canvas with exportable solid covers', async () => {
  const { canvas, ctx } = mockCanvas();
  mockImages();
  const fresh = mockCanvas();
  Object.assign(canvas, { ownerDocument: { createElement: () => fresh.canvas } });
  ctx.getImageData.mockImplementationOnce(() => { throw new DOMException('', 'SecurityError'); });
  await renderSharePoster(canvas, fixture());
  expect(fresh.ctx.drawImage).not.toHaveBeenCalled();
  expect(fresh.ctx.fillText).toHaveBeenCalledWith('#01', 452, 740, 760);
  expect(fresh.ctx.fillText).toHaveBeenCalledWith('#91', 778, 994, 324);
  expect(ctx.drawImage).toHaveBeenLastCalledWith(fresh.canvas, 0, 0);
});

describe('PNG export', () => {
  const fileName = 'replay-rewritten-2026-a-front.png';
  const title = 'Replay, Rewritten';
  const canvas = {
    toBlob(callback: BlobCallback, type: string) {
      callback(new Blob(['sample'], { type }));
    },
  } as HTMLCanvasElement;

  it.each([undefined, { share: vi.fn(), canShare: () => false }])('downloads when file sharing is unavailable (%j)', async (api) => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', api);
    const link = { href: '', download: '', click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal('document', { createElement: () => link, body: { appendChild: vi.fn() } });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:poster'), revokeObjectURL: vi.fn() });
    expect(await sharePosterPng(canvas, fileName, title)).toEqual({ method: 'download', fileName });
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
    expect(await sharePosterPng(canvas, fileName, title)).toEqual({ method: 'web-share', fileName });
    const { files } = share.mock.calls[0][0];
    expect(files[0]).toBeInstanceOf(File);
    expect(files[0]).toMatchObject({ name: fileName, type: 'image/png' });
    expect(canShare).toHaveBeenCalledWith({ files });
    expect(share).toHaveBeenCalledWith({ files, title });
    const createObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL });
    expect(await sharePosterPng(canvas, fileName, title)).toEqual({ method: 'cancelled', fileName });
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('rejects a failed PNG encoding', async () => {
    const failed = { toBlob: (callback: BlobCallback) => callback(null) } as HTMLCanvasElement;
    await expect(canvasToPngBlob(failed)).rejects.toThrow();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReplayReport } from '../../types';
import { computePosterLayout, renderSharePoster } from '../render-poster';
import { canvasToPngBlob, sharePosterPng } from '../share';

function fixture(count: number, totalMinutes?: number) {
  const topSongs = Array.from({ length: Math.min(10, count) }, (_, i) => ({
    rank: i + 1,
    name: `夜曲 No. ${i + 1}`,
    artistName: 'Clara',
    albumName: 'Moonlight',
    releaseYear: 2010 + i,
    artwork: { url: `cover-${i}`, bgColor: '#436879', textColor1: '#ffffff' },
  }));
  return {
    year: 2026,
    sharePalette: { bg: '#121311', textPrimary: '#ffffff', textSecondary: '#eeeeee', border: '#888888' },
    topSong: topSongs[0],
    topSongs,
    identity: { label: '旧唱片收藏家', subtitle: '专辑型 · 守旧 · 集中' },
    artistsAndAlbums: { isAlbumListener: true, artists: [{ name: 'Clara' }] },
    releaseEra: { averageYear: 2011.6 },
    colorRibbon: Array.from({ length: count }, (_, i) => ({ hex: `#1234${i.toString(16).padStart(2, '0')}` })),
    tierB: totalMinutes === undefined ? undefined : { totalMinutes },
  } as ReplayReport;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(['a-front', 'b-front'] as const)('%s poster', (variant) => {
  it.each([1, 3, 4, 100])('fits %i songs inside disjoint print regions', (count) => {
    const { width, height, blocks } = computePosterLayout(fixture(count), variant);
    expect([width, height]).toEqual([1080, 1920]);
    expect(blocks.find((block) => block.kind === 'spectrum')?.colors).toHaveLength(count);
    expect(blocks.filter((block) => block.kind === 'cover')).toHaveLength(variant === 'b-front' ? 1 : Math.min(count, 5));
    if (variant === 'b-front') {
      const ranks = blocks.filter((block) => block.kind === 'text').map((block) => block.text);
      expect(ranks.filter((value) => /^0\d$/.test(value))).toEqual(['01', '02', '03', '04', '05'].slice(0, count));
    }
    blocks.forEach((block, i) => {
      const { x, y, width: w, height: h } = block;
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(x + w).toBeLessThanOrEqual(width);
      expect(y + h).toBeLessThanOrEqual(height);
      const overlaps = blocks.slice(i + 1).filter((other) =>
        x < other.x + other.width && x + w > other.x && y < other.y + other.height && y + h > other.y,
      );
      expect(overlaps, JSON.stringify(block)).toEqual([]);
    });
  });

  it('prints listening time only with Tier B, including zero minutes', () => {
    const labels = (minutes?: number) => computePosterLayout(fixture(3, minutes), variant).blocks
      .filter((block) => block.kind === 'text').map((block) => block.text);
    expect(labels()).not.toContain('收听分钟');
    expect(labels()).toContain('2012');
    expect(labels(0)).toEqual(expect.arrayContaining(['收听分钟', '0']));
    expect(labels(12345)).toContain('12,345');
  });

  it('renders every color and cover with finite coordinates and fits long multilingual titles', async () => {
    const report = fixture(100);
    report.topSong.name = '\u{1F3B5}' + '长夜 Variation '.repeat(80);
    const ctx = {
      fillStyle: '',
      fillRect: vi.fn((_x: number, _y: number, _width: number, _height: number) => ctx.fillStyle),
      drawImage: vi.fn(),
      strokeRect: vi.fn(),
      measureText: (value: string) => ({ width: Array.from(value).length * 20 }),
      fillText: vi.fn(),
    };
    const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
    vi.stubGlobal('Image', class {
      crossOrigin = '';
      onload!: () => void;
      onerror!: () => void;
      set src(url: string) {
        expect(this.crossOrigin).toBe('anonymous');
        if (url === 'cover-1') this.onerror();
        else this.onload();
      }
    });
    await renderSharePoster(canvas, report, variant);
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(ctx.drawImage).toHaveBeenCalledTimes(variant === 'a-front' ? 4 : 1);
    const fills = ctx.fillRect.mock.results.map((result) => result.value);
    expect(fills[0]).toBe(report.sharePalette.bg);
    const colors = report.colorRibbon.map((stop) => stop.hex);
    expect(fills.filter((fill) => colors.includes(fill))).toEqual(colors);
    if (variant === 'a-front') expect(fills).toContain('#436879');
    const labels = ctx.fillText.mock.calls.map(([value]) => value);
    expect(labels).toContain('2026');
    expect(labels).toContain('Replay, Rewritten · 数据仅在本地生成 · 与 Apple 无关');
    expect(labels.join('')).not.toMatch(/\p{Extended_Pictographic}/u);
    const [title, , , maxWidth] = ctx.fillText.mock.calls.find(([value]) => value.startsWith('长夜'))!;
    expect(title).toMatch(/…$/);
    expect(ctx.measureText(title).width).toBeLessThanOrEqual(maxWidth);
    const coordinates = [
      ...ctx.fillRect.mock.calls,
      ...ctx.strokeRect.mock.calls,
      ...ctx.drawImage.mock.calls.map((args) => args.slice(1)),
      ...ctx.fillText.mock.calls.map((args) => args.slice(1)),
    ];
    expect(coordinates.flat().every(Number.isFinite)).toBe(true);
  });
});

describe('PNG export', () => {
  const fileName = 'replay-rewritten-2026-ribbon.png';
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
    expect(await sharePosterPng(canvas, fileName, title)).toMatchObject({ cancelled: true });
  });

  it('rejects a failed PNG encoding', async () => {
    const failed = { toBlob: (callback: BlobCallback) => callback(null) } as HTMLCanvasElement;
    await expect(canvasToPngBlob(failed)).rejects.toThrow();
  });
});

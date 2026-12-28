import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReplayReport, buildReportState } from '../../analytics';
import { buildSlidePalette } from '../../color';
import { gradientStops } from '../../ambient';
import { loadDemoScenario } from '../../demo/datasets';
import { formatNumber, LOCALE_LIST, t, type Locale } from '../../i18n';
import { clockRangeLabel } from '../../i18n/clock';
import { hourPhrase, monthName } from '../../i18n/listening-copy';
import { parsePlayHistoryCsvText } from '../../tier-b';
import { APP_TITLE, POSTER_ADDRESS } from '../../season';
import type { ReplayReport } from '../../types';
import { computePosterLayout, posterSides, posterSilhouette, posterText, renderSharePoster } from '../render-poster';
import { posterTextWriter } from '../layout';
import { renderPrint } from '../print';
import type { PosterEdition } from '../edition';
import { shelfAlbums, thumbnail } from '../albums';
import { beginExport, canNativeShareFiles, canvasToPngBlob, exportPoster, prefersPhotoSave, sharePosterBlob } from '../share';

function fixture(scenario: 'curator-2026' | 'edge-sparse' = 'curator-2026') {
  const demo = loadDemoScenario(scenario);
  if (demo.kind !== 'dataset') throw new Error(scenario);
  const state = buildReportState(structuredClone(demo.dataset));
  if (!('report' in state)) throw new Error(scenario);
  const { report } = state;
  const sparse = scenario === 'edge-sparse';
  report.portrait.sides = { a: 1, b: sparse ? 3 : 91, match: 'same', sideYearGap: sparse ? 0 : 9 };
  report.portrait.age.listeningAge = sparse ? 24 : 30;
  return report;
}

function editionFixture(edition: PosterEdition) {
  const report = fixture();
  report.portrait.repertoire = edition === 'programme' ? 'classical' : edition === 'modern' ? 'recent-pop' : null;
  report.portrait.split.stance = edition === 'vinyl' ? 'archival' : 'balanced';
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
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn((_x: number, _y: number, _width: number, _height: number) => ctx.fillStyle),
    drawImage: vi.fn(),
    strokeRect: vi.fn(),
    getImageData: vi.fn(),
    measureText: (value: string) => ({ width: Array.from(value).length * Number(/(\d+)px/.exec(String(ctx.font))![1]) / 2 }),
    fillText: vi.fn(),
  };
  if (withPathApi) {
    Object.assign(ctx, {
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      arc: vi.fn(),
      rotate: vi.fn(),
      moveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(() => ctx.lineWidth),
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

const brand = [APP_TITLE, 'https://', POSTER_ADDRESS];

function exportTarget(canvas: HTMLCanvasElement, withPathApi = false) {
  const target = mockCanvas(withPathApi);
  Object.assign(canvas, { ownerDocument: { createElement: () => target.canvas } });
  return target;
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
  it('changes the front sleeve and ink and keeps the same album shelf and listening summary', async () => {
    const report = fixture();
    const { width, height, palette, blocks } = computePosterLayout(report, variant);
    expect([width, height]).toEqual([1080, 1920]);
    const { a, b } = posterSides(report);
    const [front, back] = variant === 'a-front' ? [a, b!] : [b!, a];
    const covers = blocks.filter(block => block.kind === 'cover');
    expect(covers).toMatchObject([
      { url: front.artwork.url, sleeve: { rank: front.rank }, tucked: false },
      { url: back.artwork.url, sleeve: { rank: back.rank }, tucked: true },
    ]);
    expect(palette).toEqual(buildSlidePalette(front.artwork));
    expect(palette.contrastPrimary).toBeGreaterThanOrEqual(4.5);
    expect(palette.contrastSecondary).toBeGreaterThanOrEqual(4.5);
    const albums = blocks.filter(block => block.kind === 'album');
    const shelf = shelfAlbums(report, [a, b!]);
    expect(albums.length).toBeGreaterThan(0);
    expect(albums.map(album => album.url)).toEqual(shelf.map(album => thumbnail(album.artwork)));
    expect(albums.every(album => album.width === album.height)).toBe(true);
    const text = blocks.filter(block => block.kind === 'text').map(block => block.text);
    expect(text.filter(label => label.startsWith('#'))).toEqual([]);
    expect(text).toEqual(expect.arrayContaining([
      APP_TITLE, '示例', '37,895', '分钟', '听歌高峰', '7 月\u20032 PM',
      '音乐年龄', '30 岁', 'replay.qnury.es/26',
    ]));
    expect(text).not.toContain(report.portrait.verdict.title);
    expect(text).not.toContain('2026');
    expect(text.join(' ')).not.toMatch(/年度最常听|Feather|音乐年龄代表曲|Looped|2005|2014|作品跨度/);
    expect(text.join(' ')).not.toMatch(/猜|换你|与 Apple 无关|截止日|×/);
    for (const block of blocks) {
      const { x, y, width: w, height: h } = block;
      expect([x, y, w, h].every(Number.isFinite)).toBe(true);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(72);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(x + w).toBeLessThanOrEqual(block.kind === 'album' ? width - 72 : albums[0].x - 48);
      expect(y + h).toBeLessThanOrEqual(height - 72);
    }

    const { canvas, ctx } = mockCanvas();
    const requests = mockImages();
    await renderSharePoster(canvas, report, variant);
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(requests).toEqual([...covers, ...albums].map(block => block.url));
    expect(ctx.drawImage.mock.calls.map(args => args.slice(1))).toEqual(
      [...albums, ...covers].map(({ x, y, width, height }) => [x, y, width, height]),
    );
    const [paper, warm, accent, shade] = gradientStops(palette);
    expect(ctx.fillRect).toHaveBeenCalledTimes(5);
    expect(ctx.fillRect.mock.results[0].value).toBe(paper);
    const pools = vi.mocked(ctx.createRadialGradient).mock.results;
    expect(pools).toHaveLength(3);
    for (const [index, color] of [shade, accent, warm].entries()) {
      expect(pools[index].value.addColorStop.mock.calls).toEqual([[0, color], [1, color + '00']]);
    }
    const fade = vi.mocked(ctx.createLinearGradient);
    expect(fade).toHaveBeenCalledWith(0, 1920 * 54 / 100, 0, 1920 * 82 / 100);
    expect(fade.mock.results[0].value.addColorStop.mock.calls).toEqual([[0, paper + '00'], [1, paper]]);
    expect(ctx.strokeRect).not.toHaveBeenCalled();
    const coordinates = [
      ...ctx.fillRect.mock.calls,
      ...ctx.drawImage.mock.calls.map(args => args.slice(1)),
      ...ctx.fillText.mock.calls.map(args => args.slice(1)),
    ];
    expect(coordinates.flat().every(Number.isFinite)).toBe(true);
  });

  it('keeps the masthead and address off the preview and stamps them on the exported poster', async () => {
    const report = fixture();
    const { canvas, ctx } = mockCanvas();
    const exported = exportTarget(canvas);
    mockImages();
    const { blocks } = computePosterLayout(report, variant, 'zh', ctx);
    const [masthead, prefix, address] = blocks.flatMap(block => block.kind === 'text' && block.brand ? [block] : []);
    expect([masthead.text, prefix.text, address.text]).toEqual(brand);
    const advance = ctx.measureText('https://').width;
    expect(prefix.width).toBe(advance);
    expect(address.x).toBe(prefix.x + advance);
    const { sign } = await renderSharePoster(canvas, report, variant, 'zh');
    const preview = ctx.fillText.mock.calls.map(([value]) => value);
    expect(preview).toContain('37,895');
    for (const value of brand) expect(preview).not.toContain(value);
    expect(posterSilhouette(report, variant, 'zh', ctx).description).not.toMatch(/Remastered|https|qnury/);
    const painted = [ctx.fillText.mock.calls.length, ctx.drawImage.mock.calls.length];
    expect(sign()).toBe(exported.canvas);
    expect([exported.canvas.width, exported.canvas.height]).toEqual([1080, 1920]);
    expect(exported.ctx.fillRect).not.toHaveBeenCalled();
    expect(exported.ctx.drawImage.mock.calls).toEqual([[canvas, 0, 0]]);
    const baseline = 1808 + prefix.height / 2;
    expect(exported.ctx.fillText.mock.calls).toEqual([
      [APP_TITLE, 72, 72 + masthead.height / 2, masthead.width],
      ['https://', 72, baseline, advance],
      [POSTER_ADDRESS, 72 + advance, baseline, address.width],
    ]);
    expect([ctx.fillText.mock.calls.length, ctx.drawImage.mock.calls.length]).toEqual(painted);
  });

  it.each(['demo', 'local', 'apple-music'] as const)('prints %s covers without extra track text in every language', async source => {
    const report = fixture();
    report.source = source;
    const requests = mockImages();
    const { a, b } = posterSides(report);
    for (const song of [a, b!]) {
      song.name = 'Private Track';
      song.artistName = 'Private Artist';
      if (source === 'apple-music') {
        song.artwork = { ...song.artwork, url: 'https://is1-ssl.mzstatic.com/image/' + song.rank + '/1200x1200bb.jpg' };
      }
    }
    expect(posterSides(report).canFlip).toBe(true);
    for (const { value: locale } of LOCALE_LIST) {
      const { canvas, ctx } = mockCanvas(true);
      const exported = exportTarget(canvas, true);
      const { blocks } = computePosterLayout(report, variant, locale, ctx);
      const covers = blocks.filter(block => block.kind === 'cover');
      expect(covers.map(item => item.sleeve.rank)).toEqual(variant === 'a-front' ? [1, 91] : [91, 1]);
      expect(posterSilhouette(report, variant, locale, ctx).description).not.toContain('Private');
      const { sign } = await renderSharePoster(canvas, report, variant, locale);
      const printed = ctx.fillText.mock.calls.map(([value]) => value);
      expect(printed).toContain(t('poster.peaks', undefined, locale));
      expect(printed.join(' ')).not.toMatch(/#\d+|2005|2014/);
      for (const value of brand) expect(printed).not.toContain(value);
      sign();
      expect(exported.ctx.fillText.mock.calls.map(([value]) => value)).toEqual(brand);
      expect(printed.join('')).not.toContain('Private');
      expect(printed).not.toContain(t('privacy.independent', undefined, locale));
      expect(printed.join('')).not.toContain(t('coverage.unknown', undefined, locale));
      expect(ctx.drawImage).toHaveBeenCalledTimes(blocks.filter(block => block.kind !== 'text').length);
    }
    expect(requests).toEqual(expect.arrayContaining([a.artwork.url, b!.artwork.url]));
    if (source === 'local') expect(requests.every(url => url.startsWith('data:image/'))).toBe(true);
  });

  it.each(['solo', 'same artwork'])('prints one cover for %s', async mode => {
    const report = fixture('edge-sparse');
    report.artistsAndAlbums.albums = [];
    if (mode === 'solo') {
      report.portrait.tracks = report.portrait.tracks.slice(0, 1);
      report.portrait.sides = { a: 1, b: null, match: 'solo', sideYearGap: null };
      report.portrait.age.listeningAge = null;
    }
    expect(posterSides(report).canFlip).toBe(false);
    const { blocks, palette } = computePosterLayout(report, variant);
    expect(palette).toEqual(buildSlidePalette(posterSides(report).a.artwork));
    expect(blocks.filter(block => block.kind === 'cover')).toMatchObject([{ sleeve: { rank: 1 }, tucked: false }]);
    expect(blocks.filter(block => block.kind === 'album')).toHaveLength(0);
    const { canvas, ctx } = mockCanvas();
    mockImages();
    await renderSharePoster(canvas, report, variant);
    expect(ctx.drawImage).toHaveBeenCalledOnce();
    const printed = ctx.fillText.mock.calls.map(([value]) => value);
    expect(printed.join('')).not.toMatch(/换你|猜猜/);
    expect(printed.includes('音乐年龄')).toBe(mode !== 'solo');
    expect(printed.includes('24 岁')).toBe(mode !== 'solo');
    expect(printed.join('')).not.toMatch(/音乐年龄代表曲|作品跨度|7 年/);
    expect(printed.join('')).not.toMatch(/null|NaN|×/);
  });
});

it.each(LOCALE_LIST)('prints only listening stats and branding on both sides in $value', ({ value: locale }) => {
  const report = fixture();
  report.insights = {
    totalMinutes: 12345,
    monthlyMs: Array.from({ length: 12 }, (_, i) => i === 8 ? 9 : 1),
    hourlyMs: Array.from({ length: 24 }, (_, i) => i === 0 ? 9 : 1),
  };
  const midnight = ['zh', 'zh-TW', 'en'].includes(locale) ? '12 AM'
    : ['es', 'fr'].includes(locale) ? clockRangeLabel([0], locale) : hourPhrase(0, locale);
  report.portrait.sides.match = 'rank';
  expect(posterSides(report).canFlip).toBe(true);
  for (const source of ['apple-music', 'local', 'demo'] as const) {
    report.source = source;
    for (const variant of ['a-front', 'b-front'] as const) {
      const blocks = computePosterLayout(report, variant, locale).blocks;
      const copy = blocks.flatMap(block => block.kind === 'text' ? [block.text] : []);
      expect(copy).toEqual([
        APP_TITLE, ...(source === 'demo' ? [t('poster.demoTag', undefined, locale)] : []),
        formatNumber(12345, locale), t('slide01.heroUnit', undefined, locale),
        t('poster.peaks', undefined, locale), `${monthName(8, locale)}\u2003${midnight}`,
        t('poster.ageLabel', undefined, locale), t('poster.ageValue', { age: 30 }, locale),
        'https://', POSTER_ADDRESS,
      ]);
    }
  }
});

it('counts distinct credits and albums across the song chart when minutes are missing', () => {
  const report = fixture();
  report.source = 'apple-music';
  delete report.insights;
  report.analysis.tracks.forEach((song, index) => {
    song.artistName = ['Artist', ' artist ', 'Another', 'Unknown Artist'][index % 4];
    song.albumName = 'Same title';
    song.albumId = index % 4 === 3 ? undefined : String(index % 3);
    song.durationInMillis = 300000;
  });
  expect(labels(report)).toEqual([
    APP_TITLE, '2', '组艺人上榜', '上榜专辑', '3', '上榜新歌', '22', '音乐年龄', '30 岁',
    'https://', POSTER_ADDRESS,
  ]);
});

it('keeps the new releases count when its label matches the English portrait title', () => {
  const demo = loadDemoScenario('singles-chaser');
  if (demo.kind !== 'dataset') throw new Error('Missing recent chart');
  const report = buildReplayReport(demo.dataset, undefined, 'en');
  delete report.insights;
  const title = report.portrait.verdict.title;
  expect(title).toBe('New releases');
  const copy = labels(report, 'en');
  expect(copy.filter(label => label === title)).toHaveLength(1);
  expect(copy[copy.indexOf(title) + 1]).toBe(String(report.newVsOld.currentYearCount));
});

it('keeps real minutes and month with no clock, skipping ties and empty distributions', () => {
  const report = fixture();
  report.source = 'local';
  report.insights = { totalMinutes: 1, monthlyMs: [2, 1, ...Array(10).fill(0)], hourlyMs: null };
  report.analysis.age.listeningAge = null;
  const copy = labels(report, 'en');
  expect(copy).toEqual(expect.arrayContaining(['1', 'minute', 'Peak month', 'January', 'Chart artists']));
  expect(copy.join(' ')).not.toMatch(/Peak hour|Listening Age|minutes|undefined/);
  report.insights.monthlyMs[1] = 2;
  report.insights.hourlyMs = Array(24).fill(0);
  expect(labels(report, 'en')).toEqual([
    APP_TITLE, '1', 'minute', 'Chart artists', '40', 'Chart albums', '41',
    'https://', POSTER_ADDRESS,
  ]);
  report.insights.hourlyMs[0] = report.insights.hourlyMs[23] = 7;
  expect(labels(report, 'en')).not.toContain('Peak hour');
  report.insights.hourlyMs[0] = 1;
  expect(labels(report, 'zh')).toEqual(expect.arrayContaining(['听歌最多的时段', '11 PM', '上榜艺人']));
});

it.each([[0, '12 AM'], [12, '12 PM'], [15, '3 PM']] as const)('uses the same compact peak hour at %i in Chinese and English', (hour, time) => {
  const report = fixture();
  report.insights!.hourlyMs = Array.from({ length: 24 }, (_, i) => i === hour ? 2 : 1);
  for (const locale of ['zh', 'zh-TW', 'en'] as const) {
    expect(labels(report, locale)).toContain(`${monthName(6, locale)}\u2003${time}`);
  }
});

it('uses a measured history total when it is the only time statistic', () => {
  const report = fixture();
  report.source = 'apple-music';
  delete report.insights;
  report.tierB = { totalMinutes: 12345, sourceFileName: 'private.csv' } as ReplayReport['tierB'];
  const printed = labels(report);
  expect(printed).toEqual(expect.arrayContaining(['12,345', '分钟', '上榜艺人', '上榜专辑']));
  expect(printed.join('')).not.toMatch(/示例|private|月份|时段|作品跨度/);
  report.insights = { totalMinutes: 0, monthlyMs: Array(12).fill(0), hourlyMs: null };
  expect(labels(report)).toContain('12,345');
  report.tierB!.totalMinutes = 0;
  expect(labels(report)).not.toContain('分钟');
});

it('prints just the track count for a local chart without names, dates, or listening time', () => {
  const { dataset, tierB } = parsePlayHistoryCsvText('Date Played,Track Description\n2026-03-12,Private', 'private.csv');
  const report = buildReplayReport(dataset, tierB);
  expect(labels(report, 'en')).toEqual([APP_TITLE, '1', 'track on my chart', 'https://', POSTER_ADDRESS]);
});

const editions = ['modern', 'programme', 'gatefold', 'vinyl'] as const;

it.each(editions)('prints %s artwork edge to edge on the front record theme', async edition => {
  const report = editionFixture(edition);
  const { a, b } = posterSides(report);
  mockImages();
  for (const [variant, track] of [['a-front', a], ['b-front', b!]] as const) {
    const { canvas, ctx } = mockCanvas(true);
    const exported = exportTarget(canvas, true);
    const layout = computePosterLayout(report, variant, 'zh', ctx);
    expect(layout.edition).toBe(edition);
    const bounds = layout.blocks.filter(block => block.kind !== 'text')
      .map(({ x, y, width, height }) => [x, y, width, height]);
    const { sign } = await renderSharePoster(canvas, report, variant, 'zh');
    expect(ctx.fillRect.mock.calls[0]).toEqual([0, 0, layout.width, layout.height]);
    expect(ctx.fillRect.mock.calls.at(-1)).toEqual([0, 0, layout.width, layout.height]);
    expect(ctx.fillRect.mock.results[0].value).toBe(buildSlidePalette(track.artwork).bg);
    expect(ctx.drawImage.mock.calls.map(args => args.slice(1))).toEqual(bounds);
    expect(ctx.roundRect?.mock.calls.map(args => args.slice(0, 4))).toEqual(bounds);
    expect(vi.mocked(ctx.stroke).mock.results.every(result => Number(result.value) <= 2)).toBe(true);
    for (const value of brand) expect(ctx.fillText.mock.calls.map(([text]) => text)).not.toContain(value);
    sign();
    expect(exported.ctx.drawImage.mock.calls).toEqual([[canvas, 0, 0]]);
    expect(exported.ctx.roundRect).not.toHaveBeenCalled();
    expect(exported.ctx.fillText.mock.calls.map(([text]) => text)).toEqual(brand);
  }
});

it.each(editions)('fits a six-digit total and two aligned details above the footer in %s', async edition => {
  const report = editionFixture(edition);
  report.analysis.age.listeningAge = 208;
  report.insights = {
    totalMinutes: 523456,
    monthlyMs: Array.from({ length: 12 }, (_, i) => i === 8 ? 9 : 1),
    hourlyMs: Array.from({ length: 24 }, (_, i) => i === 23 ? 9 : 1),
  };
  mockImages();
  for (const { value: locale } of LOCALE_LIST) {
    const { canvas, ctx } = mockCanvas();
    const layout = computePosterLayout(report, 'a-front', locale, ctx);
    expect(layout.edition).toBe(edition);
    const texts = layout.blocks.filter(block => block.kind === 'text').filter(block => block.y > 1200 && !block.brand);
    const [number, unit, peaks, peaksValue, age, ageValue] = texts;
    expect(number.text).toBe(formatNumber(523456, locale));
    expect(unit.x - number.x - number.width).toBeGreaterThanOrEqual(16);
    expect(number.fittedSize!).toBeGreaterThan(unit.fittedSize!);
    expect(ageValue.text).toBe(t('poster.ageValue', { age: 208 }, locale));
    expect(texts).toHaveLength(6);
    expect(peaks.text).toBe(t('poster.peaks', undefined, locale));
    expect(age.y).toBe(peaks.y);
    for (const label of [peaks, age]) {
      expect(label.color).toBe(layout.palette.textPrimary);
      expect(label.fittedSize).toBe(age.fittedSize);
      expect(label.fittedSize!).toBeGreaterThanOrEqual(30);
      expect(ageValue.fittedSize!).toBeGreaterThanOrEqual(label.fittedSize! * 1.5);
      expect(label.y + label.height).toBeLessThanOrEqual(ageValue.y + ageValue.height / 2);
    }
    expect(age.x - peaks.x - peaks.width).toBeGreaterThanOrEqual(16);
    for (const stat of [peaksValue, ageValue]) {
      expect(stat.fittedSize).toBe(ageValue.fittedSize);
      expect(stat.style).toEqual(ageValue.style);
      expect(stat.y).toBe(ageValue.y);
      expect(stat.fittedSize!).toBeLessThan(number.fittedSize!);
      expect(stat.y + stat.height).toBeLessThan(1808);
    }
    for (const block of texts) {
      ctx.font = `${block.fittedSize}px ${block.style.family}`;
      expect(ctx.measureText(block.text).width).toBeLessThanOrEqual(block.width);
    }
    expect((await renderSharePoster(canvas, report, 'a-front', locale)).clippedText).toEqual([]);
  }
});

it.each(LOCALE_LIST)('reclaims the missing age column in $value', ({ value: locale }) => {
  const report = fixture();
  const { ctx } = mockCanvas();
  const stats = () => computePosterLayout(report, 'a-front', locale, ctx).blocks.filter(block => block.kind === 'text');
  const peaksLabel = t('poster.peaks', undefined, locale);
  const before = stats().find(block => block.text === peaksLabel)!;
  report.analysis.age.listeningAge = null;
  const after = stats().find(block => block.text === peaksLabel)!;
  expect(after.x + after.width).toBeGreaterThan(before.x + before.width);
  expect(after.x + after.width).toBeGreaterThanOrEqual(823);
  expect(labels(report, locale)).not.toContain(t('poster.ageLabel', undefined, locale));
});

it.each(LOCALE_LIST)('keeps three labels in one size and unclipped when the peak hour is missing in $value', async ({ value: locale }) => {
  const report = fixture();
  report.source = 'local';
  report.insights = { totalMinutes: 523456, monthlyMs: Array.from({ length: 12 }, (_, i) => i === 8 ? 9 : 1), hourlyMs: null };
  const { canvas, ctx } = mockCanvas();
  const texts = computePosterLayout(report, 'a-front', locale, ctx).blocks
    .filter(block => block.kind === 'text').filter(block => block.y > 1500 && !block.brand);
  const captions = texts.filter((_, index) => index % 2 === 0);
  expect(captions.map(block => block.text)).toEqual(
    (['poster.peakMonth', 'poster.chartArtists', 'poster.ageLabel'] as const).map(key => t(key, undefined, locale)));
  expect(new Set(captions.map(block => block.fittedSize)).size).toBe(1);
  expect(captions[0].fittedSize!).toBeGreaterThanOrEqual(30);
  expect(texts[1].fittedSize!).toBeGreaterThan(captions[0].fittedSize!);
  for (const [index, block] of texts.entries()) {
    ctx.font = `${block.fittedSize}px ${block.style.family}`;
    expect(ctx.measureText(block.text).width).toBeLessThanOrEqual(block.width);
    if (index >= 2) expect(block.x).toBeGreaterThanOrEqual(texts[index - 2].x + texts[index - 2].width + 32);
  }
  mockImages();
  expect((await renderSharePoster(canvas, report, 'a-front', locale)).clippedText).toEqual([]);
});

it('paints the programme figures with the regular display serif', async () => {
  const report = editionFixture('programme');
  const { canvas, ctx } = mockCanvas();
  const numericRuns = new Map<string, string>();
  ctx.fillText.mockImplementation((value: string) => {
    if (/^\d/.test(value)) numericRuns.set(value, ctx.font);
  });
  mockImages();
  await renderSharePoster(canvas, report, 'a-front', 'zh');
  expect([...numericRuns.keys()]).toEqual(['37,895', '7 月\u20032 PM', '30 岁']);
  for (const font of numericRuns.values()) expect(font).toMatch(/^\d+px Ogg, "Instrument Serif"/);
});

it('keeps the composition-based age but omits composition years, release years and spans', () => {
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
  expect(printed).toEqual(expect.arrayContaining(['音乐年龄', '208 岁']));
  expect(printed.join('')).not.toMatch(/×|发行年|1741|1824|2026|作品跨度|285 年|BWV/);
  expect(labels(report, 'en')).toEqual(expect.arrayContaining(['Listening Age', '208 yrs']));
  report.portrait.tracks.forEach(track => track.releaseYear = 0);
  report.portrait.age.effectiveYears[91] = { year: 1741, source: 'composition' };
  expect(labels(report)).toEqual(printed);
});

it('clips the main sleeves and every shelf album when Canvas 2D path API is available', async () => {
  const report = fixture();
  const { canvas, ctx } = mockCanvas(true);
  mockImages();
  await renderSharePoster(canvas, report, 'a-front');
  expect(ctx.roundRect).toHaveBeenCalled();
  expect(ctx.clip).toHaveBeenCalled();
  const { blocks } = computePosterLayout(report);
  expect(ctx.drawImage).toHaveBeenCalledTimes(blocks.filter(block => block.kind !== 'text').length);
});

it('keeps long multilingual titles and artist names out of text and overflow diagnostics', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const symbols = '\u{1F469}\u200D\u{1F3A4}\u{1F3FD}\uFE0F\u{1F1EF}\u{1F1F5}1\uFE0F\u20E3';
  report.portrait.verdict.title = symbols + '让我想想先放哪首';
  a.artistName = '交响乐团'.repeat(18) + symbols;
  a.name = symbols + '夜曲'.repeat(50);
  b!.name = 'e\u0301'.repeat(400) + symbols;
  b!.artistName = 'another'.repeat(100);
  expect(posterText(symbols + 'Étude en do ♯ 𝄞 降 E♭ 夜曲 ♮ ♫')).toBe('Étude en do ♯ 𝄞 降 E♭ 夜曲 ♮ ♫');
  mockImages();
  for (const source of ['demo', 'local', 'apple-music'] as const) {
    report.source = source;
    const { canvas, ctx } = mockCanvas(true);
    expect((await renderSharePoster(canvas, report)).clippedText).toEqual([]);
    const printed = ctx.fillText.mock.calls.map(([value]) => value);
    expect(printed).not.toContain('让我想想先放哪首');
    expect(printed.join('')).not.toMatch(/交响乐团|another|夜曲|e\u0301|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0F\u20E3]/u);
  }
});

it('wraps a long CJK headline and clips only whole graphemes when it cannot fit', async () => {
  const report = fixture();
  const { canvas, ctx } = mockCanvas();
  const print = (headline: string) => renderPrint(canvas, report, 'zh', () => {
    const layout = computePosterLayout(report);
    layout.blocks = [];
    const text = posterTextWriter(layout.blocks, 'serif', '#fff', false);
    text(headline, 72, 157, 752, 115, 'serif', '#fff', 'left', 1, '', 46);
    return layout;
  });
  const short = '夜曲'.repeat(25);
  expect((await print(short)).clippedText).toEqual([]);
  const cjk = ctx.fillText.mock.calls.filter(([value]) => /^[夜曲]/u.test(value));
  expect(cjk).toHaveLength(2);
  expect(cjk.map(([value]) => value).join('')).toBe(short);
  expect(cjk[0][2]).toBeLessThan(cjk[1][2]);
  const long = 'e\u0301'.repeat(400);
  expect((await print(long)).clippedText).toEqual([long]);
  const latin = ctx.fillText.mock.calls.filter(([value]) => /^e/u.test(value));
  expect(latin).toHaveLength(2);
  expect(latin[0][0]).toMatch(/^(e\u0301)+$/u);
  expect(latin[1][0]).toMatch(/^(e\u0301)+…$/u);
  for (const [value, x, , width] of [...cjk, ...latin]) {
    ctx.font = value.startsWith('e') ? '46px serif' : '56px serif';
    expect(ctx.measureText(value).width).toBeLessThanOrEqual(width);
    expect(x + width).toBeLessThanOrEqual(824);
  }
});

it('traces a skeleton silhouette from the same layout as the drawn poster', () => {
  const report = fixture();
  const { ctx } = mockCanvas();
  const { palette, shapes } = posterSilhouette(report, 'b-front', 'zh', ctx);
  expect(palette).toEqual(computePosterLayout(report, 'b-front', 'zh').palette);
  const { blocks } = computePosterLayout(report, 'b-front', 'zh', ctx);
  for (const block of blocks) {
    if (block.kind === 'text') continue;
    const { x, y, width, height } = block;
    expect(shapes).toContainEqual({ x, y, width, height, radius: Math.min(width, height) * 4.5 / 100 });
  }
  for (const shape of shapes) {
    expect([shape.x, shape.y, shape.width, shape.height, shape.radius].every(Number.isFinite)).toBe(true);
    expect(shape.x).toBeGreaterThanOrEqual(72);
    expect(shape.x + shape.width).toBeLessThanOrEqual(1008);
    expect(shape.y + shape.height).toBeLessThanOrEqual(1920 - 72);
  }
  const label = blocks.find(block => block.kind === 'text' && block.text === '听歌高峰')!;
  const caption = shapes.find(shape => shape.x === 72 && shape.y > label.y && shape.y + shape.height < label.y + label.height)!;
  ctx.font = '500 38px sans-serif';
  expect(caption.width).toBe(ctx.measureText('听歌高峰').width);
  expect(Math.max(...shapes.map(shape => shape.y + shape.height))).toBeLessThan(1808);
  expect(shapes.some(shape => shape.x === 72 && shape.y < 150)).toBe(false);
  const artwork = blocks.filter(block => block.kind !== 'text' || !block.brand);
  expect(artwork).toHaveLength(blocks.length - brand.length);
  expect(posterSilhouette(report, 'b-front', 'zh', null).shapes).toHaveLength(artwork.length);
});

it('uses the requested script for stats and supplies the canvas language', async () => {
  const report = fixture();
  const { a } = posterSides(report);
  a.name = '月亮代表我的心';
  a.artistName = '鄧麗君';
  const credits = computePosterLayout(report, 'a-front', 'zh').blocks
    .filter(block => block.kind === 'text')
    .filter(block => [a.name, a.artistName].includes(block.text));
  expect(credits).toHaveLength(0);
  const { canvas, ctx } = mockCanvas();
  mockImages();
  await renderSharePoster(canvas, report, 'a-front', 'zh-TW');
  expect(canvas.lang).toBe('zh-TW');
  expect(ctx.fillText.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining(['分鐘', '7 月\u20032 PM']));
});

it('measures summary text before printing without requesting fonts for private credits', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  a.name = 'Étude en do ♯ 𝄞';
  b!.name = '降 E♭ 夜曲 ♮ ♫';
  b!.artistName = '髙橋𠮷野';
  const { canvas, ctx } = mockCanvas();
  mockImages();
  const measure = vi.spyOn(ctx, 'measureText');
  const load = vi.fn();
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve(), load } });
  const render = renderSharePoster(canvas, report);
  const measured = measure.mock.calls.map(([value]) => value);
  expect(measured.join(' ')).toContain('37,895');
  expect(measured.join(' ')).toContain('7 月\u20032 PM');
  expect(measured.join(' ')).not.toMatch(/Étude|降 E|髙橋/);
  expect(ctx.fillText).not.toHaveBeenCalled();
  await render;
  expect(load).not.toHaveBeenCalled();
  expect(ctx.fillText.mock.calls.flat().join(' ')).not.toMatch(/Étude|降 E|髙橋/);
});

it('waits for fonts and replaces a failed image with an unlettered sleeve', async () => {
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
  const layout = computePosterLayout(report);
  const back = layout.blocks.find(block => block.kind === 'cover' && block.tucked)!;
  expect(ctx.drawImage).toHaveBeenCalledTimes(1 + layout.blocks.filter(block => block.kind === 'album').length);
  expect(ctx.fillRect).toHaveBeenCalledWith(back.x, back.y, back.width, back.height);
  expect(ctx.fillText.mock.calls.map(([text]) => text)).not.toContain('B');
});

it('repaints a tainted canvas with exportable solid covers', async () => {
  const { canvas, ctx } = mockCanvas();
  mockImages();
  const fresh = mockCanvas();
  Object.assign(canvas, { ownerDocument: { createElement: () => fresh.canvas } });
  ctx.getImageData.mockImplementationOnce(() => { throw new DOMException('', 'SecurityError'); });
  const report = fixture();
  await renderSharePoster(canvas, report);
  expect(fresh.ctx.drawImage).not.toHaveBeenCalled();
  const layout = computePosterLayout(report, 'a-front', 'zh', fresh.ctx, new Map());
  const covers = layout.blocks.filter(block => block.kind === 'cover');
  expect(covers).toHaveLength(2);
  expect(layout.blocks.some(block => block.kind === 'album')).toBe(false);
  for (const { x, y, width, height, sleeve } of covers) {
    expect(fresh.ctx.fillRect).toHaveBeenCalledWith(x, y, width, height);
    expect(fresh.ctx.fillText.mock.calls.map(([text]) => text)).not.toContain(sleeve.side);
  }
  expect(ctx.drawImage).toHaveBeenLastCalledWith(fresh.canvas, 0, 0);
});

describe('PNG export', () => {
  const fileName = 'replay-remastered-2026-rank-01.png';
  const title = 'Replay ’26 Remastered';
  const canvas = {
    toBlob(callback: BlobCallback, type: string) {
      callback(new Blob(['sample'], { type }));
    },
  } as HTMLCanvasElement;

  const png = () => canvasToPngBlob(canvas);

  it.each(['save', 'share'] as const)('pairs a mobile %s intent with a single system response', async intent => {
    const report = vi.fn();
    vi.stubGlobal('navigator', { userAgent: 'iPhone', share: vi.fn(), canShare: () => true });
    const finish = beginExport(intent, 'color-ribbon', 'chapter', report);
    const fields = { export_id: report.mock.calls[0][0].export_id, intent, screen: 'color-ribbon', surface: 'chapter' };
    await exportPoster(intent, await png(), fileName, title, report, finish);
    finish('failed');
    expect(report.mock.calls).toEqual([
      [{ event: 'poster_intent', ...fields }],
      [{ event: 'poster_result', ...fields, outcome: 'web-share' }],
      ...(intent === 'share' ? [['poster_share']] : []),
    ]);
  });

  it('shares the selected summary on desktop and downloads chapter saves', async () => {
    vi.useFakeTimers();
    const report = vi.fn();
    const click = vi.fn();
    const share = vi.fn();
    vi.stubGlobal('navigator', { userAgent: 'Macintosh', maxTouchPoints: 0, share, canShare: () => true });
    vi.stubGlobal('document', { createElement: () => ({ click, remove: vi.fn() }), body: { appendChild: vi.fn() } });
    const blob = await png();
    expect(await exportPoster('share', blob, fileName, title, report)).toBe('web-share');
    expect(await share.mock.calls[0][0].files[0].text()).toBe(await blob.text());
    expect(await exportPoster('save', blob, fileName, title, report)).toBe('download');
    expect(share).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(report.mock.calls).toEqual([['poster_share'], ['poster_save']]);
    vi.runAllTimers();
  });

  it.each(['save', 'share'] as const)('keeps the mobile PNG available after blocked %s and respects cancellation', async intent => {
    const report = vi.fn();
    const share = vi.fn().mockRejectedValueOnce(new DOMException('', 'AbortError'))
      .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    vi.stubGlobal('navigator', { userAgent: 'iPhone', share, canShare: () => true });
    const blob = await png();
    expect(await exportPoster(intent, blob, fileName, title, report)).toBe('cancelled');
    expect(report).not.toHaveBeenCalled();
    expect(await exportPoster(intent, blob, fileName, title, report)).toBe('preview');
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ event: 'poster_export_error', stage: 'share' }));
    vi.stubGlobal('navigator', { userAgent: 'Android' });
    expect(await exportPoster(intent, blob, fileName, title, report)).toBe('preview');
    expect(report).toHaveBeenCalledOnce();
  });

  it.each([
    ['iPhone', 1, true],
    ['iPad', 5, true],
    ['Macintosh', 5, true],
    ['Android', 5, true],
    ['Macintosh', 0, false],
    ['Windows NT 10.0', 10, false],
  ])('chooses the right Save action for %s with %i touch points', (userAgent, maxTouchPoints, expected) => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
    expect(prefersPhotoSave()).toBe(expected);
  });

  it('keeps the image for a fresh tap when activation expires during rendering', async () => {
    const share = vi.fn();
    vi.stubGlobal('navigator', { share, canShare: () => true, userActivation: { isActive: false } });
    expect(await sharePosterBlob(await png(), fileName, title, 'preview')).toEqual({ method: 'preview', fileName });
    expect(share).not.toHaveBeenCalled();
  });

  it('hides the native share action when the browser only shares links or rejects file checks', () => {
    const share = vi.fn();
    const canShare = vi.fn().mockReturnValueOnce(false).mockImplementationOnce(() => { throw new Error(); }).mockReturnValue(true);
    vi.stubGlobal('navigator', { share, canShare });
    expect(canNativeShareFiles()).toBe(false);
    expect(canNativeShareFiles()).toBe(false);
    expect(canNativeShareFiles()).toBe(true);
    expect(canShare).toHaveBeenCalledWith({ files: [expect.objectContaining({ type: 'image/png' })] });
    expect(share).not.toHaveBeenCalled();
  });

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

  it('skips synchronous encoding if the stalled preview has been replaced', async () => {
    vi.useFakeTimers();
    const toDataURL = vi.fn();
    const stalled = { toBlob: vi.fn(), toDataURL };
    let current = true;
    const result = expect(canvasToPngBlob(stalled, () => current)).rejects.toThrow('stalled');
    current = false;
    await vi.advanceTimersByTimeAsync(2000);
    await result;
    expect(toDataURL).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['data:,', 'data:image/png;base64,'])('rejects an empty fallback image %s', async data => {
    vi.useFakeTimers();
    const stalled = { toBlob: vi.fn(), toDataURL: () => data };
    const result = expect(canvasToPngBlob(stalled)).rejects.toThrow('stalled');
    await vi.advanceTimersByTimeAsync(2000);
    await result;
  });

  it('distinguishes a failed fallback download from a native sharing failure without exposing the file name', async () => {
    const share = vi.fn().mockRejectedValue(new Error('sensitive message'));
    const canShare = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('navigator', { share, canShare });
    vi.stubGlobal('document', { createElement: () => { throw new Error('private file'); } });
    const details = { component: 'poster', error_kind: 'Error', error_origin: 'external-script' };
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'failed', stage: 'download', details });
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'failed', stage: 'share', details });
    expect(share).toHaveBeenCalledOnce();
  });
});

it('omits both the short-chart title and its fallback from the poster and its description', async () => {
  const report = fixture('edge-sparse');
  report.source = 'apple-music';
  report.identity.label = report.portrait.verdict.title = '《Private Single》的选曲人';
  report.portrait.sides = { a: 1, b: null, match: 'solo', sideYearGap: null };
  const { canvas, ctx } = mockCanvas(true);
  const requests = mockImages();
  const { description } = posterSilhouette(report, 'a-front', 'zh', ctx);
  expect(description).not.toMatch(/新建播放列表|Private Single|B 面/);
  await renderSharePoster(canvas, report);
  expect(requests).toContain(posterSides(report).a.artwork.url);
  expect(ctx.fillText.mock.calls.map(([value]) => value).join(' ')).not.toMatch(/新建播放列表|Private Single/);
});

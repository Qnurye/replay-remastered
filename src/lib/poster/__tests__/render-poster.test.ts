import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildReportState } from '../../analytics';
import { buildSlidePalette } from '../../color';
import { loadDemoScenario } from '../../demo/datasets';
import { LOCALE_LIST, t, type Locale } from '../../i18n';
import { listenerTitles } from '../../i18n/listener-titles';
import { APP_TITLE, POSTER_ADDRESS } from '../../season';
import type { ReplayReport } from '../../types';
import { computePosterLayout, posterSides, posterSilhouette, renderSharePoster } from '../render-poster';
import type { PosterEdition } from '../edition';
import { shelfAlbums, thumbnail } from '../albums';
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
  report.portrait.verdict.title = '什么都听';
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
      rotate: vi.fn(),
      scale: vi.fn(),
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
  it('changes the front sleeve and ink and keeps the same album shelf and track order', async () => {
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
    expect(text.filter(label => label.startsWith('#'))).toEqual(['#01', '#91']);
    expect(text).toEqual(expect.arrayContaining([
      APP_TITLE, '什么都听', '示例', '年度最常听', 'Feather', '音乐年龄代表曲', 'Looped', '2005', '2014',
      '音乐年龄', '30 岁', '作品跨度', 'replay.qnury.es/26',
    ]));
    expect(text).not.toContain('2026');
    expect(text.indexOf('年度最常听')).toBeLessThan(text.indexOf('Feather'));
    expect(text.indexOf('音乐年龄代表曲')).toBeLessThan(text.indexOf('Looped'));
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
    expect(ctx.fillRect).toHaveBeenCalledOnce();
    expect(ctx.fillRect.mock.results[0].value).toBe(palette.bg);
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
    expect(preview).toContain('#01');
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

  it.each(['local', 'apple-music'] as const)('prints %s covers without extra track text in every language', async source => {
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
      expect(printed).toContain('#91');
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
    expect(printed.includes('音乐年龄代表曲')).toBe(mode !== 'solo');
    expect(printed.includes('作品跨度')).toBe(mode !== 'solo');
    expect(printed.includes('7 年')).toBe(mode !== 'solo');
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
  expect(printed).toContain('什么都听');
  expect(printed).toContain('Replay ’26 Remastered');
  expect(printed.join('')).not.toMatch(/示例|12345|分钟|private|音乐年龄|作品跨度|×|同年/);
  expect(printed).toContain('也在循环');
});

it('names each record by what it is to the listener in every locale', () => {
  const report = fixture();
  expect(labels(report, 'en')).toEqual(expect.arrayContaining(['Most played this year', 'My listening age in a song']));
  expect(labels(report, 'ja')).toEqual(expect.arrayContaining(['今年いちばん聴いた曲', '音楽年齢を映す一曲']));
  report.portrait.sides.match = 'rank';
  expect(posterSides(report).bByAge).toBe(false);
  expect(labels(report, 'zh')).toEqual(expect.arrayContaining(['年度最常听', '也在循环']));
  expect(labels(report, 'en')).toEqual(expect.arrayContaining(['Most played this year', 'Also on repeat']));
});

it.each(LOCALE_LIST)('prints chart data without a share prompt in $value', ({ value: locale }) => {
  const report = fixture();
  report.source = 'apple-music';
  const copy = labels(report, locale);
  expect(copy).toEqual([
    APP_TITLE, listenerTitles[locale].mixed, 'A', 'B',
    '#01', t('poster.mostPlayed', undefined, locale), '2005',
    '#91', t('poster.ageSong', undefined, locale), '2014',
    t('poster.ageLabel', undefined, locale), t('poster.ageValue', { age: 30 }, locale),
    t('poster.spanLabel', undefined, locale), t('poster.spanValue', { span: 48 }, locale),
    'https://', POSTER_ADDRESS,
  ]);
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
    expect(ctx.fillRect.mock.calls).toEqual([[0, 0, layout.width, layout.height]]);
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

it.each(editions)('matches age and span typography in %s', edition => {
  const report = editionFixture(edition);
  const { portrait } = report;
  portrait.age.listeningAge = 208;
  portrait.age.effectiveYears = { 1: { year: 1726, source: 'composition' } };
  const { ctx } = mockCanvas();
  for (const source of ['demo', 'apple-music'] as const) {
    report.source = source;
    for (const { value: locale } of LOCALE_LIST) {
      const layout = computePosterLayout(report, 'a-front', locale, ctx);
      expect(layout.edition).toBe(edition);
      const texts = layout.blocks.filter(block => block.kind === 'text');
      const age = texts.find(block => block.text === t('poster.ageValue', { age: 208 }, locale))!;
      const span = texts.find(block => block.text === t('poster.spanValue', { span: 300 }, locale))!;
      expect(span.style).toEqual(age.style);
      expect(span.style.family).toBeTruthy();
      expect(span.style.minSize).toBe(38);
      expect(span.y).toBe(age.y);
      expect(span.x - age.x - age.width).toBeGreaterThanOrEqual(16);
      expect(span.fittedSize).toBe(age.fittedSize);
      for (const block of [age, span]) {
        ctx.font = `${block.fittedSize}px ${block.style.family}`;
        expect(ctx.measureText(block.text).width).toBeLessThanOrEqual(block.width);
      }
    }
  }
});

it.each(LOCALE_LIST)('aligns same-year spans and reclaims the empty age column in $value', ({ value: locale }) => {
  const report = fixture();
  report.source = 'apple-music';
  report.portrait.repertoire = 'recent-pop';
  report.portrait.age.effectiveYears = {};
  report.portrait.tracks.forEach(track => track.releaseYear = 2026);
  const { ctx } = mockCanvas();
  const stats = () => computePosterLayout(report, 'a-front', locale, ctx).blocks.filter(block => block.kind === 'text');
  const blocks = stats();
  const age = blocks.find(block => block.text === t('poster.ageValue', { age: 30 }, locale))!;
  const sameYear = t('poster.sameYear', { year: 2026 }, locale);
  const span = blocks.find(block => block.text === sameYear)!;
  expect(span.style).toEqual({ ...age.style, minSize: 32 });
  expect(span.y).toBe(age.y);
  ctx.font = `${span.fittedSize}px ${span.style.family}`;
  expect(ctx.measureText(span.text).width).toBeLessThanOrEqual(span.width);
  report.portrait.age.listeningAge = null;
  const standalone = stats().find(block => block.text === sameYear)!;
  expect(standalone.x).toBe(age.x);
  expect(standalone.width).toBe(span.width + 310);
});

it('paints the programme ranks and years with the regular display serif', async () => {
  const report = editionFixture('programme');
  const { canvas, ctx } = mockCanvas();
  const numericRuns = new Map<string, string>();
  ctx.fillText.mockImplementation((value: string) => {
    if (/^(#\d+|\d{4})$/.test(value)) numericRuns.set(value, ctx.font);
  });
  mockImages();
  await renderSharePoster(canvas, report, 'a-front', 'zh');
  expect([...numericRuns.keys()]).toEqual(['#01', '2005', '#91', '2014']);
  for (const font of numericRuns.values()) expect(font).toMatch(/^\d+px Ogg, "Instrument Serif"/);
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
    '1741', '1824', '音乐年龄', '208 岁', '作品跨度', '285 年',
  ]));
  expect(printed.join('')).not.toMatch(/×|发行年/);

  const englishPrinted = labels(report, 'en');
  expect(englishPrinted).toEqual(expect.arrayContaining([
    '1741', '1824', 'Listening Age', '208 yrs', 'Era Span', '285 yrs',
  ]));

  report.portrait.tracks.forEach(track => track.releaseYear = 0);
  report.portrait.age.effectiveYears = {
    1: { year: 1741, source: 'composition' },
    91: { year: 1741, source: 'composition' },
  };
  expect(labels(report)).toEqual(expect.arrayContaining(['作品跨度', '同年 1741']));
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

it('wraps long CJK titles in full and clips only titles too long for three lines without splitting graphemes', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const symbols = '\u{1F469}\u200D\u{1F3A4}\u{1F3FD}\uFE0F\u{1F1EF}\u{1F1F5}1\uFE0F\u20E3';
  report.portrait.verdict.title = symbols + '什么都听';
  a.artistName = '乐队42' + symbols;
  a.name = symbols + '夜曲'.repeat(50);
  b!.name = 'e\u0301'.repeat(400) + symbols;
  const { canvas, ctx } = mockCanvas();
  mockImages();
  const fonts: string[] = [];
  const fillText = ctx.fillText.getMockImplementation();
  ctx.fillText.mockImplementation((...args: Parameters<CanvasRenderingContext2D['fillText']>) => {
    fonts.push(ctx.font);
    return fillText?.(...args);
  });
  const { clippedText } = await renderSharePoster(canvas, report);
  expect(clippedText).toEqual(['e\u0301'.repeat(400)]);
  const printed = ctx.fillText.mock.calls.map(([value]) => value);
  expect(printed).toContain('乐队42');
  expect(printed).toContain('什么都听');
  expect(printed.join('')).not.toMatch(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0F\u20E3]/u);
  const titles = ctx.fillText.mock.calls.flatMap(([value, x, y, width], index) =>
    /^[夜曲e]/u.test(value) ? [{ value, x, y, width: width!, font: fonts[index] }] : []);
  const cjk = titles.filter(title => title.value.startsWith('夜'));
  const latin = titles.filter(title => title.value.startsWith('e'));
  expect(cjk.map(title => title.value).join('')).toBe('夜曲'.repeat(50));
  expect(cjk).toHaveLength(2);
  expect(cjk.every(title => title.font.startsWith('30px'))).toBe(true);
  expect(latin).toHaveLength(3);
  expect(latin.every(title => title.font.startsWith('26px'))).toBe(true);
  expect(latin.slice(0, 2).every(title => /^(e\u0301)+$/u.test(title.value))).toBe(true);
  expect(latin[2].value).toMatch(/^(e\u0301)+…$/u);
  for (const { value, x, width, font } of titles) {
    ctx.font = font;
    expect(ctx.measureText(value).width).toBeLessThanOrEqual(width);
    expect(x + width).toBeLessThanOrEqual(824);
  }
  const artist = ctx.fillText.mock.calls.find(([value]) => value === '乐队42')!;
  expect(artist[2]).toBeGreaterThan(cjk[1].y + 34 / 2);
  const age = ctx.fillText.mock.calls.find(([value]) => value === '音乐年龄')!;
  expect(latin.at(-1)!.y + 26).toBeLessThan(age[2]);
});

it('wraps long artist credits before shrinking them and never offers private text as overflow', async () => {
  const report = fixture();
  const { a, b } = posterSides(report);
  const artist = '交响乐团'.repeat(18);
  a.artistName = artist;
  b!.artistName = 'another'.repeat(100);
  const { canvas, ctx } = mockCanvas(true);
  expect((await renderSharePoster(canvas, report)).clippedText).toEqual([b!.artistName]);
  const credits = ctx.fillText.mock.calls.map(([value]) => value).filter(value => artist.includes(value));
  expect(credits).toHaveLength(2);
  expect(credits.join('')).toBe(artist);
  report.source = 'apple-music';
  ctx.fillText.mockClear();
  expect((await renderSharePoster(canvas, report)).clippedText).toEqual([]);
  expect(ctx.fillText.mock.calls.flat().join('')).not.toMatch(/交响乐团|another/);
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
  const caption = shapes.find(shape => shape.y > 1244 && shape.y < 1280 && shape.x === 172)!;
  ctx.font = '500 26px sans-serif';
  expect(caption.width).toBe(ctx.measureText('年度最常听').width);
  expect(Math.max(...shapes.map(shape => shape.y + shape.height))).toBeLessThan(1808);
  expect(shapes.some(shape => shape.x === 72 && shape.y < 150)).toBe(false);
  const artwork = blocks.filter(block => block.kind !== 'text' || !block.brand);
  expect(artwork).toHaveLength(blocks.length - brand.length);
  expect(posterSilhouette(report, 'b-front', 'zh', null).shapes).toHaveLength(artwork.length);
});

it('prints Traditional song credits in their own script and supplies the canvas language', async () => {
  const report = fixture();
  const { a } = posterSides(report);
  a.name = '月亮代表我的心';
  a.artistName = '鄧麗君';
  const credits = computePosterLayout(report, 'a-front', 'zh').blocks
    .filter(block => block.kind === 'text')
    .filter(block => [a.name, a.artistName].includes(block.text));
  expect(credits).toHaveLength(2);
  for (const credit of credits) expect(credit.style.family).toContain('PingFang TC');
  const { canvas, ctx } = mockCanvas();
  mockImages();
  await renderSharePoster(canvas, report, 'a-front', 'zh-TW');
  expect(canvas.lang).toBe('zh-TW');
  expect(ctx.fillText.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining([a.name, a.artistName]));
});

it('measures the scripts on both sides before printing and preserves musical notation', async () => {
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
  expect(measured.some(value => value.includes(a.name) && value.includes(b!.name))).toBe(true);
  expect(measured.join(' ')).toContain(b!.artistName);
  expect(ctx.fillText).not.toHaveBeenCalled();
  await render;
  expect(load).not.toHaveBeenCalled();
  expect(ctx.fillText.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining([a.name, b!.name, b!.artistName]));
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
  const layout = computePosterLayout(report);
  const back = layout.blocks.find(block => block.kind === 'cover' && block.tucked)!;
  expect(ctx.drawImage).toHaveBeenCalledTimes(1 + layout.blocks.filter(block => block.kind === 'album').length);
  expect(ctx.fillText).toHaveBeenCalledWith('#91', back.x + back.width / 2, back.y + back.height / 2, back.width);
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
  for (const { x, y, width, sleeve } of covers) {
    const rank = '#' + String(sleeve.rank).padStart(2, '0');
    expect(fresh.ctx.fillText).toHaveBeenCalledWith(rank, x + width / 2, y + width / 2, width);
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

  it('distinguishes a failed fallback download from a native sharing failure without exposing the file name', async () => {
    const share = vi.fn().mockRejectedValue(new Error('sensitive message'));
    const canShare = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal('navigator', { share, canShare });
    vi.stubGlobal('document', { createElement: () => { throw new Error('private file'); } });
    const details = { component: 'poster', error_kind: 'Error' };
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'failed', stage: 'download', details });
    expect(await sharePosterBlob(await png(), fileName, title)).toEqual({ method: 'failed', stage: 'share', details });
    expect(share).toHaveBeenCalledOnce();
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
  expect(description).toContain('我的年度唱片');
  expect(description).not.toMatch(/Private Single|B 面/);
  await renderSharePoster(canvas, report);
  expect(requests).toContain(posterSides(report).a.artwork.url);
  expect(ctx.fillText.mock.calls.map(([value]) => value)).toContain('我的年度唱片');
});

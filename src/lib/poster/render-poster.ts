import { getLocale, t, type Locale } from '../i18n';
import { buildSlidePalette } from '../color';
import type { PosterVariant, RankedSong, ReplayReport, ResolvedArtwork, SlidePalette } from '../types';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

const display = '"Ogg", "Instrument Serif", "YanSong", "Songti SC", "Noto Serif SC", Georgia, serif';
const body = '"Inter", "YouHei", "Noto Sans SC", sans-serif';
const mono = '"IBM Plex Mono", "IBM Plex Sans", monospace';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

type PosterBlock = Box & (
  | { kind: 'text'; text: string; font: string; color: string; lines: number; align: CanvasTextAlign }
  | { kind: 'cover'; artwork: ResolvedArtwork; rank: number; tucked: boolean }
  | { kind: 'spectrum'; colors: string[] }
  | { kind: 'rule' | 'frame' }
);

interface PosterLayout {
  width: number;
  height: number;
  palette: SlidePalette;
  blocks: PosterBlock[];
}

export function posterText(value: string) {
  return value
    .replace(/[0-9#*]\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\u200D\uFE0E\uFE0F\u20E3\u{E0020}-\u{E007F}]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function posterSides(report: ReplayReport) {
  const { tracks, sides } = report.portrait;
  const a = tracks.find(track => track.rank === sides.a) ?? report.topSong;
  const b = tracks.find(track => track.rank === sides.b);
  return { a, b, canFlip: !!b && a.artwork.url !== b.artwork.url };
}

function rankLabel(rank: number) {
  return '#' + String(rank).padStart(2, '0');
}

function resolveTrackYear(report: ReplayReport, song: RankedSong): number | null {
  const effective = report.portrait.age.effectiveYears[song.rank]?.year;
  if (typeof effective === 'number' && effective > 0 && effective <= report.year) return effective;
  return song.releaseYear > 1900 && song.releaseYear <= report.year ? song.releaseYear : null;
}

function resolveYearSpan(report: ReplayReport, a: RankedSong, b: RankedSong | undefined) {
  const { tracks, split } = report.portrait;
  const dated = new Map<number, number>();
  const record = (song: RankedSong | undefined) => {
    if (!song || dated.has(song.rank)) return;
    const year = resolveTrackYear(report, song);
    if (year !== null) dated.set(song.rank, year);
  };
  if (split.oldestRank !== null) record(tracks.find(track => track.rank === split.oldestRank));
  if (split.newestRank !== null) record(tracks.find(track => track.rank === split.newestRank));
  record(a);
  record(b);
  for (const song of tracks) record(song);
  if (dated.size < 2) return null;
  const years = Array.from(dated.values());
  const from = Math.min(...years);
  const to = Math.max(...years);
  return { from, to, span: to - from };
}

export function computePosterLayout(report: ReplayReport, variant: PosterVariant = 'a-front', requestedLocale?: Locale): PosterLayout {
  const locale = requestedLocale ?? getLocale();
  const demoTag = t('poster.demoTag', undefined, locale);
  const blocks: PosterBlock[] = [];
  const { a, b, canFlip } = posterSides(report);
  const [front, back] = canFlip && b && variant === 'b-front' ? [b, a] : [a, b];
  const palette = buildSlidePalette(front.artwork);
  const { textPrimary, textSecondary } = palette;
  const { age, verdict } = report.portrait;
  const demo = report.source === 'demo';
  const left = 72;
  const width = 856;

  function text(
    value: string,
    x: number,
    y: number,
    boxWidth: number,
    size: number,
    family = body,
    color = textPrimary,
    align: CanvasTextAlign = 'left',
    lines = 1,
    weight = '',
  ) {
    const prefix = weight ? `${weight} ` : '';
    blocks.push({
      kind: 'text',
      text: posterText(value),
      x,
      y,
      width: boxWidth,
      height: Math.ceil(size * 1.2) * lines,
      font: `${prefix}${size}px ${family}`,
      color,
      align,
      lines,
    });
  }

  function rule(y: number, x = left, ruleWidth = width, ruleHeight = 1) {
    blocks.push({ kind: 'rule', x, y, width: ruleWidth, height: ruleHeight });
  }

  function cover(song: RankedSong, x: number, y: number, size: number, tucked: boolean) {
    blocks.push({ kind: 'cover', artwork: song.artwork, rank: song.rank, x, y, width: size, height: size, tucked });
  }

  blocks.push({
    kind: 'spectrum',
    colors: report.colorRibbon.map(stop => stop.hex),
    x: 960,
    y: 72,
    width: 48,
    height: 1776,
  });

  text(String(report.year), left, 80, 240, 44, mono, textPrimary, 'left', 1, '600');
  if (demo) {
    blocks.push({ kind: 'frame', x: 812, y: 82, width: 116, height: 48 });
    text(demoTag, 812, 88, 116, 28, body, textSecondary, 'center');
  } else {
    text('REPLAY, REWRITTEN', 428, 92, 500, 24, mono, textSecondary, 'right');
  }

  rule(144);

  const latinTitle = locale === 'en' || locale === 'fr' || locale === 'es';
  text(posterText(verdict.title) || report.identity.label, left, 176, width, latinTitle ? 68 : 92, display);

  cover(front, 72, 340, 740, false);
  if (canFlip && back) cover(back, 604, 824, 324, true);

  function track(song: RankedSong, side: 'A' | 'B', y: number) {
    rule(y);
    text(side, left, y + 20, 112, 76, display);
    text(rankLabel(song.rank), left, y + 120, 112, 28, mono, textSecondary);
    const trackYear = resolveTrackYear(report, song);
    const detailWidth = trackYear !== null ? 580 : 724;
    text(song.name, 204, y + 16, detailWidth, 42, body, textPrimary, 'left', 2);
    text(song.artistName, 204, y + 122, detailWidth, 28, body, textSecondary);
    if (trackYear !== null) {
      text(String(trackYear), 800, y + 24, 128, 34, mono, textSecondary, 'right');
    }
  }

  track(a, 'A', 1188);
  if (b) track(b, 'B', 1380);

  const ageStat = age.listeningAge !== null
    ? {
      label: t('poster.ageLabel', undefined, locale),
      value: t('poster.ageValue', { age: age.listeningAge }, locale),
    }
    : null;
  const spanRange = resolveYearSpan(report, a, b);
  const spanStat = spanRange !== null
    ? {
      label: t('poster.spanLabel', undefined, locale),
      value: spanRange.span === 0
        ? t('poster.sameYear', { year: spanRange.from }, locale)
        : t('poster.spanValue', { from: spanRange.from, to: spanRange.to, span: spanRange.span }, locale),
    }
    : null;

  if (ageStat || spanStat) {
    rule(1584);
    if (ageStat && spanStat) {
      text(ageStat.label, left, 1612, 320, 24, body, textSecondary);
      text(ageStat.value, left, 1650, 320, 56, display, textPrimary, 'left', 1, '600');
      rule(1616, 416, 1, 102);
      text(spanStat.label, 444, 1612, 484, 24, body, textSecondary);
      text(spanStat.value, 444, 1662, 484, 38, body, textPrimary, 'left', 1, '600');
    } else if (ageStat) {
      text(ageStat.label, left, 1612, width, 24, body, textSecondary);
      text(ageStat.value, left, 1650, width, 56, display, textPrimary, 'left', 1, '600');
    } else if (spanStat) {
      text(spanStat.label, left, 1612, width, 24, body, textSecondary);
      text(spanStat.value, left, 1662, width, 38, body, textPrimary, 'left', 1, '600');
    }
  }

  rule(1776);
  const footer = demo && locale === 'zh' && requestedLocale === undefined
    ? 'Replay, Rewritten · 与 Apple 无关 · 示例'
    : ['Replay, Rewritten', report.year, demo && demoTag].filter(Boolean).join('  ');
  blocks.push({
    kind: 'text',
    text: footer,
    x: left,
    y: 1808,
    width,
    height: 34,
    font: `26px ${body}`,
    color: textSecondary,
    align: 'left',
    lines: 1,
  });
  return { width: POSTER_WIDTH, height: POSTER_HEIGHT, palette, blocks };
}

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function fitLines(ctx: CanvasRenderingContext2D, value: string, width: number, limit: number) {
  const fits = (text: string) => ctx.measureText(text).width <= width;
  if (fits(value)) return [value];
  const characters = Array.from(graphemes.segment(value), item => item.segment);
  const lines: string[] = [];
  while (lines.length < limit) {
    const last = lines.length === limit - 1;
    const suffix = last ? '…' : '';
    let low = 0;
    let high = characters.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (fits(characters.slice(0, middle).join('') + suffix)) low = middle;
      else high = middle - 1;
    }
    if (!last) {
      const space = characters.lastIndexOf(' ', low);
      if (space > low / 2) low = space;
    }
    lines.push(characters.splice(0, low).join('').trimEnd() + suffix);
    if (last) break;
    while (characters[0] === ' ') characters.shift();
    const rest = characters.join('');
    if (fits(rest)) {
      lines.push(rest);
      break;
    }
  }
  return lines;
}

function loadCover(url: string): Promise<HTMLImageElement | null> {
  if (!url || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise<HTMLImageElement | null>(resolve => {
    const image = new Image();
    function finish(result: HTMLImageElement | null) {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      resolve(result);
    }
    const timer = setTimeout(() => finish(null), 8000);
    image.crossOrigin = 'anonymous';
    image.onload = () => finish(image);
    image.onerror = () => finish(null);
    image.src = url;
  }).catch(() => null);
}

async function loadFonts(blocks: PosterBlock[]) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fonts = document.fonts;
  const seen = new Set<string>();
  const loads: Promise<FontFace[]>[] = [];
  if (typeof fonts.load === 'function') {
    for (const block of blocks) {
      if (block.kind !== 'text' || seen.has(block.font)) continue;
      seen.add(block.font);
      loads.push(fonts.load(block.font, block.text));
    }
  }
  if (loads.length) await Promise.allSettled(loads);
  await fonts.ready;
}

function resetCanvas(canvas: HTMLCanvasElement, layout: PosterLayout) {
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  return ctx;
}

function hasPathApi(ctx: CanvasRenderingContext2D) {
  return typeof ctx.save === 'function'
    && typeof ctx.restore === 'function'
    && typeof ctx.beginPath === 'function'
    && typeof ctx.clip === 'function'
    && typeof ctx.fill === 'function'
    && typeof ctx.stroke === 'function';
}

function traceRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }
}

function paintPoster(canvas: HTMLCanvasElement, layout: PosterLayout, images: Map<number, HTMLImageElement | null>) {
  const ctx = resetCanvas(canvas, layout);
  const { palette } = layout;
  const rich = hasPathApi(ctx);
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2;

  for (const block of layout.blocks) {
    const { x, y, width, height } = block;
    switch (block.kind) {
      case 'text': {
        ctx.font = block.font;
        ctx.fillStyle = block.color;
        ctx.textAlign = block.align;
        const anchor = block.align === 'right' ? x + width : block.align === 'center' ? x + width / 2 : x;
        const lines = fitLines(ctx, block.text, width, block.lines);
        const step = height / block.lines;
        lines.forEach((line, index) => {
          ctx.fillText(line, anchor, y + height / 2 + (index - (lines.length - 1) / 2) * step, width);
        });
        break;
      }
      case 'rule':
        ctx.fillStyle = palette.border;
        ctx.fillRect(x, y, width, height);
        break;
      case 'frame':
        ctx.strokeStyle = palette.textSecondary;
        if (rich) {
          ctx.save();
          ctx.lineWidth = 1.5;
          traceRoundedRect(ctx, x + 1, y + 1, width - 2, height - 2, 12);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
        }
        break;
      case 'cover': {
        const radius = 16;
        if (rich) {
          const pad = block.tucked ? 8 : 0;
          const frameRadius = block.tucked ? radius + 6 : radius;
          const drawShadow = (blur: number, offsetY: number, alpha: number) => {
            ctx.save();
            ctx.shadowBlur = blur;
            ctx.shadowOffsetX = 0;
            ctx.shadowOffsetY = offsetY;
            ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
            ctx.fillStyle = palette.bg;
            traceRoundedRect(ctx, x - pad, y - pad, width + pad * 2, height + pad * 2, frameRadius);
            ctx.fill();
            ctx.restore();
          };
          drawShadow(block.tucked ? 34 : 42, block.tucked ? 14 : 18, palette.isDark ? 0.36 : 0.2);
          drawShadow(block.tucked ? 12 : 14, block.tucked ? 4 : 6, palette.isDark ? 0.24 : 0.12);
          ctx.save();
          traceRoundedRect(ctx, x, y, width, height, radius);
          ctx.clip();
        } else if (block.tucked) {
          ctx.shadowBlur = 20;
          ctx.shadowOffsetY = 6;
          ctx.shadowColor = 'rgba(0,0,0,0.25)';
          ctx.fillStyle = palette.bg;
          ctx.fillRect(x - 8, y - 8, width + 16, height + 16);
          ctx.shadowColor = 'transparent';
        }
        const image = images.get(block.rank);
        if (image) {
          ctx.drawImage(image, x, y, width, height);
        } else {
          const fallback = buildSlidePalette(block.artwork);
          ctx.fillStyle = fallback.sourceBg;
          ctx.fillRect(x, y, width, height);
          ctx.font = `${Math.round(width * 0.36)}px ${display}`;
          ctx.fillStyle = fallback.isDark ? '#ffffff' : '#000000';
          ctx.textAlign = 'center';
          ctx.fillText(rankLabel(block.rank), x + width / 2, y + height / 2, width);
        }
        if (rich) {
          ctx.restore();
          ctx.save();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = palette.border;
          traceRoundedRect(ctx, x + 0.75, y + 0.75, width - 1.5, height - 1.5, radius);
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.strokeStyle = palette.border;
          ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
        }
        break;
      }
      case 'spectrum': {
        const step = height / Math.max(1, block.colors.length);
        if (rich) {
          ctx.save();
          traceRoundedRect(ctx, x, y, width, height, width / 2);
          ctx.clip();
        }
        block.colors.forEach((color, index) => {
          const start = Math.round(index * step);
          ctx.fillStyle = color;
          ctx.fillRect(x, y + start, width, Math.round((index + 1) * step) - start);
        });
        if (rich) {
          ctx.restore();
          ctx.save();
          ctx.lineWidth = 1;
          ctx.strokeStyle = palette.border;
          traceRoundedRect(ctx, x + 0.5, y + 0.5, width - 1, height - 1, width / 2);
          ctx.stroke();
          ctx.restore();
        }
        break;
      }
    }
  }
  return ctx;
}

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  locale: Locale = getLocale(),
): Promise<void> {
  const layout = computePosterLayout(report, variant, locale);
  const covers = layout.blocks.filter(block => block.kind === 'cover');
  const [entries] = await Promise.all([
    Promise.all(covers.map(async block => [block.rank, await loadCover(block.artwork.url)] as const)),
    loadFonts(layout.blocks),
  ]);
  const freshCanvas = () => canvas.ownerDocument?.createElement('canvas') ?? canvas;
  let surface = entries.some(([, image]) => !image) ? freshCanvas() : canvas;
  try {
    const ctx = paintPoster(surface, layout, new Map(entries));
    ctx.getImageData?.(0, 0, 1, 1);
  } catch {
    surface = freshCanvas();
    paintPoster(surface, layout, new Map());
  }
  if (surface !== canvas) resetCanvas(canvas, layout).drawImage(surface, 0, 0);
}

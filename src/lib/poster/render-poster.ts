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

  function text(value: string, x: number, y: number, width: number, size: number,
    family = body, color = textPrimary, align: CanvasTextAlign = 'left', lines = 1) {
    blocks.push({
      kind: 'text', text: posterText(value), x, y, width, height: Math.ceil(size * 1.2) * lines,
      font: `${size}px ${family}`, color, align, lines,
    });
  }

  function rule(y: number) {
    blocks.push({ kind: 'rule', x: left, y, width, height: 2 });
  }

  function cover(song: RankedSong, x: number, y: number, size: number, tucked: boolean) {
    blocks.push({ kind: 'cover', artwork: song.artwork, rank: song.rank, x, y, width: size, height: size, tucked });
  }

  blocks.push({
    kind: 'spectrum', colors: report.colorRibbon.map(stop => stop.hex),
    x: 960, y: 72, width: 48, height: 1788,
  });
  text(String(report.year), left, 96, 240, 42, mono);
  if (demo) {
    blocks.push({ kind: 'frame', x: 820, y: 96, width: 108, height: 52 });
    text(demoTag, 820, 104, 108, 30, body, textSecondary, 'center');
  }
  text(posterText(verdict.title) || report.identity.label, left, 184, width, locale === 'en' ? 74 : 100, display);

  cover(front, 72, 360, 760, false);
  if (canFlip && back) cover(back, 616, 832, 324, true);

  function track(song: RankedSong, side: 'A' | 'B', y: number) {
    rule(y);
    text(side, left, y + 14, 132, 84, display);
    text(rankLabel(song.rank), left, y + 121, 132, 34, mono, textSecondary);
    text(song.name, 232, y + 6, 696, 50, body, textPrimary, 'left', 2);
    text(song.artistName, 232, y + 128, 696, 32, body, textSecondary);
  }

  track(a, 'A', 1190);
  if (b) track(b, 'B', 1380);

  const metrics: string[] = [];
  if (age.listeningAge !== null) metrics.push(t('poster.age', { age: age.listeningAge }, locale));
  const yearOf = (song: RankedSong) => age.effectiveYears[song.rank]?.year
    ?? (song.releaseYear > 1900 && song.releaseYear <= report.year ? song.releaseYear : null);
  const yearA = yearOf(a);
  const yearB = b ? yearOf(b) : null;
  if (yearA !== null && yearB !== null) metrics.push(yearA === yearB ? t('poster.sameYear', { year: yearA }, locale) : `${yearA} × ${yearB}`);
  if (metrics.length) {
    rule(1600);
    text(metrics[0], left, 1644, metrics.length === 1 ? width : 480, 40);
    if (metrics[1]) text(metrics[1], 560, 1644, 368, 40, body, textPrimary, 'right');
  }

  rule(1790);
  const footer = demo && locale === 'zh' && requestedLocale === undefined
    ? 'Replay, Rewritten · 与 Apple 无关 · 示例'
    : ['Replay, Rewritten', report.year, demo && demoTag].filter(Boolean).join('  ');
  blocks.push({
    kind: 'text', text: footer, x: left, y: 1816, width, height: 36,
    font: `30px ${body}`, color: textSecondary, align: 'left', lines: 1,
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

function paintPoster(canvas: HTMLCanvasElement, layout: PosterLayout, images: Map<number, HTMLImageElement | null>) {
  const ctx = resetCanvas(canvas, layout);
  const { palette } = layout;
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
        ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
        break;
      case 'cover': {
        if (block.tucked) {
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
        ctx.strokeStyle = palette.border;
        ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
        break;
      }
      case 'spectrum': {
        const step = height / Math.max(1, block.colors.length);
        block.colors.forEach((color, index) => {
          const start = Math.round(index * step);
          ctx.fillStyle = color;
          ctx.fillRect(x, y + start, width, Math.round((index + 1) * step) - start);
        });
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

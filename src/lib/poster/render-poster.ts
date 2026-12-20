import { getLocale, t, type Locale } from '../i18n';
import { listenerTitles } from '../i18n/listener-titles';
import { buildSlidePalette } from '../color';
import { reportCoverage } from '../coverage';
import { printSleeve, rankLabel, type Sleeve } from '../pressing';
import { POSTER_ADDRESS } from '../season';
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

interface TextStyle {
  size: number;
  minSize: number;
  family: string;
  weight: string;
}

type PosterBlock = Box & (
  | { kind: 'text'; text: string; style: TextStyle; color: string; align: CanvasTextAlign }
  | { kind: 'cover'; artwork: ResolvedArtwork; rank: number; tucked: boolean }
  | { kind: 'sleeve'; sleeve: Sleeve; tucked: boolean }
  | { kind: 'spectrum'; colors: string[] }
  | { kind: 'rule' | 'frame' }
);

type TextBlock = Extract<PosterBlock, { kind: 'text' }>;

interface PosterLayout {
  width: number;
  height: number;
  palette: SlidePalette;
  blocks: PosterBlock[];
}

export interface PosterShape extends Box {
  radius: number;
  cutout?: boolean;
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
  const bByAge = !!b && sides.match !== 'rank' && report.portrait.age.listeningAge !== null;
  return { a, b, bByAge, canFlip: !!b && (report.source !== 'demo' || a.artwork.url !== b.artwork.url) };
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

export function computePosterLayout(
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  requestedLocale?: Locale,
  measure: CanvasRenderingContext2D | null = null,
): PosterLayout {
  const locale = requestedLocale ?? getLocale();
  const demoTag = t('poster.demoTag', undefined, locale);
  const blocks: PosterBlock[] = [];
  const { a, b, bByAge, canFlip } = posterSides(report);
  const [front, back] = canFlip && b && variant === 'b-front' ? [b, a] : [a, b];
  const palette = buildSlidePalette(front.artwork);
  const { textPrimary, textSecondary } = palette;
  const { age, verdict } = report.portrait;
  const demo = report.source === 'demo';
  const colors = report.colorRibbon.map(stop => stop.hex);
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
    minSize = size,
  ) {
    const block: TextBlock = {
      kind: 'text',
      text: posterText(value),
      x,
      y,
      width: boxWidth,
      height: Math.ceil(size * 1.2) * lines,
      style: { size, minSize, family, weight },
      color,
      align,
    };
    blocks.push(block);
    return block;
  }

  function rule(y: number, x = left, ruleWidth = width, ruleHeight = 1) {
    blocks.push({ kind: 'rule', x, y, width: ruleWidth, height: ruleHeight });
  }

  function cover(song: RankedSong, x: number, y: number, size: number, tucked: boolean) {
    const box = { x, y, width: size, height: size, tucked };
    if (demo) {
      blocks.push({ kind: 'cover', artwork: song.artwork, rank: song.rank, ...box });
    } else {
      const sleeve: Sleeve = {
        year: report.year, rank: song.rank, side: song === a ? 'A' : 'B',
        colors, label: buildSlidePalette(song.artwork).sourceBg,
      };
      blocks.push({ kind: 'sleeve', sleeve, ...box });
    }
  }

  blocks.push({
    kind: 'spectrum',
    colors,
    x: 960,
    y: 72,
    width: 48,
    height: 1776,
  });

  text(String(report.year), left, 80, 120, 44, mono, textPrimary, 'left', 1, '600');
  text(reportCoverage(report, locale).imprint, 214, 87, demo ? 285 : 427, 31, body, textPrimary, 'left', 1, '500', 21);
  if (demo) {
    text('REPLAY, REWRITTEN', 512, 92, 270, 24, mono, textSecondary, 'right');
    blocks.push({ kind: 'frame', x: 812, y: 82, width: 116, height: 48 });
    text(demoTag, 812, 88, 116, 28, body, textSecondary, 'center');
  } else {
    text('REPLAY, REWRITTEN', 658, 92, 270, 24, mono, textSecondary, 'right');
  }

  rule(144);

  const title = verdict.archetypeKey
    ? listenerTitles[locale][verdict.archetypeKey]
    : demo ? posterText(verdict.title) || report.identity.label : t('poster.personalTitle', undefined, locale);
  text(title, left, 176, width, /[a-zA-Z]/.test(title) ? 80 : 92, display, textPrimary, 'left', 1, '', 50);

  cover(front, 72, 340, 740, false);
  if (canFlip && back) cover(back, 604, 824, 324, true);

  function track(song: RankedSong, role: string, y: number) {
    rule(y);
    const trackYear = resolveTrackYear(report, song);
    text(role, left, y + 18, trackYear !== null ? 700 : width, 26, body, textSecondary, 'left', 1, '500');
    if (trackYear !== null) {
      text(String(trackYear), 800, y + 16, 128, 30, mono, textSecondary, 'right');
    }
    const title = text(song.name, left, y + 56, width, 42, body, textPrimary, 'left', 2, '', 28);
    if (measure) {
      const { lines, leading } = setText(measure, title);
      title.height = lines.length * leading;
    }
    const artist = text(song.artistName, left, title.y + title.height + 4, width, 28, body, textSecondary, 'left', 2, '', 22);
    artist.height = Math.min(artist.height, y + 204 - artist.y);
    if (measure) {
      const { lines, leading } = setText(measure, artist);
      artist.height = lines.length * leading;
    }
  }

  const first = t('poster.mostPlayed', undefined, locale);
  const second = t(bByAge ? 'poster.ageSong' : 'poster.alsoPlayed', undefined, locale);
  if (demo) {
    track(a, first, 1180);
    if (b) track(b, second, 1392);
  } else {
    function rankRow(song: RankedSong, role: string, y: number) {
      rule(y);
      text(rankLabel(song.rank), left, y + 33, 125, 38, mono, textPrimary, 'left', 1, '500');
      text(role, 222, y + 35, 556, 36, body, textPrimary, 'left', 1, '', 26);
      const year = resolveTrackYear(report, song);
      if (year) text(String(year), 800, y + 35, 128, 36, mono, textSecondary, 'right');
    }
    const question = b ? t('poster.guess', { rank: b.rank }, locale) : t('poster.guessSolo', undefined, locale);
    text(question, left, 1174, width, 64, display, textPrimary, 'left', 2, '', 36);
    rankRow(a, first, b ? 1340 : 1410);
    if (b) rankRow(b, second, 1470);
  }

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
    rule(1604);
    if (ageStat && spanStat) {
      text(ageStat.label, left, 1630, 320, 24, body, textSecondary);
      text(ageStat.value, left, 1666, 320, 56, display, textPrimary, 'left', 1, '600');
      rule(1634, 416, 1, 100);
      text(spanStat.label, 444, 1630, 484, 24, body, textSecondary);
      text(spanStat.value, 444, 1678, 484, 38, body, textPrimary, 'left', 1, '600', 30);
    } else if (ageStat) {
      text(ageStat.label, left, 1630, width, 24, body, textSecondary);
      text(ageStat.value, left, 1666, width, 56, display, textPrimary, 'left', 1, '600');
    } else if (spanStat) {
      text(spanStat.label, left, 1630, width, 24, body, textSecondary);
      text(spanStat.value, left, 1678, width, 38, body, textPrimary, 'left', 1, '600');
    }
  }

  rule(1776);
  text(POSTER_ADDRESS, left, 1792, 524, 48, mono, textPrimary, 'left', 1, '500', 42);
  text(t('poster.independent', undefined, locale), 614, 1803, 314, 30, body, textSecondary, 'right', 1, '', 20);
  return { width: POSTER_WIDTH, height: POSTER_HEIGHT, palette, blocks };
}

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function fitLines(ctx: CanvasRenderingContext2D, value: string, width: number, limit: number) {
  const fits = (text: string) => ctx.measureText(text).width <= width;
  if (fits(value)) return { lines: [value], clipped: false };
  const boundary = value.search(/[。！？]|[.!?](?= )/u) + 1;
  if (limit > 1 && boundary > 0) {
    const sentences = [value.slice(0, boundary), value.slice(boundary).trimStart()];
    if (sentences.every(fits)) return { lines: sentences, clipped: false };
  }
  const characters = Array.from(graphemes.segment(value), item => item.segment);
  const lines: string[] = [];
  let clipped = false;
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
      let space = characters.lastIndexOf(' ', low);
      if (space > 0 && /^[!?.,:;…]$/u.test(characters[space + 1])) space = characters.lastIndexOf(' ', space - 1);
      if (space > low / 2) low = space;
    }
    lines.push(characters.splice(0, low).join('').trimEnd() + suffix);
    if (last) {
      clipped = true;
      break;
    }
    while (characters[0] === ' ') characters.shift();
    const rest = characters.join('');
    if (fits(rest)) {
      lines.push(rest);
      break;
    }
  }
  return { lines, clipped };
}


function fontOf({ weight, family }: TextStyle, size: number) {
  return `${weight ? `${weight} ` : ''}${size}px ${family}`;
}

function setText(ctx: CanvasRenderingContext2D, block: TextBlock) {
  const { style } = block;
  for (let size = style.size; ; size = Math.max(style.minSize, size - 2)) {
    ctx.font = fontOf(style, size);
    const leading = Math.ceil(size * 1.2);
    const { lines, clipped } = fitLines(ctx, block.text, block.width, Math.max(1, Math.floor(block.height / leading)));
    if (!clipped || size <= style.minSize) {
      const anchor = block.align === 'right' ? block.x + block.width : block.align === 'center' ? block.x + block.width / 2 : block.x;
      const centers = lines.map((_, index) => block.y + block.height / 2 + (index - (lines.length - 1) / 2) * leading);
      return { lines, centers, anchor, size, leading, clipped };
    }
  }
}

function measuringContext() {
  if (typeof document === 'undefined') return null;
  return document.createElement('canvas').getContext('2d');
}

export function posterSilhouette(
  report: ReplayReport,
  variant: PosterVariant,
  locale: Locale = getLocale(),
  ctx = measuringContext(),
) {
  const layout = computePosterLayout(report, variant, locale, ctx);
  const description = layout.blocks.filter(block => block.kind === 'text').map(block => block.text).join(' ');
  return { palette: layout.palette, shapes: silhouetteOf(layout, ctx), description };
}

function silhouetteOf(layout: PosterLayout, ctx: CanvasRenderingContext2D | null): PosterShape[] {
  const shapes: PosterShape[] = [];
  for (const block of layout.blocks) {
    const { x, y, width, height } = block;
    switch (block.kind) {
      case 'text': {
        if (!ctx) {
          const bar = Math.round(block.style.size * 0.66);
          shapes.push({ x, y: y + (height - bar) / 2, width: width * 0.6, height: bar, radius: bar / 2 });
          break;
        }
        const { lines, centers, anchor, size } = setText(ctx, block);
        const bar = Math.round(size * 0.66);
        lines.forEach((line, index) => {
          const span = Math.min(width, ctx.measureText(line).width);
          const start = block.align === 'right' ? anchor - span : block.align === 'center' ? anchor - span / 2 : anchor;
          shapes.push({ x: start, y: centers[index] - bar / 2, width: span, height: bar, radius: bar / 2 });
        });
        break;
      }
      case 'rule':
        shapes.push({ x, y, width: Math.max(2, width), height: Math.max(2, height), radius: 0 });
        break;
      case 'sleeve':
      case 'cover':
        if (block.tucked) shapes.push({ x: x - 8, y: y - 8, width: width + 16, height: height + 16, radius: 22, cutout: true });
        shapes.push({ x, y, width, height, radius: 16 });
        break;
      case 'spectrum':
        shapes.push({ x, y, width, height, radius: width / 2 });
        break;
    }
  }
  return shapes;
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
      if (block.kind !== 'text') continue;
      const font = fontOf(block.style, block.style.size);
      if (seen.has(font)) continue;
      seen.add(font);
      loads.push(fonts.load(font, block.text));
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
  const clippedText: string[] = [];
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
        ctx.fillStyle = block.color;
        ctx.textAlign = block.align;
        const { lines, centers, anchor, clipped } = setText(ctx, block);
        if (clipped) clippedText.push(block.text);
        lines.forEach((line, index) => ctx.fillText(line, anchor, centers[index], width));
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
      case 'sleeve':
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
        if (block.kind === 'sleeve') {
          printSleeve(ctx, block.sleeve, x, y, width);
        } else {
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
  return { ctx, clippedText };
}

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  locale: Locale = getLocale(),
): Promise<string[]> {
  const draft = computePosterLayout(report, variant, locale);
  const covers = draft.blocks.filter(block => block.kind === 'cover');
  const [entries] = await Promise.all([
    Promise.all(covers.map(async block => [block.rank, await loadCover(block.artwork.url)] as const)),
    loadFonts(draft.blocks),
  ]);
  const layout = computePosterLayout(report, variant, locale, canvas.getContext('2d'));
  const freshCanvas = () => canvas.ownerDocument?.createElement('canvas') ?? canvas;
  let surface = entries.some(([, image]) => !image) ? freshCanvas() : canvas;
  let print;
  try {
    print = paintPoster(surface, layout, new Map(entries));
    print.ctx.getImageData?.(0, 0, 1, 1);
  } catch {
    surface = freshCanvas();
    print = paintPoster(surface, layout, new Map());
  }
  if (surface !== canvas) resetCanvas(canvas, layout).drawImage(surface, 0, 0);
  return print.clippedText;
}

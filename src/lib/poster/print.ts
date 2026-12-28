import { paintGradient } from '../ambient';
import { paintDisc } from './disc';
import { coverRadius } from '../cover-geometry';
import { prepareCanvasFonts } from '../styles/canvas-fonts';
import { fontFamilies, signature } from '../styles/font-stacks';
import { titleOffset, titleSerif } from '../styles/title-serif';
import { getLocaleMeta, type Locale } from '../i18n';
import { balancedLines } from '../ui/reading-measure';
import { reportCoverage } from '../coverage';
import { printSleeve } from '../pressing';
import { createImageLoader, type PosterImages } from './images';
import { letteringFont, paintGenre } from './genre-lettering';
import { footerInk } from './edition';
import { APP_TITLE, POSTER_ADDRESS } from '../season';
import type { ReplayReport, SlidePalette } from '../types';
import { type Box, type PosterBlock, type PosterLayout, type TextBlock, posterTextWriter } from './layout';

const protocol = 'https://';

function isBrand(block: PosterBlock): boolean {
  return block.kind === 'text' && block.brand === true;
}

export function artwork({ blocks }: PosterLayout) {
  return blocks.filter(block => !isBrand(block));
}

export interface PosterShape extends Box {
  radius: number;
}

export function addMasthead(blocks: PosterBlock[], report: ReplayReport, locale: Locale, palette: SlidePalette, width: number, modern: boolean) {
  const left = 72;
  const right = left + width;
  const { body } = fontFamilies(locale);
  const { textPrimary, textSecondary } = palette;
  const { imprint } = reportCoverage(report, locale);
  const text = posterTextWriter(blocks, body, textPrimary, modern);
  const imprintWidth = report.source === 'demo' ? 112 : 302;
  const logoWidth = imprint ? width - imprintWidth - 24 : width;
  text(APP_TITLE, left, 72, logoWidth, modern ? 54 : 46, modern ? body : signature, textPrimary, 'left', 1, modern ? '900' : 'italic', 36).brand = true;
  if (imprint) text(imprint, right - imprintWidth, 72, imprintWidth, 25, body, textSecondary, 'right', 2, modern ? '800' : '500', 20);
}

export function addFooter(blocks: PosterBlock[], locale: Locale, palette: SlidePalette, width: number, measure: CanvasRenderingContext2D | null) {
  const left = 72;
  const { body, mono } = fontFamilies(locale);
  const text = posterTextWriter(blocks, body, palette.textPrimary, false);
  const ink = footerInk(palette);
  const prefix = text(protocol, left, 1808, width, 24, mono, ink.protocol, 'left', 1, '500');
  prefix.brand = true;
  if (measure) {
    setText(measure, prefix);
    prefix.width = measure.measureText(protocol).width;
  } else {
    prefix.width = protocol.length * prefix.style.size * 0.6;
  }
  text(POSTER_ADDRESS, left + prefix.width, prefix.y, width - prefix.width, prefix.style.size, mono, ink.address, 'left', 1, '500').brand = true;
}

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' });

function fitLines(ctx: CanvasRenderingContext2D, value: string, width: number, limit: number) {
  const fits = (text: string) => ctx.measureText(text).width <= width;
  if (value.includes('\n')) {
    const explicit = value.split('\n');
    if (explicit.length <= limit && explicit.every(fits)) return { lines: explicit, clipped: false };
    return { lines: [], clipped: true };
  }
  if (fits(value)) return { lines: [value], clipped: false };
  const boundary = value.match(/^.*?(?:[。！？]|[.!?](?= ))[」』’”）】》]*/u)?.[0].length ?? 0;
  if (limit > 1 && boundary > 0) {
    const sentences = [value.slice(0, boundary), value.slice(boundary).trimStart()];
    if (sentences.every(fits)) return { lines: sentences, clipped: false };
  }
  if (limit > 1 && typeof document !== 'undefined') {
    const lines = balancedLines(value, ctx.font, width, limit, parseFloat(ctx.letterSpacing) || 0);
    if (lines && lines.every(fits)) return { lines, clipped: false };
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

export function fontOf({ weight, family }: TextBlock['style'], size: number) {
  return `${weight ? `${weight} ` : ''}${size}px ${family}`;
}

export function setText(ctx: CanvasRenderingContext2D, block: TextBlock) {
  const { style } = block;
  const face = titleSerif(style.family, block.text);
  const font = { ...style, family: face.family };
  const offset = titleOffset(ctx, face);
  for (let size = block.fittedSize ?? style.size; ; size = Math.max(style.minSize, size - 2)) {
    ctx.letterSpacing = `${(style.tracking ?? 0) * size / style.size}px`;
    ctx.font = fontOf(font, size);
    const leading = Math.ceil(size * 1.2);
    const limit = block.fittedSize ? 1 : Math.max(1, Math.min(block.maxLines ?? Infinity, Math.floor(block.height / leading)));
    const atMinimum = size <= style.minSize;
    const value = block.text;
    const snug = block.maxLines && limit > 1 && !atMinimum && !value.includes('\n') &&
      ctx.measureText(value).width <= block.width * 1.15;
    const fit = fitLines(ctx, value, block.width, snug ? 1 : limit);
    if (!fit.clipped || atMinimum) {
      const { lines, clipped } = fit.lines.length ? fit : fitLines(ctx, value.replaceAll('\n', ' '), block.width, limit);
      const anchor = block.align === 'right' ? block.x + block.width : block.align === 'center' ? block.x + block.width / 2 : block.x;
      const center = block.y + block.height / 2 + offset * size;
      const centers = lines.map((_, index) => center + (index - (lines.length - 1) / 2) * leading);
      return { lines, centers, anchor, size, leading, clipped };
    }
  }
}

export function measuringContext() {
  if (typeof document === 'undefined') return null;
  return document.createElement('canvas').getContext('2d');
}

export function silhouetteOf(layout: PosterLayout, ctx: CanvasRenderingContext2D | null): PosterShape[] {
  const shapes: PosterShape[] = [];
  for (const block of artwork(layout)) {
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
      case 'lettering':
        shapes.push({ x, y: y + 10, width, height: height - 20, radius: 10 });
        break;
      case 'cover':
      case 'art':
      case 'album':
        shapes.push({ x, y, width, height, radius: coverRadius(width, height) });
        break;
    }
  }
  return shapes;
}

export function posterFontRuns(blocks: PosterBlock[]) {
  const runs = new Map<string, string>();
  for (const block of blocks) {
    if (block.kind === 'lettering') runs.set(letteringFont(block.design), block.design.name);
    if (block.kind !== 'text' || !block.text) continue;
    const font = fontOf(block.style, block.style.size);
    const previous = runs.get(font);
    runs.set(font, previous ? previous + ' ' + block.text : block.text);
  }
  return runs;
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
    && typeof ctx.arc === 'function'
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

type CoverBlock = Extract<PosterBlock, { kind: 'album' | 'cover' | 'art' }>;

function paintCover(ctx: CanvasRenderingContext2D, block: CoverBlock, layout: PosterLayout, image?: HTMLImageElement | null) {
  const { edition, palette } = layout;
  const { x, y, width, height } = block;
  const thumbnail = block.kind === 'album';
  const options = block.kind === 'art' ? block.options : undefined;
  const tucked = block.kind === 'cover' && block.tucked;
  const radius = options?.radius ?? coverRadius(width, height);
  const rich = hasPathApi(ctx);
  if (rich) {
    if (block.kind === 'cover' && !tucked && (edition === 'vinyl' || edition === 'modern')) {
      const radius = width * 0.482;
      const offset = edition === 'modern' ? 148 : 92;
      paintDisc(ctx, {
        x: x + width + offset - radius, y: y + height / 2, radius,
        material: edition === 'modern' ? 'optical' : 'vinyl',
      });
    }
    ctx.save();
    const rotation = block.kind === 'cover' ? block.rotation ?? (tucked && edition === 'vinyl' ? 0.056 : 0) : options?.rotation;
    if (rotation && typeof ctx.rotate === 'function') {
      ctx.translate(x + width / 2, y + height / 2);
      ctx.rotate(rotation);
      ctx.translate(-x - width / 2, -y - height / 2);
    }
    traceRoundedRect(ctx, x, y, width, height, radius);
    ctx.fillStyle = palette.bg;
    const small = thumbnail || width < 200;
    ctx.shadowBlur = small ? 10 : tucked ? 32 : 45;
    ctx.shadowOffsetY = small ? 4 : 17;
    ctx.shadowColor = options?.shadow === false ? 'transparent' : palette.isDark ? 'rgba(0,0,0,.46)' : 'rgba(0,0,0,.27)';
    ctx.fill();
    ctx.shadowBlur = small ? 2 : 9;
    ctx.shadowOffsetY = small ? 1 : 4;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
  }
  if (image) {
    if (block.kind === 'art' && image.naturalWidth && image.naturalHeight) {
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
    } else {
      ctx.drawImage(image, x, y, width, height);
    }
  } else if (!thumbnail) {
    if (rich) {
      const size = Math.max(width, height);
      printSleeve(ctx, block.sleeve, x + (width - size) / 2, y + (height - size) / 2, size, { imprint: false });
    } else {
      ctx.fillStyle = block.sleeve.label;
      ctx.fillRect(x, y, width, height);
      ctx.fillStyle = palette.bgElevated;
      ctx.fillRect(x + width / 6, y + height / 6, width * 2 / 3, height * 2 / 3);
    }
  }
  if (rich) ctx.restore();
}

function paintBlocks(ctx: CanvasRenderingContext2D, layout: PosterLayout, blocks: PosterBlock[], images: PosterImages) {
  const clippedText: string[] = [];
  ctx.textBaseline = 'middle';
  for (const block of blocks) {
    switch (block.kind) {
      case 'text': {
        const { width } = block;
        ctx.fillStyle = block.color;
        ctx.textAlign = block.align;
        const { lines, centers, anchor, clipped } = setText(ctx, block);
        if (clipped) clippedText.push(block.text);
        lines.forEach((line, index) => ctx.fillText(line, anchor, centers[index], width));
        break;
      }
      case 'drawing':
        ctx.save();
        ctx.beginPath();
        block.paint(ctx);
        ctx.restore();
        break;
      case 'lettering':
        paintGenre(ctx, block.design, layout.palette, block);
        break;
      case 'cover':
      case 'art':
      case 'album':
        paintCover(ctx, block, layout, images.get(block.url));
        break;
    }
  }
  return clippedText;
}

function paintPoster(canvas: HTMLCanvasElement, layout: PosterLayout, images: PosterImages) {
  const ctx = resetCanvas(canvas, layout);
  paintGradient(ctx, layout.palette, layout.width, layout.height);
  return { ctx, clippedText: paintBlocks(ctx, layout, artwork(layout), images) };
}

function signer(preview: HTMLCanvasElement, layout: PosterLayout) {
  return (poster = preview.ownerDocument.createElement('canvas')) => {
    const ctx = poster === preview ? poster.getContext('2d') : resetCanvas(poster, layout);
    if (!ctx) throw new Error('Canvas 2D unavailable');
    if (poster !== preview) ctx.drawImage(preview, 0, 0);
    paintBlocks(ctx, layout, layout.blocks.filter(isBrand), new Map());
    return poster;
  };
}

export async function renderPrint(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  locale: Locale,
  layoutFor: (ctx: CanvasRenderingContext2D | null, images?: PosterImages) => PosterLayout,
  loadImage = createImageLoader(),
  onLateFonts?: () => void,
) {
  canvas.lang = getLocaleMeta(locale).htmlLang;
  const draft = layoutFor(null);
  const images: PosterImages = new Map();
  async function load(block: CoverBlock) {
    if (!block.url) return;
    const image = await loadImage(block.url, block.kind === 'album' || Math.max(block.width, block.height) < 200, report.source, !!report.tierB?.chart?.covers);
    images.set(block.url, image);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  await Promise.all([
    prepareCanvasFonts(ctx, posterFontRuns(draft.blocks), onLateFonts),
    ...draft.blocks.filter(block => block.kind === 'cover' || block.kind === 'art').map(load),
    ...draft.blocks.filter(block => block.kind === 'album').map(load),
  ]);
  const layout = layoutFor(ctx, images);
  try {
    const print = paintPoster(canvas, layout, images);
    print.ctx.getImageData?.(0, 0, 1, 1);
    return { clippedText: print.clippedText, sign: signer(canvas, layout) };
  } catch {
    const clean = canvas.ownerDocument?.createElement('canvas') ?? canvas;
    const fallback = layoutFor(ctx, new Map());
    const print = paintPoster(clean, fallback, new Map());
    if (clean !== canvas) resetCanvas(canvas, fallback).drawImage(clean, 0, 0);
    return { clippedText: print.clippedText, sign: signer(clean, fallback) };
  }
}

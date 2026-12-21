import { sanitizeDisplayText as posterText } from '../copy/display-text';
import { prepareCanvasFonts } from '../styles/font-loading';
import { fontFamilies, latinDisplay, signature } from '../styles/font-stacks';
import { getLocale, getLocaleMeta, t, type Locale } from '../i18n';
import { catalogLang } from '../i18n/catalog-language';
import { balancedLines } from '../ui/reading-measure';
import { listenerTitle } from '../i18n/listener-titles';
import { buildSlidePalette } from '../color';
import { reportCoverage } from '../coverage';
import { printSleeve, rankLabel, type Sleeve } from '../pressing';
import { featuredArtwork, sameCover, shelfAlbums, thumbnail } from './albums';
import { createImageLoader, type PosterImages } from './images';
import { genreDesign, usesHeavyType, type GenreDesign } from '../genre-design';
import { letteringFont, paintGenre } from './genre-lettering';
import { footerInk, posterEdition, type PosterEdition } from './edition';
import { APP_TITLE, POSTER_ADDRESS } from '../season';
import type { PosterVariant, RankedSong, ReplayReport, SlidePalette } from '../types';

export const POSTER_WIDTH = 1080;
export const POSTER_HEIGHT = 1920;

const protocol = 'https://';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextStyle {
  size: number;
  minSize: number;
  tracking?: number;
  family: string;
  weight: string;
}

type PosterBlock = Box & (
  | { kind: 'text'; text: string; fittedSize?: number; style: TextStyle; color: string; align: CanvasTextAlign; brand?: boolean }
  | { kind: 'cover'; url: string; sleeve: Sleeve; tucked: boolean; rotation?: number }
  | { kind: 'album'; url: string }
  | { kind: 'lettering'; design: GenreDesign }
);

type TextBlock = Extract<PosterBlock, { kind: 'text' }>;

function isBrand(block: PosterBlock): boolean {
  return block.kind === 'text' && block.brand === true;
}

interface PosterLayout {
  edition: PosterEdition;
  width: number;
  height: number;
  palette: SlidePalette;
  blocks: PosterBlock[];
}

function artwork({ blocks }: PosterLayout) {
  return blocks.filter(block => !isBrand(block));
}

export interface PosterShape extends Box {
  radius: number;
}

export { posterText };

export function posterSides(report: ReplayReport) {
  const { tracks, sides } = report.portrait;
  const a = tracks.find(track => track.rank === sides.a) ?? report.topSong;
  const b = tracks.find(track => track.rank === sides.b);
  const bByAge = !!b && sides.match !== 'rank' && report.portrait.age.listeningAge !== null;
  return { a, b, bByAge, canFlip: !!b && !sameCover(report, a, b) };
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
  images?: PosterImages,
): PosterLayout {
  const locale = requestedLocale ?? getLocale();
  const { display, body, mono, heavy } = fontFamilies(locale);
  const blocks: PosterBlock[] = [];
  const { a, b, bByAge, canFlip } = posterSides(report);
  const [front, back] = canFlip && b && variant === 'b-front' ? [b, a] : [a, b];
  const edition = posterEdition(report);
  const design = genreDesign(report.portrait.verdict);
  const modern = design ? usesHeavyType(design) : edition === 'modern';
  const palette = buildSlidePalette(front.artwork);
  const { textPrimary, textSecondary } = palette;
  const { age, verdict } = report.portrait;
  const demo = report.source === 'demo';
  const colors = report.colorRibbon.map(stop => stop.hex);
  const shelf = shelfAlbums(report, b ? [a, b] : [a])
    .map(album => thumbnail(album.artwork))
    .filter(url => !images || images.get(url));
  const left = 72;
  const horizontal = design && ['hipHop', 'pop', 'electronic', 'cinema', 'ambient'].includes(design.treatment);
  const right = shelf.length && !horizontal ? 824 : POSTER_WIDTH - left;
  const width = right - left;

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
      style: { size, minSize, family, weight, tracking: modern && weight === '900' ? -size * 0.035 : 0 },
      color,
      align,
    };
    blocks.push(block);
    return block;
  }

  function brand(block: TextBlock) {
    block.brand = true;
    return block;
  }

  function cover(song: RankedSong, x: number, y: number, size: number, tucked: boolean, rotation?: number) {
    const sleeve: Sleeve = {
      year: report.year, rank: song.rank, side: song === a ? 'A' : 'B',
      colors, label: buildSlidePalette(song.artwork).sourceBg,
    };
    blocks.push({
      kind: 'cover', x, y, width: size, height: size, tucked, sleeve, rotation,
      url: featuredArtwork(report, song)?.url ?? '',
    });
  }

  const gap = horizontal ? 8 : 12;
  const thumbnailSize = horizontal ? Math.min(104, Math.floor((width + gap) / Math.max(1, shelf.length)) - gap) : 136;
  const pitch = thumbnailSize + gap;
  const shelfWidth = pitch * shelf.length - gap;
  const top = horizontal ? 1275 : Math.min(330, (POSTER_HEIGHT - shelfWidth) / 2);
  shelf.forEach((url, index) => {
    const x = horizontal ? left + index * pitch : POSTER_WIDTH - left - thumbnailSize;
    const y = horizontal ? top : top + index * pitch;
    blocks.push({ kind: 'album', url, x, y, width: thumbnailSize, height: thumbnailSize });
  });

  const { imprint } = reportCoverage(report, locale);
  const title = listenerTitle(verdict, locale) ?? t('poster.personalTitle', undefined, locale);
  const duo = canFlip && back;
  const loyal = verdict.archetypeKey?.endsWith('-loyal');
  const programme = edition === 'programme';
  const heading = modern ? heavy : display;
  const numbers = modern ? body : programme ? signature : mono;
  const weight = modern ? '900' : programme ? '' : '500';

  const imprintWidth = demo ? 112 : 302;
  const logoWidth = imprint ? width - imprintWidth - 24 : width;
  brand(text(APP_TITLE, left, 72, logoWidth, modern ? 54 : 46, modern ? body : signature, textPrimary, 'left', 1, modern ? '900' : 'italic', 36));
  if (imprint) text(imprint, right - imprintWidth, 72, imprintWidth, 25, body, textSecondary, 'right', 2, modern ? '800' : '500', 20);
  if (!design && !modern) {
    text(title, left, programme ? 1030 : 157, width, programme ? 113 : 115, display, textPrimary, 'left', 1, '', 46);
  }
  if (design) {
    const { treatment } = design;
    const markBelow = treatment === 'hipHop' || treatment === 'pop' || treatment === 'soul';
    const nameBelow = markBelow || treatment === 'rock' || treatment === 'metal';
    const size = modern ? 110 : 98;
    const collage = treatment === 'pop' && duo;
    const cinema = treatment === 'cinema' && duo;
    const markHeight = horizontal ? 250 : markBelow ? 211 : 236;
    const markY = markBelow ? (horizontal ? 854 : 846) : 158;
    const nameY = nameBelow ? (horizontal ? 1111 : 1078) : markY + markHeight + 10;
    blocks.push({ kind: 'lettering', design, x: left, y: markY, width, height: markHeight });
    text(title, left, nameY, width, size, heading, textPrimary,
      treatment === 'soul' ? 'right' : 'left', 1, modern ? '900' : '', 36);

    const artTop = markBelow ? 174 : nameBelow ? 424 : 568;
    const artBottom = markBelow ? markY - 34 : nameBelow ? nameY - 30 : horizontal ? 1234 : 1192;
    const offset = edition === 'modern' ? 148 : edition === 'vinyl' ? 92 : 0;
    const inset = collage ? 32 : treatment === 'rock' || treatment === 'metal' ? 19 : 0;
    const span = artBottom - artTop - inset * 2;
    const side = cinema ? width / 2 - 8 : Math.min(width - offset - inset * 2, span - (duo && treatment === 'jazz' ? 100 : 0));
    const x = duo ? left + inset : left + (width - offset - side) / 2;
    const y = cinema ? artTop + (span - side) / 2 : artTop + inset;
    cover(front, x, y, side, false, inset ? -inset / 410 : 0);
    if (duo) {
      const ratio = treatment === 'jazz' ? 0.74 : collage ? 0.7 : horizontal ? 0.56 : 0.48;
      const smaller = cinema ? side : Math.round(side * ratio);
      const aligned = cinema || treatment === 'electronic' || treatment === 'cityPop';
      cover(duo, right - smaller - inset, aligned ? y : artBottom - smaller - inset, smaller, true,
        collage ? 0.09 : edition === 'vinyl' && !cinema ? 0.056 : 0);
    }
  } else if (modern) {
    text(title, left, 968, width, 184, heavy, textPrimary, 'left', 1, '900', 42);
    const size = Math.min(740, width - 148);
    const x = Math.round(left + (width - size - 148) / 2);
    cover(front, x, duo ? 184 : 560 - size / 2, size, false);
    if (duo) {
      const inset = shelf.length ? 348 : 388;
      cover(duo, right - inset, 936 - inset, inset, true);
    }
  } else if (programme) {
    const size = shelf.length ? 616 : 676;
    const x = Math.round(left + (width - size - (duo ? 100 : 0)) / 2);
    cover(front, x, duo ? 226 : 278, size, false);
    if (duo) cover(duo, x + size - 194, 658, 294, true);
  } else if (edition === 'gatefold' && !duo) {
    const size = Math.min(width, 788);
    cover(front, left + (width - size) / 2, 746 - size / 2, size, false);
  } else if (edition === 'gatefold' && duo) {
    const inset = shelf.length ? 0 : 46;
    const first = (loyal ? 556 : 506) + inset;
    const second = (loyal ? 402 : 458) + inset;
    const x = left + inset;
    cover(front, x, 342, first, false);
    cover(duo, right - inset - second, 1150 - second, second, true);
    text(front === a ? 'A' : 'B', x + first, 375, width - 2 * inset - first, 184, signature, textPrimary, 'center', 1, 'italic');
    text(duo === a ? 'A' : 'B', x, Math.max(907, 348 + first), width - 2 * inset - second, 166, signature, textPrimary, 'center', 1, 'italic');
  } else {
    const size = shelf.length ? 660 : 716;
    const x = left + Math.round((width - size - 92) / 2);
    cover(front, x, duo ? 362 : 406, size, false);
    if (duo) cover(duo, x + size - 244, 802, 336, true);
  }

  function track(song: RankedSong, role: string, y: number) {
    const year = resolveTrackYear(report, song);
    const rank = rankLabel(song.rank);
    if (horizontal) {
      const x = song === a ? left : left + 490;
      const column = b ? 446 : width;
      const labelSize = modern ? 30 : 27;
      const numberSize = demo ? 46 : 86;
      text(rank, x, y, 188, numberSize, numbers, textPrimary, 'left', 1, weight, 38);
      if (year) text(String(year), x + column - 132, y, 132, 40, numbers, textSecondary, 'right', 1, weight, 30);
      text(role, x, y + (demo ? 58 : 106), column, labelSize, body, textSecondary, 'left', 1, '500', 20);
      if (demo) {
        const font = catalogLang(locale, song.name, song.artistName) ? fontFamilies('zh-TW').body : body;
        text(song.name, x, y + 98, column, 36, font, textPrimary, 'left', 2, modern ? '900' : '', 20);
        text(song.artistName, x, y + 188, column, 24, font, textSecondary, 'left', 1, '', 18);
      }
      return;
    }
    if (!demo) {
      text(rank, left, y, 178, modern ? 88 : 70, numbers, textPrimary, 'left', 1, weight, 48);
      text(role, left + 194, y + (modern ? 30 : 19), width - (year ? 322 : 194), 38, body, textPrimary, 'left', 1, modern ? '800' : '', 25);
      if (year) text(String(year), right - 116, y + (modern ? 27 : 16), 116, 42, numbers, textSecondary, 'right', 1, weight, 34);
      return;
    }
    text(rank, left, y, 90, programme ? 34 : 30, numbers, textPrimary, 'left', 1, weight, 26);
    text(role, left + 100, y + 2, width - 216, 26, body, textSecondary, 'left', 1, modern ? '800' : '500', 20);
    if (year) text(String(year), right - 112, y, 112, programme ? 34 : 30, numbers, textSecondary, 'right', 1, weight);
    const trackFont = catalogLang(locale, song.name, song.artistName) ? fontFamilies('zh-TW').body : body;
    const title = text(song.name, left, y + 42, width, 42, trackFont, textPrimary, 'left', 2, modern ? '900' : '', 26);
    if (measure) {
      const { lines, leading } = setText(measure, title);
      title.height = lines.length * leading;
    }
    const artist = text(song.artistName, left, title.y + title.height + 4, width, 28, trackFont, textSecondary, 'left', 2, '', 21);
    artist.height = Math.min(artist.height, y + 196 - artist.y);
    if (measure) {
      const { lines, leading } = setText(measure, artist);
      artist.height = lines.length * leading;
    }
  }

  track(a, t('poster.mostPlayed', undefined, locale), horizontal ? 1404 : demo ? 1244 : b ? 1246 : 1302);
  if (b) track(b, t(bByAge ? 'poster.ageSong' : 'poster.alsoPlayed', undefined, locale), horizontal ? 1404 : demo ? 1444 : 1380);

  const years = resolveYearSpan(report, a, b);
  const statsTop = horizontal ? 1640 : demo ? 1652 : 1554;
  const ageSize = modern ? (demo ? 78 : 96) : (demo ? 54 : 65);
  function stat(value: string, x: number, width: number, minSize = 38) {
    const block = text(value, x, statsTop + 39, width, ageSize, heading, textPrimary, 'left', 1, weight, minSize);
    block.fittedSize = ageSize;
    if (measure) block.fittedSize = setText(measure, block).size;
    return block;
  }

  let ageBlock: TextBlock | undefined;
  if (age.listeningAge !== null) {
    text(t('poster.ageLabel', undefined, locale), left, statsTop, horizontal ? 446 : 294, 27, body, textSecondary);
    ageBlock = stat(t('poster.ageValue', { age: age.listeningAge }, locale), left, horizontal ? 446 : 294);
  }
  if (years) {
    const x = ageBlock ? left + (horizontal ? 490 : 310) : left;
    const span = years.span === 0
      ? t('poster.sameYear', { year: years.from }, locale)
      : t('poster.spanValue', { span: years.span }, locale);
    text(t('poster.spanLabel', undefined, locale), x, statsTop, right - x, 27, body, textSecondary);
    const spanBlock = stat(span, x, right - x, years.span === 0 ? 32 : 38);
    if (ageBlock && years.span > 0) {
      const size = Math.min(ageBlock.fittedSize ?? ageSize, spanBlock.fittedSize ?? ageSize);
      ageBlock.fittedSize = size;
      spanBlock.fittedSize = size;
    }
  }

  const ink = footerInk(palette);
  const prefix = brand(text(protocol, left, 1808, width, 24, mono, ink.protocol, 'left', 1, '500'));
  if (measure) {
    setText(measure, prefix);
    prefix.width = measure.measureText(protocol).width;
  } else {
    prefix.width = protocol.length * prefix.style.size * 0.6;
  }
  brand(text(POSTER_ADDRESS, left + prefix.width, prefix.y, width - prefix.width, prefix.style.size, mono, ink.address, 'left', 1, '500'));
  return { edition, width: POSTER_WIDTH, height: POSTER_HEIGHT, palette, blocks };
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

function fontOf({ weight, family }: TextStyle, size: number) {
  return `${weight ? `${weight} ` : ''}${size}px ${family}`;
}

function setText(ctx: CanvasRenderingContext2D, block: TextBlock) {
  const { style } = block;
  for (let size = block.fittedSize ?? style.size; ; size = Math.max(style.minSize, size - 2)) {
    ctx.letterSpacing = `${(style.tracking ?? 0) * size / style.size}px`;
    ctx.font = fontOf(style, size);
    const leading = Math.ceil(size * 1.2);
    const limit = block.fittedSize ? 1 : Math.max(1, Math.floor(block.height / leading));
    const { lines, clipped } = fitLines(ctx, block.text, block.width, limit);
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
  const description = artwork(layout).flatMap(block => {
    if (block.kind === 'lettering') return [block.design.name];
    return block.kind === 'text' ? [block.text] : [];
  }).join(' ');
  return { palette: layout.palette, shapes: silhouetteOf(layout, ctx), description };
}

function coverRadius(edition: PosterEdition, thumbnail: boolean) {
  if (edition === 'modern' || edition === 'programme') return 0;
  return thumbnail ? 4 : 8;
}

function silhouetteOf(layout: PosterLayout, ctx: CanvasRenderingContext2D | null): PosterShape[] {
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
      case 'album':
        shapes.push({ x, y, width, height, radius: coverRadius(layout.edition, block.kind === 'album') });
        break;
    }
  }
  return shapes;
}

function posterFontRuns(blocks: PosterBlock[]) {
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

type CoverBlock = Extract<PosterBlock, { kind: 'album' | 'cover' }>;

function record(ctx: CanvasRenderingContext2D, cover: CoverBlock, optical: boolean) {
  const r = cover.width * 0.482;
  const cx = cover.x + cover.width + (optical ? 148 : 92) - r;
  const cy = cover.y + cover.height / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = optical ? '#d6d9e3' : '#131313';
  ctx.shadowColor = 'rgba(0,0,0,0.32)';
  ctx.shadowOffsetY = 12;
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (typeof ctx.createConicGradient === 'function') {
    const gloss = ctx.createConicGradient(-1.1, cx, cy);
    const stops: [number, string][] = optical ? [
      [0, '#9194a8'], [0.05, '#e6eef0'], [0.075, '#bbbfce'], [0.101, '#fefcff'],
      [0.117, '#afa3eb'], [0.13, '#61cdef'], [0.143, '#b2fcd3'], [0.15, '#fef995'],
      [0.162, '#ffb5ce'], [0.18, '#edf2fa'], [0.21, '#a1a1b2'], [0.263, '#f6f3ef'],
      [0.32, '#7d8498'], [1, '#9194a8'],
    ] : [
      [0, '#111113'], [0.06, '#1a191e'], [0.115, '#525359'], [0.16, '#242328'],
      [0.22, '#111113'], [0.262, '#343438'], [0.29, '#262629'], [0.37, '#111113'], [1, '#111113'],
    ];
    for (const [offset, color] of stops) gloss.addColorStop(offset, color);
    ctx.fillStyle = gloss;
    ctx.fill();
  }
  for (let i = 2; i < (optical ? 15 : 100); i += 3) {
    ctx.beginPath();
    ctx.arc(cx, cy, r - i, -1.1, 1.1);
    ctx.lineWidth = i === 2 ? 1.8 : 1;
    ctx.strokeStyle = i === 2 ? 'rgba(255,255,255,.27)' : i % 6 === 2 ? 'rgba(0,0,0,.45)' : 'rgba(255,255,255,.14)';
    ctx.stroke();
  }
  ctx.restore();
}

function paintCover(ctx: CanvasRenderingContext2D, block: CoverBlock, layout: PosterLayout, image?: HTMLImageElement | null) {
  const { edition, palette } = layout;
  const { x, y, width, height } = block;
  const thumbnail = block.kind === 'album';
  const tucked = !thumbnail && block.tucked;
  const radius = coverRadius(edition, thumbnail);
  const rich = hasPathApi(ctx);
  if (rich) {
    if (!thumbnail && !tucked && (edition === 'vinyl' || edition === 'modern')) record(ctx, block, edition === 'modern');
    ctx.save();
    const rotation = block.kind === 'cover' ? block.rotation ?? (tucked && edition === 'vinyl' ? 0.056 : 0) : 0;
    if (rotation && typeof ctx.rotate === 'function') {
      ctx.translate(x + width / 2, y + height / 2);
      ctx.rotate(rotation);
      ctx.translate(-x - width / 2, -y - height / 2);
    }
    traceRoundedRect(ctx, x, y, width, height, radius);
    ctx.fillStyle = palette.bg;
    ctx.shadowBlur = thumbnail ? 10 : tucked ? 32 : 45;
    ctx.shadowOffsetY = thumbnail ? 4 : 17;
    ctx.shadowColor = palette.isDark ? 'rgba(0,0,0,.46)' : 'rgba(0,0,0,.27)';
    ctx.fill();
    ctx.shadowBlur = thumbnail ? 2 : 9;
    ctx.shadowOffsetY = thumbnail ? 1 : 4;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
  }
  if (image) {
    ctx.drawImage(image, x, y, width, height);
  } else if (!thumbnail) {
    if (rich) {
      printSleeve(ctx, block.sleeve, x, y, width);
    } else {
      ctx.fillStyle = palette.bgElevated;
      ctx.fillRect(x, y, width, height);
      ctx.font = `${Math.round(width * 0.25)}px ${latinDisplay}, Georgia, serif`;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'center';
      ctx.fillText(rankLabel(block.sleeve.rank), x + width / 2, y + height / 2, width);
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
      case 'lettering':
        paintGenre(ctx, block.design, layout.palette, block);
        break;
      case 'cover':
      case 'album':
        paintCover(ctx, block, layout, images.get(block.url));
        break;
    }
  }
  return clippedText;
}

function paintPoster(canvas: HTMLCanvasElement, layout: PosterLayout, images: PosterImages) {
  const ctx = resetCanvas(canvas, layout);
  ctx.fillStyle = layout.palette.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  return { ctx, clippedText: paintBlocks(ctx, layout, artwork(layout), images) };
}

function signer(preview: HTMLCanvasElement, layout: PosterLayout) {
  return () => {
    const poster = preview.ownerDocument.createElement('canvas');
    const ctx = resetCanvas(poster, layout);
    ctx.drawImage(preview, 0, 0);
    paintBlocks(ctx, layout, layout.blocks.filter(isBrand), new Map());
    return poster;
  };
}

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  locale: Locale = getLocale(),
  loadImage = createImageLoader(),
  onLateFonts?: () => void,
): Promise<{ clippedText: string[]; sign: () => HTMLCanvasElement }> {
  canvas.lang = getLocaleMeta(locale).htmlLang;
  const draft = computePosterLayout(report, variant, locale);
  const images: PosterImages = new Map();
  async function load(block: CoverBlock) {
    if (!block.url) return;
    const image = await loadImage(block.url, block.kind === 'album', report.source);
    images.set(block.url, image);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  await Promise.all([
    prepareCanvasFonts(ctx, posterFontRuns(draft.blocks), onLateFonts),
    ...draft.blocks.filter(block => block.kind === 'cover').map(load),
    ...draft.blocks.filter(block => block.kind === 'album').map(load),
  ]);
  const layout = computePosterLayout(report, variant, locale, ctx, images);
  try {
    const print = paintPoster(canvas, layout, images);
    print.ctx.getImageData?.(0, 0, 1, 1);
    return { clippedText: print.clippedText, sign: signer(canvas, layout) };
  } catch {
    const clean = canvas.ownerDocument?.createElement('canvas') ?? canvas;
    const fallback = computePosterLayout(report, variant, locale, ctx, new Map());
    const print = paintPoster(clean, fallback, new Map());
    if (clean !== canvas) resetCanvas(canvas, fallback).drawImage(clean, 0, 0);
    return { clippedText: print.clippedText, sign: signer(clean, fallback) };
  }
}

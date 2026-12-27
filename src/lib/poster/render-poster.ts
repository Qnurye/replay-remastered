import { featuredTracks } from '../report-tracks';
import { sanitizeDisplayText as posterText } from '../copy/display-text';
import { fontFamilies } from '../styles/font-stacks';
import { getLocale, t, type Locale } from '../i18n';
import { summaryStats } from './summary-stats';
import { listenerTitle, printsListenerTitle } from '../i18n/listener-titles';
import { buildSlidePalette } from '../color';
import type { Sleeve } from '../pressing';
import { featuredArtwork, sameCover, shelfAlbums, thumbnail } from './albums';
import { createImageLoader, type PosterImages } from './images';
import { posterTheme } from './edition';
import type { PosterVariant, RankedSong, ReplayReport } from '../types';
import { POSTER_WIDTH, POSTER_HEIGHT, posterTextWriter, type PosterBlock, type PosterLayout, type TextBlock } from './layout';
import { addFooter, addMasthead, artwork, measuringContext, renderPrint, setText, silhouetteOf } from './print';

export { POSTER_HEIGHT, POSTER_WIDTH } from './layout';
export type { PosterShape } from './print';
export { posterText };

export function posterSides(report: ReplayReport) {
  const { a, b } = featuredTracks(report);
  return { a, b, canFlip: !!b && !sameCover(report, a, b) };
}

export function computePosterLayout(
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  requestedLocale?: Locale,
  measure: CanvasRenderingContext2D | null = null,
  images?: PosterImages,
): PosterLayout {
  const locale = requestedLocale ?? getLocale();
  const { display, body, heavy } = fontFamilies(locale);
  const blocks: PosterBlock[] = [];
  const { a, b, canFlip } = posterSides(report);
  const [front, back] = canFlip && b && variant === 'b-front' ? [b, a] : [a, b];
  const { edition, design, heavy: modern } = posterTheme(report);
  const palette = buildSlidePalette(front.artwork);
  const { textPrimary, textSecondary } = palette;
  const { verdict } = report.portrait;
  const colors = report.colorRibbon.map(stop => stop.hex);
  const shelf = shelfAlbums(report, b ? [a, b] : [a])
    .map(album => thumbnail(album.artwork))
    .filter(url => !images || images.get(url));
  const left = 72;
  const horizontal = design && ['hipHop', 'pop', 'electronic', 'cinema', 'ambient'].includes(design.treatment);
  const right = shelf.length && !horizontal ? 824 : POSTER_WIDTH - left;
  const width = right - left;

  const text = posterTextWriter(blocks, body, textPrimary, modern);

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

  const title = listenerTitle(verdict, locale) ?? t('poster.personalTitle', undefined, locale);
  const duo = canFlip && back;
  const loyal = verdict.archetypeKey?.endsWith('-loyal');
  const programme = edition === 'programme';
  const heading = modern ? heavy : display;
  const weight = modern ? '900' : '';

  addMasthead(blocks, report, locale, palette, width, modern);
  if (!design && !modern) {
    text(title, left, programme ? 1030 : 157, width, programme ? 113 : 115, display, textPrimary, 'left', 1, '', 46);
  }
  if (design) {
    const { treatment } = design;
    const showTitle = printsListenerTitle(verdict.preference, locale);
    const markBelow = treatment === 'hipHop' || treatment === 'pop' || treatment === 'soul';
    const nameBelow = markBelow || treatment === 'rock' || treatment === 'metal';
    const size = modern ? 110 : 98;
    const collage = treatment === 'pop' && duo;
    const cinema = treatment === 'cinema' && duo;
    const markHeight = !showTitle ? 300 : horizontal ? 250 : markBelow ? 211 : 236;
    const markY = markBelow ? (horizontal ? 854 : 846) : 158;
    const nameY = nameBelow ? (horizontal ? 1111 : 1078) : markY + markHeight + 10;
    blocks.push({ kind: 'lettering', design, x: left, y: markY, width, height: markHeight });
    if (showTitle) {
      text(title, left, nameY, width, size, heading, textPrimary,
        treatment === 'soul' ? 'right' : 'left', 1, modern ? '900' : '', 36);
    }

    const wideProgramme = programme && !shelf.length;
    const margin = wideProgramme && duo ? 84 : 0;
    const artTop = markBelow ? 174 : nameBelow ? 424 : showTitle ? 568 : markY + markHeight + 64;
    const artBottom = markBelow ? markY - 34 : nameBelow ? nameY - 30 : horizontal ? 1234 : wideProgramme ? 1220 : 1192;
    const offset = edition === 'modern' ? 148 : edition === 'vinyl' ? 92 : 0;
    const inset = collage ? 32 : treatment === 'rock' || treatment === 'metal' ? 19 : 0;
    const span = artBottom - artTop - inset * 2;
    const side = cinema ? width / 2 - 8 : Math.min(width - offset - inset * 2, span - (duo && treatment === 'jazz' ? 100 : 0));
    const x = duo ? left + margin + inset : left + (width - offset - side) / 2;
    const y = cinema ? artTop + (span - side) / 2 : artTop + inset;
    cover(front, x, y, side, false, inset ? -inset / 410 : 0);
    if (duo) {
      const ratio = treatment === 'jazz' ? 0.74 : collage ? 0.7 : horizontal ? 0.56 : 0.48;
      const smaller = cinema ? side : Math.round(side * ratio);
      const aligned = cinema || treatment === 'electronic' || treatment === 'cityPop';
      cover(duo, right - margin - smaller - inset, aligned ? y : artBottom - smaller - inset, smaller, true,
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
  } else {
    const size = shelf.length ? 660 : 716;
    const x = left + Math.round((width - size - 92) / 2);
    cover(front, x, duo ? 362 : 406, size, false);
    if (duo) cover(duo, x + size - 244, 802, 336, true);
  }

  const { lead, details } = summaryStats(report, locale);
  const compact = horizontal && shelf.length > 0;
  const leadSize = compact ? 166 : modern ? 206 : 238;
  const unitSize = compact ? 50 : 58;
  const leadY = (compact ? 1510 : 1390) + (details.length ? 0 : 84);
  const unitGap = 24;

  function fit(block: TextBlock) {
    block.fittedSize = block.style.size;
    if (!measure) return block.width;
    block.fittedSize = setText(measure, block).size;
    return Math.ceil(measure.measureText(block.text).width);
  }

  const number = text(lead.value, left, leadY - leadSize * 0.6, width, leadSize, heading, textPrimary, 'left', 1, weight, 82);
  const unit = text(lead.label, left, leadY, Math.floor(width * 0.48), unitSize, heading, textPrimary, 'left', 1, weight, 27);
  number.text = lead.value;
  number.width = width - fit(unit) - unitGap;
  number.width = fit(number);
  unit.x = left + number.width + unitGap;
  unit.width = right - unit.x;
  const baseline = modern ? 0.29 : 0.23;
  const sizeDifference = (number.fittedSize ?? leadSize) - (unit.fittedSize ?? unitSize);
  unit.y = leadY + sizeDifference * baseline - unit.height / 2;

  if (details.length) {
    const top = compact ? 1630 : 1588;
    const gap = 32;
    const space = width - gap * (details.length - 1);
    const size = compact ? 62 : modern ? 68 : 76;
    const minSize = 32;
    const columns = details.map(({ label, value }) => {
      const caption = text(label, left, top, width, 29, body, textSecondary, 'left', 1, '500', 23);
      const stat = text(value, left, top + 45, width, size, heading, textPrimary, 'left', 1, weight, minSize);
      return { caption, stat };
    });
    let widths = columns.map(() => Math.floor(space / columns.length));
    if (measure) {
      const captions = columns.map(({ caption }) => fit(caption));
      const values = columns.map(({ stat }) => fit(stat));
      for (let fontSize = size; fontSize >= minSize; fontSize -= 2) {
        widths = values.map((value, i) => Math.max(captions[i], Math.ceil(value * fontSize / size)));
        if (widths.reduce((sum, w) => sum + w, 0) <= space) break;
      }
    }
    const extra = Math.floor((space - widths.reduce((sum, w) => sum + w, 0)) / columns.length);
    let x = left;
    for (const [i, { caption, stat }] of columns.entries()) {
      caption.x = stat.x = x;
      caption.width = stat.width = widths[i] + extra;
      fit(caption);
      fit(stat);
      x += stat.width + gap;
    }
    const sharedSize = Math.min(...columns.map(({ stat }) => stat.fittedSize ?? size));
    for (const { stat } of columns) stat.fittedSize = sharedSize;
  }

  addFooter(blocks, locale, palette, width, measure);
  return { edition, width: POSTER_WIDTH, height: POSTER_HEIGHT, palette, blocks };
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

export async function renderSharePoster(
  canvas: HTMLCanvasElement,
  report: ReplayReport,
  variant: PosterVariant = 'a-front',
  locale: Locale = getLocale(),
  loadImage = createImageLoader(),
  onLateFonts?: () => void,
): Promise<{ clippedText: string[]; sign: () => HTMLCanvasElement }> {
  return renderPrint(canvas, report, locale,
    (ctx, images) => computePosterLayout(report, variant, locale, ctx, images), loadImage, onLateFonts);
}

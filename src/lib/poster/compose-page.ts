import { artworkThumb } from '../api/apple-artwork';
import { sanitizeDisplayText } from '../copy/display-text';
import { normalizeHex } from '../color';
import { catalogLang } from '../i18n/catalog-language';
import { fontFamilies } from '../styles/font-stacks';
import { POSTER_HEIGHT, POSTER_WIDTH, posterTextWriter, type PosterBlock } from './layout';
import type { ComposePage, PageRow, PosterPage } from './page';

type PageContext = Pick<PosterPage, 'report' | 'palette' | 'locale'> & { heavy: boolean };

const margin = 72;
export const pageWidth = POSTER_WIDTH - 2 * margin;

function listRow(page: PosterPage, row: PageRow, top: number, height: number) {
  const { textPrimary, textSecondary } = page.palette;
  const { leading, artwork, title, detail, trailing, highlight } = row;
  const center = top + height / 2;
  const edge = margin + pageWidth;
  const size = Math.min(42, Math.round(height * 0.34));
  let left = margin;
  if (highlight) {
    page.draw(ctx => {
      ctx.fillStyle = textPrimary;
      ctx.globalAlpha = 0.09;
      ctx.roundRect(margin - 18, top + 2, pageWidth + 36, height - 4, 20);
      ctx.fill();
    });
  }
  if (leading) {
    page.text(leading, left, top, 75, size, { family: 'display', height, minSize: 24 });
    left += 92;
  }
  if (artwork) {
    const side = Math.min(140, Math.round(height * 0.77));
    page.cover(artwork, left, center - side / 2, side, { shadow: false });
    left += side + 26;
  }
  let right = edge;
  if (trailing) {
    const width = Math.min(10, Math.max(4, Array.from(trailing).length)) * 26;
    page.text(trailing, right - width, top, width, Math.min(34, size), {
      height, align: 'right', minSize: 22, color: textSecondary,
    });
    right -= width + 24;
  }
  const catalogContext = [title, detail, row.catalogContext].filter(Boolean).join(' ');
  const line = detail ? Math.ceil(size * 1.2) : height - 8;
  const sub = detail ? Math.min(height - line - 8, 56) : 0;
  const start = center - (line + sub) / 2;
  page.text(title, left, start, right - left, size, {
    catalogContext, height: line, lines: detail ? 1 : 2, weight: '600', minSize: 26,
  });
  if (detail) page.text(detail, left, start + line, right - left, Math.round(size * 0.74), {
    catalogContext, minSize: 22, height: sub, lines: 2, color: textSecondary,
  });
}

export function capturePage(context: PageContext, compose: ComposePage) {
  const { palette, locale, report, heavy } = context;
  const blocks: PosterBlock[] = [];
  const fonts = fontFamilies(locale);
  const traditional = fontFamilies('zh-TW', 'catalog');
  const text = posterTextWriter(blocks, fonts.body, palette.textPrimary, heavy);
  const colors = report.colorRibbon.map(stop => stop.hex);
  const page: PosterPage = {
    palette, locale, report,
    headline(value, subtitle) {
      page.text(value, margin, 190, pageWidth, subtitle ? 84 : 98, {
        family: 'display', align: 'center', height: subtitle ? 201 : 274, lines: 2, minSize: 46,
      });
      if (subtitle) page.text(subtitle, margin, 391, pageWidth, 39, {
        height: 70, align: 'center', color: palette.textSecondary, minSize: 28,
      });
    },
    text(value, x, y, width, size, options = {}) {
      const { align, lines = 1, family = 'body', height, weight, color, minSize } = options;
      const face = heavy && family === 'display' ? 'heavy' : family;
      const useTraditional = (options.catalogContext !== undefined || locale !== 'zh-TW') &&
        catalogLang(locale, value, options.catalogContext);
      const font = (useTraditional ? traditional : fonts)[face];
      const style = face === 'heavy' ? '900' : '';
      const block = text(value, x, y, width, size, font, color, align, lines, weight ?? style, minSize ?? Math.ceil(size * 0.6));
      block.maxLines = lines;
      if (lines > 1 && value.includes('\n')) {
        block.text = value.split('\n').map(sanitizeDisplayText).filter(Boolean).join('\n');
      }
      if (height !== undefined) block.height = height;
    },
    cover(artwork, x, y, size, options = {}) {
      const height = options.height ?? size;
      const span = Math.max(size, height);
      const url = artwork.isPlaceholder ? '' : artworkThumb(artwork.url, span > 400 ? 1000 : span > 160 ? 400 : 192);
      const label = normalizeHex(artwork.bgColor, palette.sourceBg);
      blocks.push({
        kind: 'art', x, y, width: size, height, url, options,
        sleeve: { label, rank: options.rank ?? 1, colors, year: report.year, side: 'A' },
      });
    },
    row(row, top, height) {
      listRow(page, row, top, height);
    },
    lettering(design, x, y, width, height) {
      blocks.push({ kind: 'lettering', design, x, y, width, height });
    },
    draw(paint) {
      blocks.push({ kind: 'drawing', paint, x: 0, y: 0, width: POSTER_WIDTH, height: POSTER_HEIGHT });
    },
  };
  const movie = compose(page);
  return { ...context, blocks, movie: movie || undefined };
}

export type CapturedPage = ReturnType<typeof capturePage>;

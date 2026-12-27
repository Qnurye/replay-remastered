import { catalogLang } from '../../i18n/catalog-language';
import { APP_EDITION, APP_NAME } from '../../season';
import { fontFamilies } from '../../styles/font-stacks';
import type { RankedSong } from '../../types';
import type { CapturedPage } from '../compose-page';
import { posterTextWriter } from '../layout';
import type { ComparisonPane } from '../page';
import { fontOf, setText } from '../print';

export function lettering({ locale, heavy }: CapturedPage, measure: CanvasRenderingContext2D) {
  const fonts = fontFamilies(locale);
  const traditional = fontFamilies('zh-TW', 'catalog');
  const text = posterTextWriter([], fonts.body, '', heavy);
  const display = heavy ? fonts.heavy : fonts.display;
  const weight = heavy ? '900' : '';
  function line(value: string, x: number, y: number, width: number, size: number, options: {
    family?: string; weight?: string; right?: boolean; lines?: number; min?: number; opacity?: number;
  } = {}) {
    const { family, weight = '500', right, lines = 1, min, opacity = 1 } = options;
    const block = text(value, x, 0, width, size, family, '', right ? 'right' : 'left', lines, weight, min ?? Math.ceil(size * 0.65));
    block.maxLines = lines;
    block.y = y - block.height / 2;
    const fit = setText(measure, block);
    const font = fontOf(block.style, fit.size);
    const { letterSpacing } = measure;
    const advance = measure.measureText(fit.lines[0] ?? '').width;
    return {
      advance,
      draw(ctx: CanvasRenderingContext2D) {
        ctx.font = font;
        ctx.letterSpacing = letterSpacing;
        ctx.textAlign = block.align;
        ctx.textBaseline = 'middle';
        const alpha = ctx.globalAlpha;
        ctx.globalAlpha *= opacity;
        fit.lines.forEach((value, index) => ctx.fillText(value, fit.anchor, fit.centers[index], width));
        ctx.globalAlpha = alpha;
      },
    };
  }
  const name = line(APP_NAME.toLowerCase().replace(' ', ''), 23, 25, 125, 16, { weight: '900' });
  const edition = line(APP_EDITION.toLowerCase(), 27 + name.advance, 25, 160, 16, { opacity: 0.62 });
  function header(ctx: CanvasRenderingContext2D) {
    name.draw(ctx);
    edition.draw(ctx);
  }
  function songFont(song: RankedSong) {
    return catalogLang(locale, song.name, song.artistName) ? traditional.body : fonts.body;
  }
  function caption(song: RankedSong, mark: string, year?: number) {
    const identity = year !== undefined;
    const width = identity ? 250 : 262;
    const family = songFont(song);
    const title = line(song.name, 23, identity ? 436 : 404, width, identity ? 23 : 20, { weight: '700', family });
    const credit = [song.artistName, year && year > 0 ? year : ''].filter(Boolean).join(' / ');
    const artist = line(credit, 23, identity ? 465 : 428, width, 15, { family, opacity: 0.77 });
    const tag = line(mark, 27 + width, identity ? 452 : 415, 350 - width, identity ? 30 : 32, {
      family: display, weight, right: true,
    });
    return (ctx: CanvasRenderingContext2D) => {
      title.draw(ctx);
      artist.draw(ctx);
      tag.draw(ctx);
    };
  }
  function gapTitle(lead: string, years: string, unit: string) {
    const intro = line(lead, 23, 84, 150, 25, { weight: '700' });
    const x = lead ? 31 + intro.advance : 23;
    const value = line(years, x, 79, 112, 53, { family: display, weight });
    const end = x + value.advance + 8;
    const suffix = line(unit, end, 84, 377 - end, 25, { weight: '700' });
    return (ctx: CanvasRenderingContext2D) => {
      intro.draw(ctx);
      value.draw(ctx);
      suffix.draw(ctx);
    };
  }
  function paneCaption({ song, year, role }: ComparisonPane, right: boolean) {
    const family = songFont(song);
    const width = 166;
    const x = right ? 377 - width : 23;
    const date = line(String(year), 0, 416, 66, 22, { family: display, weight });
    const offset = date.advance + 6;
    const label = line(role, offset, 418, width - offset, 13, { weight: '600', min: 8 });
    const title = line(song.name, x, 445, width, 19, { family, weight: '700', right });
    const artist = line(song.artistName, x, 471, width, 14, { family, right, opacity: 0.75 });
    return (ctx: CanvasRenderingContext2D) => {
      ctx.save();
      ctx.translate(right ? 377 - offset - label.advance : x, 0);
      date.draw(ctx);
      label.draw(ctx);
      ctx.restore();
      title.draw(ctx);
      artist.draw(ctx);
    };
  }
  return { display, weight, line, header, caption, gapTitle, paneCaption };
}

export type Lettering = ReturnType<typeof lettering>;

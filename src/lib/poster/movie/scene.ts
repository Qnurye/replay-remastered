import { buildSlidePalette, hexToRgb, isDarkLuminance, luminanceRgb } from '../../color';
import { crateSlot } from '../../cover-geometry';
import { getLocaleMeta, t } from '../../i18n';
import { REPORT_YEAR } from '../../season';
import { prepareCanvasFonts } from '../../styles/canvas-fonts';
import { withCancellation } from '../../timeout';
import type { RankedSong } from '../../types';
import { chartPosition } from '../../report-tracks';
import type { CapturedPage } from '../compose-page';
import type { MovieStory, RibbonStory } from '../page';
import { posterFontRuns } from '../print';
import { angledCover, canvasContext, drawSquare, prepareArt, type AlbumArt } from './art';
import { lettering, type Lettering } from './lettering';
import {
  comparisonSeconds, comparisonSplit, identitySeconds, lerp, recordTurn,
  ribbonMotion, ribbonRoute, ribbonSeconds,
} from './timeline';

type Color = ReturnType<typeof hexToRgb>;
type Frame = (ctx: CanvasRenderingContext2D, seconds: number, previous?: number) => number | undefined;

function color(song: RankedSong) {
  return hexToRgb(buildSlidePalette(song.artwork).bg);
}

function backdrop(ctx: CanvasRenderingContext2D, a: Color, b: Color, t: number, lightX = 312) {
  const r = Math.round(lerp(a.r, b.r, t));
  const g = Math.round(lerp(a.g, b.g, t));
  const blue = Math.round(lerp(a.b, b.b, t));
  const dark = isDarkLuminance(luminanceRgb(r, g, blue));
  ctx.fillStyle = `rgb(${r},${g},${blue})`;
  ctx.fillRect(0, 0, 400, 500);
  const glow = ctx.createRadialGradient(lightX, 292, 0, lightX, 292, 290);
  glow.addColorStop(0, dark ? 'rgba(255,255,255,.19)' : 'rgba(255,255,255,.3)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 400, 500);
  ctx.fillStyle = dark ? '#fff' : '#141310';
}

function rail(ctx: CanvasRenderingContext2D, { bands }: RibbonStory, press: number, marker?: { at: number; opacity: number }) {
  const x = 23 + (marker?.at ?? 0) * 354;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(23, 458, 354, 20, 5);
  ctx.save();
  ctx.clip();
  for (const { hex, start, end } of bands) {
    ctx.fillStyle = hex;
    ctx.fillRect(23 + start * 354, 458, (end - start) * 354 + 0.5, 20);
  }
  if (marker && press > 0) {
    const light = ctx.createLinearGradient(x - 48, 0, x + 48, 0);
    light.addColorStop(0, 'rgba(255,255,255,0)');
    light.addColorStop(0.5, 'rgba(255,255,255,.34)');
    light.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = marker.opacity * press;
    ctx.fillStyle = light;
    ctx.fillRect(x - 48, 458, 96, 20);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (marker) {
    const w = 16 + 6 * press;
    const h = 32 + 6 * press;
    ctx.globalAlpha = marker.opacity;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, 468 - h / 2, w, h, w / 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,.82)';
    ctx.shadowColor = 'rgba(0,0,0,.8)';
    ctx.shadowBlur = 8;
    ctx.stroke();
  }
  ctx.restore();
}

function crate(ctx: CanvasRenderingContext2D, art: AlbumArt, position: number, press: number, turn: number) {
  const slots = art.covers.map((cover, index) => ({ cover, ...crateSlot(index - position) }))
    .filter(slot => Math.abs(slot.offset) < 3.5).sort((a, b) => a.depth - b.depth);
  for (const { cover, shift, depth, rotateY, scale, peek, shade } of slots) {
    const perspective = 820 / (820 - depth);
    const offset = shift * 196 * perspective;
    const size = 196 * scale * perspective;
    const angle = rotateY * Math.PI / 180;
    const half = size * Math.cos(angle) / 2;
    const taper = -Math.sin(angle) * size / 1640;
    const left = 200 + (offset - half) / (1 + taper);
    const right = 200 + (offset + half) / (1 - taper);
    if (right < -10 || left > 410) continue;
    const x = (left + right) / 2;
    const y = 266 - 6 * press * scale;
    if (peek > 0) drawSquare(ctx, art.disc, x + (55 + 10 * press) * peek, y, size * 0.93, 40 + turn + 24 * press);
    if (Math.abs(angle) < 0.01) drawSquare(ctx, cover, x, y, size, 0);
    else angledCover(ctx, cover, x, y, right - left, size, taper, shade);
  }
}

function shelf(page: CapturedPage, story: RibbonStory, route: ReturnType<typeof ribbonRoute>, type: Lettering, art: AlbumArt): Frame {
  const { minutes, minuteUnit } = story;
  const showYear = minutes === undefined && page.report.year !== REPORT_YEAR;
  const { display: family, weight, line } = type;
  const lead = minutes !== undefined
    ? line(t('slide01.heroLead', undefined, page.locale), 23, 64, 354, 20, { weight: '600' })
    : showYear ? line(t('slide01.heroYear', { year: page.report.year }, page.locale), 23, 66, 354, 20, { weight: '600' }) : null;
  const unit = line(minuteUnit, 0, 129, 100, 17, { weight: '600' });
  const value = minutes !== undefined
    ? line(minutes, 23, 112, 342 - unit.advance, page.heavy ? 70 : 74, { family, weight, min: 32 })
    : line(t('slide01.heroPlayer', undefined, page.locale), 23, showYear ? 123 : 99, 354, 44, { family, weight });
  const labels = route.tracks.map(song => {
    const rank = chartPosition(song);
    return { caption: type.caption(song, rank ? '#' + String(rank).padStart(2, '0') : ''), color: color(song) };
  });
  const { stops, marker } = route;
  return (ctx, seconds, previous) => {
    const { from, to, mix, position, press } = ribbonMotion(stops, seconds);
    if (!press && position === previous) return position;
    const travel = Math.abs((position - stops[0]) / (stops[1] - stops[0]));
    backdrop(ctx, labels[from].color, labels[to].color, mix, lerp(312, 88, travel));
    type.header(ctx);
    lead?.draw(ctx);
    value.draw(ctx);
    if (minutes !== undefined) {
      ctx.save();
      ctx.translate(35 + value.advance, 0);
      unit.draw(ctx);
      ctx.restore();
    }
    crate(ctx, art, position, press, 180 * travel);
    const nearest = Math.round(position);
    const offset = nearest - position;
    ctx.save();
    ctx.translate(12 * offset, 0);
    ctx.globalAlpha = 1 - 1.8 * offset * offset;
    labels[nearest].caption(ctx);
    ctx.restore();
    rail(ctx, story, press, marker(position));
    return press ? undefined : position;
  };
}

function comparison({ panes, heading, seam }: Extract<MovieStory, { kind: 'new-vs-old' }>, type: Lettering, art: AlbumArt): Frame {
  const title = type.gapTitle(...heading);
  const focus = seam >= 50 ? 0 : 1;
  const faces = panes.map((pane, index) => ({
    color: color(pane.song),
    caption: type.paneCaption(pane, index === 1),
  }));
  return (ctx, seconds, previous) => {
    const split = comparisonSplit(seam, seconds);
    if (split === previous) return split;
    const x = 66 + 268 * split;
    backdrop(ctx, faces[focus].color, faces[1 - focus].color, 0.2 * (focus === 0 ? 1 - split : split));
    type.header(ctx);
    title(ctx);
    for (const [index, face] of faces.entries()) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(index === 0 ? 0 : x, 0, index === 0 ? x : 400 - x, 500);
      ctx.clip();
      drawSquare(ctx, art.covers[index], 200, 254, 268, 0);
      ctx.restore();
      ctx.globalAlpha = lerp(0.68, 1, index === 0 ? split : 1 - split);
      face.caption(ctx);
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillRect(x - 0.7, 120, 1.4, 268);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(x, 254, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return split;
  };
}

function portrait(page: CapturedPage, story: Extract<MovieStory, { kind: 'identity' }>, type: Lettering, art: AlbumArt): Frame {
  const genre = story.genre && type.line(story.genre, 23, 79, 354, 44, { family: type.display, weight: type.weight, min: 21 });
  const reading = genre
    ? type.line(story.portraitLine, 23, 126, 354, 15, { lines: 2, min: 12 })
    : type.line(story.portraitLine, 23, 96, 354, 21, { lines: 3, min: 12 });
  const faces = [story.front, story.back].map(({ song, year, side }) => {
    const mark = t(side === 'a' ? 'slide09.sideAMark' : 'slide09.sideBMark', undefined, page.locale);
    return { color: color(song), caption: type.caption(song, mark, year) };
  });
  return (ctx, seconds, previous) => {
    const { split, swap, tint, turn, front, captions } = recordTurn(seconds);
    if (turn === previous) return turn;
    backdrop(ctx, faces[0].color, faces[1].color, tint);
    type.header(ctx);
    if (genre) genre.draw(ctx);
    reading.draw(ctx);
    drawSquare(ctx, art.disc, 234 - 50 * split, 271, 218 * (1 - 0.12 * split), -360 * turn);
    for (const i of [1 - front, front]) {
      const depth = i === 0 ? swap : 1 - swap;
      const x = 174 + lerp(-29 * depth, i === 0 ? -71 : 122, split);
      const y = 271 + lerp(6 * depth, i === 0 ? 8 : -7, split);
      const size = 218 * lerp(1 - 0.089 * depth, 0.78, split);
      const angle = lerp(-3 * depth, i === 0 ? -5 : 5, split);
      drawSquare(ctx, art.covers[i], x, y, size, angle);
    }
    for (const [i, opacity] of captions.entries()) {
      if (opacity === 0) continue;
      ctx.globalAlpha = opacity;
      faces[i].caption(ctx);
    }
    ctx.globalAlpha = 1;
    return turn;
  };
}

function composition(page: CapturedPage, story: MovieStory) {
  if (story.kind === 'color-ribbon') {
    const route = ribbonRoute(story);
    return {
      duration: ribbonSeconds,
      songs: route.tracks,
      layout: (type: Lettering, art: AlbumArt) => shelf(page, story, route, type, art),
    };
  }
  if (story.kind === 'new-vs-old') {
    return {
      duration: comparisonSeconds,
      songs: story.panes.map(pane => pane.song),
      layout: (type: Lettering, art: AlbumArt) => comparison(story, type, art),
    };
  }
  return {
    duration: identitySeconds,
    songs: [story.front.song, story.back.song],
    layout: (type: Lettering, art: AlbumArt) => portrait(page, story, type, art),
  };
}

export async function createScene(page: CapturedPage, signal: AbortSignal) {
  if (!page.movie) throw new Error('No movie for this page');
  const htmlLang = getLocaleMeta(page.locale).htmlLang;
  const { duration, songs, layout } = composition(page, page.movie);
  const art = await prepareArt(songs, page.report, signal);
  const measure = document.createElement('canvas');
  measure.lang = htmlLang;
  try {
    await withCancellation(prepareCanvasFonts(canvasContext(measure), posterFontRuns(page.blocks)), signal);
    return {
      duration,
      dispose: art.dispose,
      painter(canvas: HTMLCanvasElement) {
        canvas.lang = htmlLang;
        const ctx = canvasContext(canvas);
        ctx.setTransform(canvas.width / 400, 0, 0, canvas.height / 500, 0, 0);
        const draw = layout(lettering(page, ctx), art);
        let previous: number | undefined;
        return (seconds: number) => { previous = draw(ctx, seconds, previous); };
      },
    };
  } catch (error) {
    art.dispose();
    throw error;
  } finally {
    measure.width = measure.height = 0;
  }
}

export type MovieScene = Awaited<ReturnType<typeof createScene>>;

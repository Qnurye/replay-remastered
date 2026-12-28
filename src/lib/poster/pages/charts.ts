import { STICKER_FRAME, monthTicks as tickMonths, streamBands, streamLayout, streamTakeover } from '../../genre-stream';
import { formatMonth } from '../../i18n';
import { leaderCover, type MonthlyView } from '../../monthly-chart';
import type { GenreShift } from '../../types';
import type { BandTone } from '../../ui/band-tones';
import type { PosterPage } from '../page';

const LEFT = 72;
const WIDTH = 936;

function monthTicks(page: PosterPage, y: number, mark?: number) {
  for (const month of tickMonths(mark)) {
    const x = Math.max(0, WIDTH * month / 11 - 67);
    page.text(formatMonth(month + 1, page.locale), LEFT + x, y, 134, 32, {
      align: month === 0 ? 'left' : 'center',
      color: month === mark ? page.palette.textPrimary : page.palette.textSecondary,
      weight: month === mark ? '600' : '400',
    });
  }
}

interface GenreSeries {
  key: string;
  name: string;
  share: number[];
  tone?: BandTone | null;
  mono: number;
  albums: Parameters<typeof streamLayout>[2][number];
  minRoom: number;
}

export function genreSeasonsPoster(
  page: PosterPage, headline: string, series: GenreSeries[], labelWidths: number[], shift?: GenreShift | null,
) {
  page.headline(headline);
  const { bg, textPrimary } = page.palette;
  const top = 548;
  const scale = 3;
  const width = WIDTH / scale;
  const total = 348;
  const duel = shift ? 76 : 0;
  const gap = shift ? 10 : 0;
  const height = total - duel - gap;
  const takeover = shift && streamTakeover(shift.from.share, shift.to.share, shift.month, width, duel);
  const bands = streamBands(series.map(item => item.share), width, height);
  const widths = series.map((item, index) => {
    if (bands[index].label.room < item.minRoom * height) return 0;
    return Math.min(width * 0.46, labelWidths[index] || Array.from(item.name).length * 12 + 4);
  });
  const { labels, stickers } = streamLayout(bands, widths, series.map(item => item.albums), width, height, takeover?.x);
  const fill = (ctx: CanvasRenderingContext2D, { tone, mono }: GenreSeries, path: Path2D) => {
    ctx.fillStyle = tone?.fill ?? textPrimary;
    ctx.globalAlpha = tone ? 1 : mono / 100;
    ctx.fill(path);
    ctx.globalAlpha = 1;
  };
  page.draw(ctx => {
    ctx.translate(LEFT, top);
    ctx.scale(scale, scale);
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = bg;
    bands.forEach((band, index) => {
      const path = new Path2D(band.path);
      fill(ctx, series[index], path);
      ctx.stroke(path);
    });
    if (shift && takeover) {
      ctx.save();
      ctx.translate(0, height + gap);
      for (const side of ['from', 'to'] as const) {
        fill(ctx, series.find(item => item.key === shift[side].key)!, new Path2D(takeover[side]));
      }
      ctx.stroke(new Path2D(takeover.edges));
      ctx.restore();
      ctx.fillStyle = bg;
      ctx.fillRect(takeover.x - 3, -8, 6, total + 14);
      ctx.fillStyle = textPrimary;
      ctx.fillRect(takeover.x - 1, -8, 2, total + 14);
    }
    labels.forEach((label, index) => {
      if (!label) return;
      const { x, y, width, height } = label;
      const left = x - width / 2;
      if (bands[index].space(left, left + width).height >= height) return;
      ctx.fillStyle = series[index].tone?.fill ?? bg;
      ctx.beginPath();
      ctx.roundRect(left, y - height / 2, width, height, 4);
      ctx.fill();
    });
    ctx.fillStyle = '#fffaf1';
    for (const { x, y, tilt, side } of stickers.flat()) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt * Math.PI / 180);
      ctx.beginPath();
      ctx.roundRect(-side / 2, -side / 2, side, side, STICKER_FRAME.radius);
      ctx.fill();
      ctx.restore();
    }
  });

  series.forEach(({ name, tone }, index) => {
    const label = labels[index];
    if (label) {
      const { x, y, width, height } = label;
      page.text(name, LEFT + (x - width / 2) * scale, top + (y - height / 2) * scale, width * scale, 36,
        { align: 'center', weight: '600', color: tone?.ink ?? textPrimary, height: height * scale });
    }
    for (const { x, y, side, tilt, url } of stickers[index]) {
      const size = (side - 2 * STICKER_FRAME.inset) * scale;
      const radius = (STICKER_FRAME.radius - STICKER_FRAME.inset) * scale;
      page.cover({ url, bgColor: tone?.fill ?? bg }, LEFT + x * scale - size / 2, top + y * scale - size / 2,
        size, { rotation: tilt * Math.PI / 180, radius, rank: index + 1 });
    }
  });
  monthTicks(page, top + total * scale + 24, shift?.month);
}

interface PulsePoster {
  headline: string;
  title: string;
  view: MonthlyView;
  missing: string;
  month?: number;
}

export function yearPulsePoster(page: PosterPage, { headline, title, view, missing, month }: PulsePoster) {
  const { kind, rows } = view;
  const { textPrimary, textSecondary } = page.palette;
  const timed = kind === 'time';
  const pitch = Math.min(158, 1380 / rows.length);
  const side = Math.round(pitch * 0.76);
  const content = LEFT + 132;
  const end = LEFT + WIDTH;
  const top = 1014 - pitch * rows.length / 2;

  page.text(headline, LEFT, top - 154, WIDTH - (timed ? 0 : 300), 82, { family: 'display', height: 108, minSize: 52 });
  if (!timed) page.text(title, end - 280, top - 154, 280, 40, { height: 108, align: 'right', color: textSecondary });
  rows.forEach(({ month: index, label, time, leader }, order) => {
    const y = top + order * pitch + (pitch - side) / 2;
    const active = month === index;
    const weight = active ? '600' : '400';
    page.text(label, LEFT, y, 112, 35, { height: side, weight, color: textPrimary, minSize: 26 });
    if (time) {
      const width = Math.max(4, time.fraction * (end - content - 176));
      const height = Math.round(side * 0.62);
      page.draw(ctx => {
        ctx.fillStyle = textPrimary;
        ctx.globalAlpha = active ? 0.46 : 0.22;
        ctx.beginPath();
        ctx.roundRect(content, y + (side - height) / 2, width, height, 14);
        ctx.fill();
      });
      page.text(time.hours, content + width + 20, y, 156, 34, { height: side, minSize: 26, weight, color: textPrimary });
      return;
    }
    const name = content + (timed ? 0 : side + 28);
    if (!leader) {
      page.text(missing, name, y, end - name, 34, { height: side, color: textSecondary });
      return;
    }
    const cover = leaderCover(leader);
    const radius = kind === 'artists' ? side / 2 : 14;
    if (cover) {
      page.cover(cover, content, y, side, { radius, shadow: false });
      page.draw(ctx => {
        ctx.strokeStyle = textPrimary;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.24;
        ctx.roundRect(content + 1, y + 1, side - 2, side - 2, radius - 1);
        ctx.stroke();
      });
    } else {
      page.text(Array.from(leader.name)[0], content, y, side, 40, { height: side, align: 'center' });
    }
    const { artistName } = leader;
    const nameHeight = artistName ? Math.round(side * 0.56) : side;
    page.text(leader.name, name, y, end - name, 36, {
      height: nameHeight, weight: active ? '700' : '500', lines: 1, minSize: 36, catalogContext: artistName ?? '',
    });
    if (artistName) {
      page.text(artistName, name, y + nameHeight, end - name, 27, {
        height: side - nameHeight, lines: 1, minSize: 27, color: textSecondary, catalogContext: leader.name,
      });
    }
  });
}

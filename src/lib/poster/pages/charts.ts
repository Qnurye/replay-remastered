import { STICKER_FRAME, streamBands, streamLayout } from '../../genre-stream';
import { formatMonth, quoteTitle, t } from '../../i18n';
import { monthName } from '../../i18n/listening-copy';
import type { monthlySongs } from '../../listening-insights';
import type { monthlyLeaders } from '../../monthly-leaders';
import type { BandTone } from '../../ui/band-tones';
import type { PosterPage } from '../page';
import { chartMinutes } from './chart-clock';

const LEFT = 72;
const WIDTH = 936;

function monthTicks(page: PosterPage, y: number, selected?: number) {
  const ticks = [0, 3, 6, 9];
  if (selected !== undefined && !ticks.includes(selected)) ticks.push(selected);
  for (const month of ticks) {
    const active = month === selected;
    if (!active && selected !== undefined && Math.abs(month - selected) === 1) continue;
    const position = selected === undefined ? month / 11 : (month + 0.5) / 12;
    const width = selected !== undefined && (month === 0 || month === 11) ? WIDTH / 12 : 134;
    const x = Math.max(0, WIDTH * position - width / 2);
    page.text(formatMonth(month + 1, page.locale), LEFT + x, y, width, 32, {
      align: position === 0 ? 'left' : 'center',
      color: active ? page.palette.textPrimary : page.palette.textSecondary,
      weight: active ? '600' : '400',
    });
  }
}

interface GenreSeries {
  name: string;
  share: number[];
  tone?: BandTone | null;
  mono: number;
  albums: Parameters<typeof streamLayout>[2][number];
  minRoom: number;
}

export function genreSeasonsPoster(page: PosterPage, headline: string, series: GenreSeries[], labelWidths: number[]) {
  page.headline(headline);
  const { bg, textPrimary } = page.palette;
  const top = 548;
  const scale = 3;
  const width = WIDTH / scale;
  const height = 348;
  const bands = streamBands(series.map(item => item.share), width, height);
  const widths = series.map((item, index) => {
    if (bands[index].label.room < item.minRoom * height) return 0;
    return Math.min(width * 0.46, labelWidths[index] || Array.from(item.name).length * 12 + 4);
  });
  const { labels, stickers } = streamLayout(bands, widths, series.map(item => item.albums), width, height);
  page.draw(ctx => {
    ctx.translate(LEFT, top);
    ctx.scale(scale, scale);
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = bg;
    bands.forEach((band, index) => {
      const { tone, mono } = series[index];
      const path = new Path2D(band.path);
      ctx.fillStyle = tone?.fill ?? textPrimary;
      ctx.globalAlpha = tone ? 1 : mono / 100;
      ctx.fill(path);
      ctx.globalAlpha = 1;
      ctx.stroke(path);
    });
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
  monthTicks(page, top + height * scale + 24);
}

interface PulsePoster {
  headline: string;
  note?: string;
  levels: number[];
  peak: number | null;
  month: number;
  ms?: number;
  leader: ReturnType<typeof monthlyLeaders>[number];
  highlights: ReturnType<typeof monthlySongs>;
  selectable: number[];
}

function monthlyBars(page: PosterPage, { levels, month, peak }: PulsePoster, bottom: number) {
  const column = WIDTH / 12;
  const ink = page.palette.textPrimary;
  page.draw(ctx => {
    ctx.fillStyle = ink;
    levels.forEach((level, index) => {
      const height = level * (bottom - 536);
      if (!height) return;
      ctx.globalAlpha = index === month ? 1 : index === peak ? 0.62 : 0.3;
      ctx.beginPath();
      ctx.roundRect(LEFT + (index + 0.22) * column, bottom - height, column * 0.56, height, 8);
      ctx.fill();
    });
  });
  monthTicks(page, bottom + 24, month);
}

function monthlyCovers(page: PosterPage, { selectable, month, highlights }: PulsePoster, bottom: number) {
  const radius = 10;
  const outlineOffset = 8;
  const rows = Math.ceil(selectable.length / 6);
  const columns = Math.ceil(selectable.length / rows);
  const side = Math.min(276, WIDTH / columns - 30);
  const stride = side + 30;
  const top = (536 + bottom + 64 - rows * (side + 80)) / 2;
  selectable.forEach((index, order) => {
    const row = Math.floor(order / columns);
    const count = Math.min(columns, selectable.length - row * columns);
    const x = 540 - count * stride / 2 + order % columns * stride + 15;
    const y = top + row * (side + 80);
    const active = month === index;
    if (active) {
      const ink = page.palette.textPrimary;
      page.draw(ctx => {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        const span = side + 2 * outlineOffset;
        ctx.roundRect(x - outlineOffset, y - outlineOffset, span, span, radius + outlineOffset);
        ctx.stroke();
      });
    }
    page.cover(highlights.get(index)!.artwork, x, y, side, { radius, rank: index + 1 });
    page.text(formatMonth(index + 1, page.locale), x, y + side + 14, side, 32, {
      align: 'center', weight: active ? '600' : '400', color: active ? page.palette.textPrimary : page.palette.textSecondary,
    });
  });
}

export function yearPulsePoster(page: PosterPage, state: PulsePoster) {
  const { locale, palette } = page;
  const { headline, note, month, levels, highlights, leader, ms } = state;
  const song = highlights.get(month);
  const leaders: [string, string][] = [];
  if (leader.artist) leaders.push([t('slide04.topArtist', undefined, locale), leader.artist]);
  if (leader.album) leaders.push([t('slide04.topAlbum', undefined, locale), leader.album]);
  const top = 1600 - (song ? 286 : 0) - leaders.length * 80;
  page.headline(headline, note);
  if (levels.length) monthlyBars(page, state, top - 148);
  else monthlyCovers(page, state, top - 148);

  const name = monthName(month, locale);
  const caption = song ? t('pulse.monthTop', { month: name }, locale) : name;
  page.text(caption, LEFT, top, ms ? 570 : WIDTH, 46, { weight: '600', height: 60 });
  if (ms) page.text(chartMinutes(ms, locale), 656, top, 352, 41, { align: 'right', height: 60 });
  if (song) {
    page.cover(song.artwork, LEFT, top + 92, 236, { radius: 16, shadow: true, rank: month + 1 });
    page.text(quoteTitle(song.name, locale), 350, top + 96, 658, 56, { catalogContext: song.artistName, lines: 2, height: 148, weight: '600' });
    page.text(song.artistName, 350, top + 256, 658, 40, { catalogContext: song.name, color: palette.textSecondary, height: 72, lines: 2 });
  }
  const start = top + (song ? 378 : 92);
  leaders.forEach(([label, value], index) => {
    const y = start + index * 80;
    page.text(label, LEFT, y, 270, 35, { height: 64, color: palette.textSecondary });
    page.text(value, 362, y, 646, 40, { height: 64, lines: 2, weight: '500', align: 'right' });
  });
}

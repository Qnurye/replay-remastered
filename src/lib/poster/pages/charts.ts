import { STICKER_FRAME, streamBands, streamLayout } from '../../genre-stream';
import { formatMonth, quoteTitle, t } from '../../i18n';
import { monthName } from '../../i18n/listening-copy';
import type { monthlySongs } from '../../listening-insights';
import type { monthlyLeaders } from '../../monthly-leaders';
import type { MonthlySpotlight } from '../../monthly-spotlight';
import type { BandTone } from '../../ui/band-tones';
import { posterCaption, type PosterPage } from '../page';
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
  spotlights: readonly (MonthlySpotlight | undefined)[];
}

const PULSE_TOP = 508;
const PULSE_BOTTOM = 1704;
const MONTH_GAP = 18;
const READOUT_COVER = 196;
const READOUT_TITLE = 68;
const TRACK_HEIGHT = 124;
const LEADER_GAP = 24;
const LEADER_HEIGHT = 44;

function monthlyBars(page: PosterPage, { levels, month, peak }: PulsePoster, bottom: number) {
  const column = WIDTH / 12;
  const ink = page.palette.textPrimary;
  page.draw(ctx => {
    ctx.fillStyle = ink;
    levels.forEach((level, index) => {
      const height = level * (bottom - PULSE_TOP);
      if (!height) return;
      ctx.globalAlpha = index === month ? 1 : index === peak ? 0.62 : 0.3;
      ctx.beginPath();
      ctx.roundRect(LEFT + (index + 0.22) * column, bottom - height, column * 0.56, height, 8);
      ctx.fill();
    });
  });
  monthTicks(page, bottom + 24, month);
}

function monthlyWinnerGrid(
  page: PosterPage,
  winners: { index: number; winner: MonthlySpotlight }[],
  { rows, pitch, top, month }: { rows: number; pitch: number; top: number; month: number },
) {
  const { locale, palette } = page;
  const radius = 10;
  const outline = 6;
  const gutter = 48;
  const columns = Math.ceil(winners.length / rows);
  const width = (WIDTH - (columns - 1) * gutter) / columns;
  const side = pitch - MONTH_GAP;
  const caption = Math.max(26, Math.round(side * 0.26));
  const line = Math.ceil(caption * 1.2);
  winners.forEach(({ index, winner }, order) => {
    const { kind, name, artistName, artwork } = winner;
    const x = LEFT + Math.floor(order / rows) * (width + gutter);
    const y = top + order % rows * pitch;
    const active = index === month;
    if (active) {
      page.draw(ctx => {
        ctx.strokeStyle = palette.textPrimary;
        ctx.lineWidth = 4;
        ctx.beginPath();
        const span = side + 2 * outline;
        ctx.roundRect(x - outline, y - outline, span, span, radius + outline);
        ctx.stroke();
      });
    }
    page.cover(artwork ?? { url: '', bgColor: palette.bg }, x, y, side, { radius, rank: index + 1 });
    const left = x + side + 20;
    const label = kind === 'song' ? '' : t(kind === 'artist' ? 'pulse.artist' : 'pulse.album', undefined, locale);
    page.text(posterCaption(formatMonth(index + 1, locale), label), left, y, width - side - 20, caption, {
      height: line, minSize: 20, weight: active ? '600' : '400', color: active ? palette.textPrimary : palette.textSecondary,
    });
    page.text(kind === 'song' ? quoteTitle(name, locale) : name, left, y + line, width - side - 20, columns === 2 ? 28 : Math.round(side * 0.35), {
      catalogContext: artistName ?? '', height: side - line, lines: 2, minSize: 25, weight: '600',
    });
  });
}

function readoutTop({ month, leader, highlights }: PulsePoster) {
  const leaderHeight = (Number(Boolean(leader.artist)) + Number(Boolean(leader.album))) * LEADER_HEIGHT;
  const height = highlights.has(month) ? Math.max(READOUT_COVER, TRACK_HEIGHT + LEADER_GAP + leaderHeight) : leaderHeight;
  return PULSE_BOTTOM - READOUT_TITLE - height;
}

function monthReadout(page: PosterPage, { month, ms, leader, highlights }: PulsePoster, top: number) {
  const { locale, palette } = page;
  const song = highlights.get(month);
  const leaders: [string, string][] = [];
  if (leader.artist) leaders.push([t('pulse.artist', undefined, locale), leader.artist]);
  if (leader.album) leaders.push([t('pulse.album', undefined, locale), leader.album]);
  const name = monthName(month, locale);
  const caption = song ? t('pulse.monthTop', { month: name }, locale) : name;
  page.text(caption, LEFT, top, ms ? 570 : WIDTH, 42, { weight: '600', height: 56 });
  if (ms) page.text(chartMinutes(ms, locale), 656, top, 352, 38, { align: 'right', height: 56 });
  const start = top + READOUT_TITLE;
  const left = song ? LEFT + READOUT_COVER + 28 : LEFT;
  const width = LEFT + WIDTH - left;
  if (song) {
    page.cover(song.artwork, LEFT, start, READOUT_COVER, { radius: 16, shadow: true, rank: month + 1 });
    page.text(quoteTitle(song.name, locale), left, start, width, 44, {
      catalogContext: song.artistName, lines: 2, height: 84, minSize: 28, weight: '600',
    });
    page.text(song.artistName, left, start + 84, width, 30, {
      catalogContext: song.name, color: palette.textSecondary, height: 40, minSize: 24,
    });
  }
  leaders.forEach(([label, value], index) => {
    const y = start + (song ? TRACK_HEIGHT + LEADER_GAP : 0) + index * LEADER_HEIGHT;
    page.text(label, left, y, 200, 28, { height: LEADER_HEIGHT, minSize: 24, color: palette.textSecondary });
    page.text(value, left + 216, y, width - 216, 28, { height: LEADER_HEIGHT, minSize: 24, weight: '500', align: 'right' });
  });
}

export function yearPulsePoster(page: PosterPage, state: PulsePoster) {
  const { headline, note, month, levels, spotlights } = state;
  page.headline(headline, note);
  const winners = spotlights.flatMap((winner, index) => winner ? [{ index, winner }] : []);
  const readout = readoutTop(state);
  const bottom = readout - 56;
  const rows = winners.length > 6 ? Math.ceil(winners.length / 2) : winners.length;
  const room = bottom - PULSE_TOP + MONTH_GAP;
  const pitch = levels.length ? 110 : Math.min(winners.length > 6 ? 142 : 158, Math.floor(room / Math.max(rows, 1)));
  const height = rows * pitch;
  const top = levels.length ? bottom + MONTH_GAP - height : PULSE_TOP + (room - height) / 2;
  if (levels.length) monthlyBars(page, state, top - (rows ? 92 : 110));
  if (rows) monthlyWinnerGrid(page, winners, { rows, pitch, top, month });
  monthReadout(page, state, readout);
}

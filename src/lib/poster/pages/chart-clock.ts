import { formatNumber, t, type Locale } from '../../i18n';
import { listeningNotes } from '../../i18n/listening-notes';
import type { clockSelection, peakPeriod } from '../../listening-insights';
import type { PosterPage } from '../page';

export const CENTER = 120;
export const INNER = 60;
export const MOON_PATH = 'M3.2 -6.4a6.6 6.6 0 1 0 3.4 11.2A7.6 7.6 0 0 1 3.2 -6.4Z';
const REACH = 52;
const MIN_REACH = 3;

export function chartMinutes(ms: number, locale: Locale) {
  const value = ms > 0 && ms < 60000 ? '<1' : formatNumber(Math.round(ms / 60000), locale);
  return t('facts.minutesUnit', { value }, locale);
}

export function clockSpokes(hours: readonly number[]) {
  const loudest = Math.max(...hours, 1);
  return hours.map((ms, hour) => {
    const angle = hour / 24 * Math.PI * 2;
    const outer = INNER + Math.max(MIN_REACH, ms / loudest * REACH);
    const point = (radius: number) => [CENTER + radius * Math.sin(angle), CENTER - radius * Math.cos(angle)] as const;
    const [x1, y1] = point(INNER);
    const [x2, y2] = point(outer);
    return { hour, x1, y1, x2, y2 };
  });
}

interface ClockPoster {
  headline: string;
  period: ReturnType<typeof peakPeriod>;
  peakHour: number;
  spokes: ReturnType<typeof clockSpokes>;
  selected: number[];
  range: string;
  arcStart: number;
  result: ReturnType<typeof clockSelection>;
}

export function listeningClockPoster(page: PosterPage, state: ClockPoster) {
  const { headline, period, peakHour, spokes, selected, range, arcStart, result } = state;
  const { locale, palette } = page;
  const peak = selected.length === 1 && selected[0] === peakHour;
  page.headline(peak ? headline : t('chapter.listening-clock', undefined, locale),
    peak && period ? listeningNotes[locale][period] : undefined);

  const scale = result.songs.length === 3 ? 3.05 : result.songs.length ? 3.4 : 3.8;
  const cy = result.songs.length ? 504 + 130 * scale : 1090;
  const start = arcStart * Math.PI / 180;
  const end = start + selected.length * Math.PI / 12;
  page.draw(ctx => {
    ctx.translate(540, cy);
    ctx.scale(scale, scale);
    ctx.translate(-CENTER, -CENTER);
    ctx.strokeStyle = palette.textPrimary;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.15;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, INNER - 10, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, INNER - 10, start, end);
    ctx.stroke();
    ctx.lineWidth = 7;
    for (const { hour, x1, y1, x2, y2 } of spokes) {
      ctx.globalAlpha = selected.includes(hour) ? 1 : 0.34;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.3;
    ctx.translate(CENTER, CENTER - 33);
    ctx.stroke(new Path2D(MOON_PATH));
    ctx.translate(0, 66);
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, 2 * Math.PI);
    for (let turn = 0; turn < 8; turn++) {
      ctx.moveTo(0, -6);
      ctx.lineTo(0, -8.4);
      ctx.rotate(Math.PI / 4);
    }
    ctx.stroke();
  });

  const tick = 123 * scale;
  for (const [hour, x, y] of [[0, 0, -tick], [6, tick, 0], [12, 0, tick], [18, -tick, 0]]) {
    page.text(String(hour).padStart(2, '0'), 540 + x - 30, cy + y - 20, 60, 30,
      { family: 'mono', align: 'center', height: 40, color: palette.textSecondary });
  }
  const width = 90 * scale;
  page.text(range, 540 - width / 2, cy - 53, width, 41, { weight: '600', align: 'center', height: 54, minSize: 22 });
  page.text(chartMinutes(result.ms, locale), 540 - width / 2, cy + 6, width, 34, { align: 'center' });

  const top = cy + 130 * scale + 32;
  result.songs.forEach(({ song, ms }, index) => {
    const height = result.songs.length === 3 ? 138 : 156;
    page.row({
      leading: String(index + 1).padStart(2, '0'),
      title: song.name,
      detail: song.artistName || song.albumName,
      trailing: chartMinutes(ms, locale),
    }, top + index * height, height);
  });
}

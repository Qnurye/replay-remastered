import { APP_TITLE } from './season';

export interface Sleeve {
  year: number;
  rank: number;
  side: 'A' | 'B';
  colors: string[];
  label: string;
}

const paper = '#f3ebd9';
const ink = '#201c19';
const display = '"Instrument Serif", Georgia, serif';
const mono = '"IBM Plex Mono", "SFMono-Regular", monospace';

export function rankLabel(rank: number) {
  return '#' + String(rank).padStart(2, '0');
}

export function printSleeve(ctx: CanvasRenderingContext2D, sleeve: Sleeve, x: number, y: number, size: number) {
  const { colors, side, year, rank, label } = sleeve;
  const tau = Math.PI * 2;
  const negative = side === 'B';
  const background = negative ? ink : paper;
  const foreground = negative ? paper : ink;
  const serial = String(year).slice(-2);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 1000, size / 1000);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.fillStyle = foreground;
  ctx.textBaseline = 'middle';
  ctx.font = `500 31px ${mono}`;
  ctx.textAlign = 'left';
  ctx.fillText(APP_TITLE.toUpperCase(), 43, 57);
  ctx.textAlign = 'right';
  ctx.fillText(String(year), 957, 57);
  ctx.fillRect(43, 92, 914, 2.5);
  ctx.fillRect(43, 904, 914, 2.5);
  ctx.fillText(`RR–${serial} / ${side}`, 957, 944);
  ctx.textAlign = 'left';
  ctx.fillText('STEREO', 43, 944);
  ctx.translate(500, 499);

  const circle = (radius: number, color: string) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  };
  circle(375, foreground);
  const count = Math.max(colors.length, 1);
  const rotation = -Math.PI / 2 + (negative ? Math.PI : 0);
  const angle = tau / count;
  for (let i = 0; i < count; i++) {
    const start = rotation + i * angle;
    ctx.fillStyle = colors[i] ?? label;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 369, start, start + angle + 0.003);
    ctx.closePath();
    ctx.fill();
  }
  for (let r = 208; r < 368; r += 5) {
    ctx.strokeStyle = r % 40 === 3 ? 'rgba(0,0,0,.35)' : 'rgba(255,249,221,.23)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, tau);
    ctx.stroke();
  }
  circle(207, ink);
  circle(201, label);
  circle(183, background);
  ctx.fillStyle = foreground;
  ctx.textAlign = 'center';
  ctx.font = `400 ${rank >= 100 ? 140 : 166}px ${display}`;
  ctx.fillText(rankLabel(rank), 0, 4, 300);
  ctx.restore();
}

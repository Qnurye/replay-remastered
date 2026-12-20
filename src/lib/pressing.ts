import { hexToRgb, normalizeHex } from './color';
import { APP_TITLE } from './season';

export interface Sleeve {
  year: number;
  rank: number;
  side: 'A' | 'B';
  colors: string[];
  label: string;
}

export interface SleeveRenderOptions {
  phase?: number;
  breathe?: number;
  pointerX?: number;
  pointerY?: number;
  energy?: number;
}

const paper = '#f3ebd9';
const ink = '#201c19';
const display = '"Instrument Serif", Georgia, serif';
const tau = Math.PI * 2;
const origin = { x: 500, y: 499 };
const rim = 375;
const wheel = 369;
const hub = 207;
const swellDepth = 5;
const rippleDepth = 1.4;

const titleFont = `italic 400 50px ${display}`;
const rankFont = (rank: number) => `400 ${rank >= 100 ? 140 : 166}px ${display}`;

export const SLEEVE_FONTS = [titleFont, rankFont(1)];
export const RESTING_LIGHT = { x: 0.3, y: 0.2 };

export function rankLabel(rank: number) {
  return '#' + String(rank).padStart(2, '0');
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

function tint(hex: string, alpha: number) {
  const { r, g, b } = hexToRgb(normalizeHex(hex));
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

interface Light {
  x: number;
  y: number;
  angle: number;
}

function lightFrom(options: SleeveRenderOptions): Light {
  const x = (options.pointerX ?? RESTING_LIGHT.x) * 1000 - origin.x;
  const y = (options.pointerY ?? RESTING_LIGHT.y) * 1000 - origin.y;
  return { x, y, angle: Math.atan2(y, x) };
}

function paintDepth(ctx: CanvasRenderingContext2D, label: string, light: Light, breathe: number, energy: number) {
  const dx = -Math.cos(light.angle) * 12;
  const dy = -Math.sin(light.angle) * 12 + 7;
  const shade = ctx.createRadialGradient(dx, dy, rim - 14, dx, dy, rim + 62);
  shade.addColorStop(0, 'rgba(38, 24, 14, 0.2)');
  shade.addColorStop(1, 'rgba(38, 24, 14, 0)');
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.arc(dx, dy, rim + 62, 0, tau);
  ctx.fill();

  const reach = rim + 96 + breathe * 14 + energy * 18;
  const glow = ctx.createRadialGradient(0, 0, rim - 6, 0, 0, reach);
  glow.addColorStop(0, tint(label, 0.1 + breathe * 0.05 + energy * 0.12));
  glow.addColorStop(1, tint(label, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, reach, 0, tau);
  ctx.fill();
}

function traceGrooveBand(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.arc(0, 0, wheel, 0, tau);
  ctx.arc(0, 0, hub, 0, tau, true);
}

function paintSheen(ctx: CanvasRenderingContext2D, light: Light, energy: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  if (typeof ctx.createConicGradient === 'function') {
    const peak = 0.2 + energy * 0.26;
    const warm = `rgba(255, 244, 224, ${peak.toFixed(3)})`;
    const peach = `rgba(255, 206, 168, ${(peak * 0.42).toFixed(3)})`;
    const sage = `rgba(204, 232, 220, ${(peak * 0.36).toFixed(3)})`;
    const dark = 'rgba(255, 244, 224, 0)';
    const sheen = ctx.createConicGradient(light.angle, 0, 0);
    const stops: [number, string][] = [
      [0, warm], [0.05, peach], [0.13, dark], [0.37, dark], [0.45, sage],
      [0.5, warm], [0.55, peach], [0.63, dark], [0.87, dark], [0.95, sage], [1, warm],
    ];
    for (const [offset, color] of stops) sheen.addColorStop(offset, color);
    ctx.fillStyle = sheen;
    traceGrooveBand(ctx);
    ctx.fill();
  }
  const spot = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, 300);
  spot.addColorStop(0, `rgba(255, 240, 214, ${(0.1 + energy * 0.2).toFixed(3)})`);
  spot.addColorStop(1, 'rgba(255, 240, 214, 0)');
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.arc(0, 0, wheel, 0, tau);
  ctx.fill();
  ctx.restore();
}

export function printSleeve(
  ctx: CanvasRenderingContext2D,
  sleeve: Sleeve,
  x: number,
  y: number,
  size: number,
  options?: SleeveRenderOptions,
) {
  const { colors, side, rank, label } = sleeve;
  const negative = side === 'B';
  const background = negative ? ink : paper;
  const foreground = negative ? paper : ink;
  const phase = options?.phase ?? 0;
  const breathe = unit(options?.breathe ?? 0);
  const energy = unit(options?.energy ?? 0);
  const light = options ? lightFrom(options) : undefined;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 1000, size / 1000);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.fillStyle = foreground;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = titleFont;
  ctx.fillText(APP_TITLE, 43, 66, 914);
  ctx.translate(origin.x, origin.y);

  if (light) paintDepth(ctx, label, light, breathe, energy);

  const circle = (radius: number, color: string) => {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.fillStyle = color;
    ctx.fill();
  };
  circle(rim, foreground);
  const count = Math.max(colors.length, 1);
  const rotation = -Math.PI / 2 + (negative ? Math.PI : 0) + phase;
  const step = tau / count;
  for (let i = 0; i < count; i++) {
    const start = rotation + i * step;
    const swell = breathe * swellDepth * (0.5 + 0.5 * Math.sin((i / count) * tau * 3 + phase * 2));
    ctx.fillStyle = colors[i] ?? label;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, wheel - swell, start, start + step + 0.003);
    ctx.closePath();
    ctx.fill();
  }
  for (let r = hub + 1; r < wheel - 1; r += 5) {
    const ripple = breathe * rippleDepth * Math.sin(r * 0.11 - phase * 6);
    ctx.strokeStyle = r % 40 === 3 ? 'rgba(0,0,0,.35)' : 'rgba(255,249,221,.23)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 0, r + ripple, 0, tau);
    ctx.stroke();
  }

  if (light) paintSheen(ctx, light, energy);

  circle(hub, ink);
  circle(201, label);
  circle(183, background);
  ctx.fillStyle = foreground;
  ctx.textAlign = 'center';
  ctx.font = rankFont(rank);
  ctx.fillText(rankLabel(rank), 0, 4, 300);
  ctx.restore();
}

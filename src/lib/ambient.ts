import { hexToRgb } from './color-rgb';
import { concreteThemeColor } from './theme-color';
import type { SlidePalette } from './types';

export function mixHex(first: string, second: string, ratio: number): string {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  const t = Math.min(1, Math.max(0, ratio));
  const r = Math.round(a.r * t + b.r * (1 - t));
  const g = Math.round(a.g * t + b.g * (1 - t));
  const bl = Math.round(a.b * t + b.b * (1 - t));
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

export type Stops = readonly [bg: string, a: string, b: string, c: string];

export function gradientStops(target: SlidePalette): Stops {
  const bg = concreteThemeColor(target.bg);
  const a = mixHex(target.sourceBg || target.accent, bg, 0.44);
  const b = mixHex(target.accent, bg, 0.32);
  const c = mixHex(bg, target.isDark ? '#ffffff' : '#000000', 0.78);
  return [bg, a, b, c];
}

const pools = [
  { stop: 1, x: 22, y: 16, w: 78, h: 58, fade: 64 },
  { stop: 2, x: 84, y: 46, w: 74, h: 62, fade: 66 },
  { stop: 3, x: 30, y: 70, w: 80, h: 48, fade: 62 },
] as const;

const fadeStart = 54;
const fadeEnd = 82;

export function buildGradientStyle(stops: Stops) {
  const fade = `linear-gradient(to bottom, transparent ${fadeStart}%, ${stops[0]} ${fadeEnd}%)`;
  const layers = pools.map(({ stop, x, y, w, h, fade }) =>
    `radial-gradient(ellipse ${w}% ${h}% at ${x}% ${y}%, ${stops[stop]} 0%, transparent ${fade}%)`);
  return `background-color: ${stops[0]}; background-image: ${[fade, ...layers].join(', ')};`;
}

export function paintGradient(ctx: CanvasRenderingContext2D, palette: SlidePalette, width: number, height: number) {
  const colors = gradientStops(palette);
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, width, height);
  for (const { stop, x, y, w, h, fade } of [...pools].reverse()) {
    ctx.save();
    ctx.translate(width * x / 100, height * y / 100);
    ctx.scale(width * w / 100, height * h / 100);
    const radius = fade / 100;
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    light.addColorStop(0, colors[stop]);
    light.addColorStop(1, colors[stop] + '00');
    ctx.fillStyle = light;
    ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
    ctx.restore();
  }
  const fade = ctx.createLinearGradient(0, height * fadeStart / 100, 0, height * fadeEnd / 100);
  fade.addColorStop(0, colors[0] + '00');
  fade.addColorStop(1, colors[0]);
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, width, height);
}

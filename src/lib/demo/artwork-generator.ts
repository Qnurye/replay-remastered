import { catalogLabel } from '../copy/display-text';
import { chineseLocale } from '../i18n/chinese';
import { catalogScript } from '../i18n/catalog-language';
import { traditionalSystemFonts } from '../styles/font-stacks';
import type { ResolvedArtwork } from '../types';

export type ArtworkPalette = Omit<ResolvedArtwork, 'url'>;

export const ARTWORK_SIZE = 600;

export const ARTWORK_MOTIFS = [
  'bauhaus',
  'grooves',
  'swiss',
  'contour',
  'riso',
  'monolith',
  'horizon',
  'quiet',
  'botanical',
  'halftone',
  'kinetic',
] as const;

export type ArtworkMotif = (typeof ARTWORK_MOTIFS)[number];

interface Ink {
  bg: string;
  primary: string;
  secondary: string;
  muted: string;
  tint: string;
  isDark: boolean;
}

interface MotifContext {
  rand: () => number;
  ink: Ink;
  title: string;
  artist: string;
}

function artworkLanguage(title: string, artist: string, locale?: string): keyof typeof artworkFonts {
  const text = title + artist;
  const script = catalogScript(text);
  if (script === 'ja' || script === 'ko') return script;
  if (!script && !/\p{Script=Han}/u.test(text)) return 'und';
  const language = locale || globalThis.document?.documentElement?.lang || globalThis.navigator?.language || '';
  if (language.startsWith('ja')) return 'ja';
  if (language.startsWith('ko')) return 'ko';
  return script || (chineseLocale(language) === 'zh-TW' ? 'zh-Hant' : 'zh-Hans');
}

const artworkFonts = {
  'zh-Hant': traditionalSystemFonts.map(name => `'${name}'`).join(','),
  'zh-Hans': "'PingFang SC','Microsoft YaHei','Noto Sans CJK SC','PingFang TC'",
  ja: "'Hiragino Sans','Yu Gothic','Noto Sans CJK JP'",
  ko: "'Apple SD Gothic Neo','Malgun Gothic','Noto Sans CJK KR'",
  und: 'system-ui',
};

const cache = new Map<string, string>();
const LINEAR_LUT = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const u = i / 255;
  LINEAR_LUT[i] = u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4;
}

const CONTOUR_STEPS = 40;
const CONTOUR_ANGLES = new Float64Array(CONTOUR_STEPS + 1);
const CONTOUR_COS = new Float64Array(CONTOUR_STEPS + 1);
const CONTOUR_SIN = new Float64Array(CONTOUR_STEPS + 1);
for (let step = 0; step <= CONTOUR_STEPS; step++) {
  const angle = (step / CONTOUR_STEPS) * Math.PI * 2;
  CONTOUR_ANGLES[step] = angle;
  CONTOUR_COS[step] = Math.cos(angle);
  CONTOUR_SIN[step] = Math.sin(angle) * 0.86;
}

const HEX_DIGITS = '0123456789abcdef';
const SVG_URI_ESCAPE: Record<string, string> = {
  '%': '%25',
  '#': '%23',
  '"': '%22',
  '<': '%3C',
  '>': '%3E',
  '?': '%3F',
};

function encodeSvgUri(svg: string): string {
  return svg.replace(/[%#"<>?]/g, (ch) => SVG_URI_ESCAPE[ch]);
}

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function toHex(value: string): string {
  const cleaned = value.trim().replace(/^#/, '').toLowerCase();
  return /^[0-9a-f]{6}$/.test(cleaned) ? `#${cleaned}` : '#1c1a18';
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(toHex(hex).slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const cr = Math.round(Math.min(255, Math.max(0, r)));
  const cg = Math.round(Math.min(255, Math.max(0, g)));
  const cb = Math.round(Math.min(255, Math.max(0, b)));
  return `#${HEX_DIGITS[cr >> 4]}${HEX_DIGITS[cr & 15]}${HEX_DIGITS[cg >> 4]}${HEX_DIGITS[cg & 15]}${HEX_DIGITS[cb >> 4]}${HEX_DIGITS[cb & 15]}`;
}

export function mixHex(from: string, to: string, amount: number): string {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return rgbToHex([
    a[0] + (b[0] - a[0]) * amount,
    a[1] + (b[1] - a[1]) * amount,
    a[2] + (b[2] - a[2]) * amount,
  ]);
}

function rgbLuminance(r: number, g: number, b: number): number {
  return 0.2126 * LINEAR_LUT[r] + 0.7152 * LINEAR_LUT[g] + 0.0722 * LINEAR_LUT[b];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return rgbLuminance(r, g, b);
}

function contrastLum(a: number, b: number): number {
  return a >= b ? (a + 0.05) / (b + 0.05) : (b + 0.05) / (a + 0.05);
}

function ensureContrast(color: string, bg: string, minimum: number): string {
  const bgRgb = hexToRgb(bg);
  const bgLum = rgbLuminance(bgRgb[0], bgRgb[1], bgRgb[2]);
  const cRgb = hexToRgb(color);
  if (contrastLum(rgbLuminance(cRgb[0], cRgb[1], cRgb[2]), bgLum) >= minimum) return color;
  const tRgb: [number, number, number] = bgLum > 0.22 ? [18, 17, 16] : [251, 248, 242];
  for (let step = 1; step <= 10; step += 1) {
    const amount = step / 10;
    const r = Math.round(cRgb[0] + (tRgb[0] - cRgb[0]) * amount);
    const g = Math.round(cRgb[1] + (tRgb[1] - cRgb[1]) * amount);
    const b = Math.round(cRgb[2] + (tRgb[2] - cRgb[2]) * amount);
    if (contrastLum(rgbLuminance(r, g, b), bgLum) >= minimum) {
      return rgbToHex([r, g, b]);
    }
  }
  return rgbToHex(tRgb);
}

function hexToHsl(hex: string): [number, number, number] {
  const [rb, gb, bb] = hexToRgb(hex);
  const r = rb / 255;
  const g = gb / 255;
  const b = bb / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) return [0, 0, lightness];
  const delta = max - min;
  const saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  const hue =
    max === r ? (g - b) / delta + (g < b ? 6 : 0) : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return [hue * 60, saturation, lightness];
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const segment = (((hue % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((segment % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (segment < 1) {
    r = chroma;
    g = x;
  } else if (segment < 2) {
    r = x;
    g = chroma;
  } else if (segment < 3) {
    g = chroma;
    b = x;
  } else if (segment < 4) {
    g = x;
    b = chroma;
  } else if (segment < 5) {
    r = x;
    b = chroma;
  } else {
    r = chroma;
    b = x;
  }
  const offset = lightness - chroma / 2;
  return rgbToHex([(r + offset) * 255, (g + offset) * 255, (b + offset) * 255]);
}

export function derivePalette(bgHex: string, accentHex?: string): ArtworkPalette {
  const bg = toHex(bgHex);
  const isDark = relativeLuminance(bg) <= 0.22;
  const neutral = mixHex(isDark ? '#f6f0e6' : '#191714', bg, 0.08);
  const [hue, saturation, lightness] = hexToHsl(bg);
  const accentSeed =
    accentHex ??
    hslToHex(
      hue + 32 + (hashString(bg) % 140),
      Math.min(0.72, Math.max(0.32, saturation + 0.18)),
      isDark ? Math.max(0.62, lightness + 0.42) : Math.min(0.34, lightness - 0.36),
    );
  const textColor1 = ensureContrast(neutral, bg, 7);
  const textColor2 = ensureContrast(toHex(accentSeed), bg, 3.2);
  return {
    hasSourceBg: true,
    bgColor: bg.slice(1),
    textColor1: textColor1.slice(1),
    textColor2: textColor2.slice(1),
    textColor3: mixHex(textColor1, bg, 0.22).slice(1),
    textColor4: mixHex(textColor2, bg, 0.22).slice(1),
  };
}

function inkFrom(palette: ArtworkPalette): Ink {
  const bg = toHex(palette.bgColor);
  return {
    bg,
    primary: toHex(palette.textColor1),
    secondary: toHex(palette.textColor2),
    muted: toHex(palette.textColor3),
    tint: toHex(palette.textColor4),
    isDark: relativeLuminance(bg) <= 0.22,
  };
}

function n(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

function between(rand: () => number, min: number, max: number): number {
  return min + (max - min) * rand();
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function glyphWidthCode(code: number): number {
  if (code >= 0x2e80) return 1;
  if (code === 32) return 0.3;
  if ((code >= 65 && code <= 90) || (code >= 48 && code <= 57)) return 0.68;
  if (code === 109 || code === 119) return 0.86;
  if (code === 105 || code === 108 || code === 46 || code === 44 || code === 58 || code === 59 || code === 39 || code === 33 || code === 124) {
    return 0.3;
  }
  return 0.56;
}

function unitWidth(text: string, tracking: number): number {
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i) ?? 0;
    if (code > 0xffff) i++;
    width += glyphWidthCode(code) + tracking;
  }
  return width;
}

function fitText(
  text: string,
  maxWidth: number,
  size: number,
  minSize: number,
  tracking = 0,
): { text: string; size: number } {
  const units = unitWidth(text, tracking);
  if (units * size <= maxWidth) return { text, size };
  const fitted = Math.max(minSize, Math.floor(maxWidth / units));
  if (units * fitted <= maxWidth) return { text, size: fitted };
  const limit = maxWidth / fitted - (0.56 + tracking);
  let acc = 0;
  let cut = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.codePointAt(i) ?? 0;
    const step = code > 0xffff ? 2 : 1;
    const w = glyphWidthCode(code) + tracking;
    if (acc + w > limit && i > 0) break;
    acc += w;
    cut = i + step;
    if (step === 2) i++;
  }
  return { text: `${text.slice(0, Math.max(1, cut)).trimEnd()}…`, size: fitted };
}

function textLine(
  value: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  fill: string,
  options: { weight?: number; tracking?: number; anchor?: 'start' | 'end' | 'middle'; upper?: boolean } = {},
): string {
  const tracking = options.tracking ?? 0;
  const source = options.upper ? value.toUpperCase() : value;
  const fitted = fitText(catalogLabel(source), maxWidth, size, Math.max(9, Math.round(size * 0.55)), tracking);
  return `<text x="${n(x)}" y="${n(y)}" fill="${fill}" font-size="${fitted.size}" font-weight="${options.weight ?? 500}" letter-spacing="${n(tracking * fitted.size)}" text-anchor="${options.anchor ?? 'start'}">${escapeXml(fitted.text)}</text>`;
}

function credit(ctx: MotifContext, x: number, y: number, maxWidth: number, anchor: 'start' | 'end' = 'start'): string {
  return [
    textLine(ctx.title, x, y, maxWidth, 30, ctx.ink.primary, { weight: 600, anchor }),
    textLine(ctx.artist, x, y + 30, maxWidth, 15, ctx.ink.secondary, { weight: 500, tracking: 0.16, anchor, upper: true }),
  ].join('');
}

function quarterCircle(x: number, y: number, size: number, corner: number, fill: string): string {
  const corners: Array<[number, number]> = [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ];
  const [cx, cy] = corners[corner];
  const start = corners[(corner + 1) % 4];
  const end = corners[(corner + 3) % 4];
  return `<path d="M${n(cx)} ${n(cy)} L${n(start[0])} ${n(start[1])} A${n(size)} ${n(size)} 0 0 1 ${n(end[0])} ${n(end[1])} Z" fill="${fill}"/>`;
}

function bauhaus(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const grid = pick(rand, [2, 3, 3, 4]);
  const left = 54;
  const top = 54;
  const span = 492;
  const cell = span / grid;
  const rows = Math.max(1, grid - (grid > 2 ? 1 : 0));
  const fills = [ink.primary, ink.secondary, ink.muted, ink.tint];
  const shapes: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < grid; column += 1) {
      const x = left + column * cell;
      const y = top + row * cell;
      const fill = pick(rand, fills);
      const kind = Math.floor(rand() * 6);
      if (kind === 0) shapes.push(quarterCircle(x, y, cell, Math.floor(rand() * 4), fill));
      if (kind === 1) shapes.push(`<circle cx="${n(x + cell / 2)}" cy="${n(y + cell / 2)}" r="${n(cell / 2)}" fill="${fill}"/>`);
      if (kind === 2) shapes.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(cell)}" height="${n(cell)}" fill="${fill}"/>`);
      if (kind === 3)
        shapes.push(
          `<path d="M${n(x)} ${n(y + cell)} L${n(x + cell)} ${n(y + cell)} L${n(x + (rand() > 0.5 ? cell : 0))} ${n(y)} Z" fill="${fill}"/>`,
        );
      if (kind === 4)
        shapes.push(
          `<path d="M${n(x)} ${n(y + cell / 2)} A${n(cell / 2)} ${n(cell / 2)} 0 0 1 ${n(x + cell)} ${n(y + cell / 2)} Z" fill="${fill}"/>`,
        );
      if (kind === 5)
        shapes.push(
          `<rect x="${n(x + cell * 0.12)}" y="${n(y + cell * 0.12)}" width="${n(cell * 0.76)}" height="${n(cell * 0.76)}" fill="none" stroke="${fill}" stroke-width="${n(cell * 0.08)}"/>`,
        );
    }
  }
  const baseline = top + rows * cell + 46;
  return `${shapes.join('')}${credit(ctx, left, Math.min(baseline, 520), span)}`;
}

function grooves(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const cx = between(rand, 230, 330);
  const cy = between(rand, 250, 300);
  const rings: string[] = [];
  for (let radius = 64; radius <= 236; radius += 5 + Math.floor(rand() * 3)) {
    rings.push(
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="${radius}" fill="none" stroke="${ink.muted}" stroke-opacity="${n(between(rand, 0.18, 0.5))}" stroke-width="${n(between(rand, 0.6, 1.6))}"/>`,
    );
  }
  const moonX = between(rand, 420, 500);
  const moonY = between(rand, 96, 150);
  const moonR = between(rand, 38, 58);
  const shift = moonR * between(rand, 0.28, 0.45);
  return [
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="244" fill="${ink.muted}" fill-opacity="0.1"/>`,
    rings.join(''),
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="58" fill="${ink.secondary}"/>`,
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="22" fill="none" stroke="${ink.bg}" stroke-opacity="0.5" stroke-width="1"/>`,
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="5" fill="${ink.bg}"/>`,
    `<circle cx="${n(moonX)}" cy="${n(moonY)}" r="${n(moonR)}" fill="${ink.primary}"/>`,
    `<circle cx="${n(moonX + shift)}" cy="${n(moonY - shift * 0.6)}" r="${n(moonR * 0.94)}" fill="${ink.bg}"/>`,
    credit(ctx, 48, 548, 300),
  ].join('');
}

function swiss(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const columns = 12;
  const gutter = 500 / columns;
  const lines: string[] = [];
  for (let column = 0; column <= columns; column += 1) {
    const x = 50 + column * gutter;
    lines.push(`<line x1="${n(x)}" y1="40" x2="${n(x)}" y2="560" stroke="${ink.muted}" stroke-opacity="0.22" stroke-width="1"/>`);
  }
  const bars: string[] = [];
  let y = 190;
  while (y < 470) {
    const start = Math.floor(rand() * 6);
    const width = 2 + Math.floor(rand() * (columns - start - 1));
    const height = pick(rand, [10, 18, 28, 44]);
    bars.push(
      `<rect x="${n(50 + start * gutter)}" y="${n(y)}" width="${n(width * gutter)}" height="${height}" fill="${pick(rand, [ink.primary, ink.secondary, ink.tint])}"/>`,
    );
    y += height + pick(rand, [8, 14, 22]);
  }
  const numeral = String(1 + Math.floor(rand() * 98)).padStart(2, '0');
  return [
    lines.join(''),
    `<line x1="50" y1="150" x2="550" y2="150" stroke="${ink.primary}" stroke-width="2"/>`,
    textLine(ctx.title, 50, 96, 340, 40, ctx.ink.primary, { weight: 700 }),
    textLine(ctx.artist, 50, 130, 340, 15, ctx.ink.secondary, { tracking: 0.18, upper: true }),
    `<text x="550" y="130" fill="${ink.secondary}" font-size="92" font-weight="700" text-anchor="end">${numeral}</text>`,
    bars.join(''),
    `<line x1="50" y1="520" x2="550" y2="520" stroke="${ink.muted}" stroke-width="1"/>`,
  ].join('');
}

function contour(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const cx = between(rand, 220, 380);
  const cy = between(rand, 220, 330);
  const f0 = 2 + Math.floor(rand() * 4);
  const p0 = rand() * Math.PI * 2;
  const a0 = between(rand, 0.05, 0.14);
  const f1 = 2 + Math.floor(rand() * 4);
  const p1 = rand() * Math.PI * 2;
  const a1 = between(rand, 0.05, 0.14);
  const f2 = 2 + Math.floor(rand() * 4);
  const p2 = rand() * Math.PI * 2;
  const a2 = between(rand, 0.05, 0.14);
  const count = 12 + Math.floor(rand() * 6);
  const rings: string[] = new Array(count);
  const ringStep = 250 / count;
  for (let ring = 0; ring < count; ring += 1) {
    const base = 20 + ring * ringStep;
    const shift = ring * 0.18;
    const s0 = p0 + shift;
    const s1 = p1 + shift;
    const s2 = p2 + shift;
    let d = '';
    for (let step = 0; step <= CONTOUR_STEPS; step += 1) {
      const angle = CONTOUR_ANGLES[step];
      const radius = base * (1 + a0 * Math.sin(angle * f0 + s0) + a1 * Math.sin(angle * f1 + s1) + a2 * Math.sin(angle * f2 + s2));
      const x = Math.round((cx + CONTOUR_COS[step] * radius) * 10) / 10;
      const y = Math.round((cy + CONTOUR_SIN[step] * radius) * 10) / 10;
      d += step === 0 ? `M${x} ${y}` : ` L${x} ${y}`;
    }
    const major = ring % 4 === 0;
    rings[ring] = `<path d="${d} Z" fill="none" stroke="${major ? ink.secondary : ink.primary}" stroke-opacity="${major ? 0.95 : 0.55}" stroke-width="${major ? 2.2 : 1.1}"/>`;
  }
  return `${rings.join('')}<rect x="0" y="486" width="600" height="114" fill="${ink.bg}"/>${credit(ctx, 48, 530, 504)}`;
}

function riso(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const blend = ink.isDark ? 'screen' : 'multiply';
  const colors = [ink.secondary, ink.tint, ink.primary, ink.muted];
  const discs = Array.from({ length: 3 + Math.floor(rand() * 2) }, (_, index) => {
    const r = between(rand, 90, 170);
    const x = between(rand, 150, 450);
    const y = between(rand, 150, 360);
    return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${colors[index % colors.length]}" fill-opacity="0.78" style="mix-blend-mode:${blend}"/><circle cx="${n(x + 4)}" cy="${n(y - 3)}" r="${n(r)}" fill="none" stroke="${colors[(index + 1) % colors.length]}" stroke-opacity="0.5" stroke-width="1.5"/>`;
  });
  return [
    `<defs><pattern id="riso-dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" fill="${ink.primary}" fill-opacity="0.16"/></pattern></defs>`,
    discs.join(''),
    `<rect width="600" height="600" fill="url(#riso-dots)"/>`,
    credit(ctx, 552, 540, 360, 'end'),
  ].join('');
}

function monolith(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const horizon = between(rand, 380, 430);
  const sunX = between(rand, 120, 480);
  const blocks: string[] = [];
  const count = 2 + Math.floor(rand() * 3);
  for (let index = 0; index < count; index += 1) {
    const width = between(rand, 36, 88);
    const height = between(rand, 140, 290);
    const x = 70 + (index / count) * 420 + between(rand, 0, 40);
    const top = horizon - height;
    const shadow = between(rand, 120, 220);
    blocks.push(
      `<path d="M${n(x)} ${n(horizon)} L${n(x + width)} ${n(horizon)} L${n(x + width + shadow)} ${n(horizon + 70)} L${n(x + shadow)} ${n(horizon + 70)} Z" fill="${ink.muted}" fill-opacity="0.22"/>`,
      `<rect x="${n(x)}" y="${n(top)}" width="${n(width)}" height="${n(height)}" fill="${index % 2 === 0 ? ink.primary : ink.tint}"/>`,
      `<rect x="${n(x + width * 0.62)}" y="${n(top)}" width="${n(width * 0.38)}" height="${n(height)}" fill="${ink.bg}" fill-opacity="0.32"/>`,
    );
  }
  return [
    `<rect x="0" y="${n(horizon)}" width="600" height="${n(600 - horizon)}" fill="${ink.muted}" fill-opacity="0.18"/>`,
    `<circle cx="${n(sunX)}" cy="${n(between(rand, 110, 170))}" r="${n(between(rand, 26, 44))}" fill="${ink.secondary}"/>`,
    blocks.join(''),
    `<line x1="0" y1="${n(horizon)}" x2="600" y2="${n(horizon)}" stroke="${ink.primary}" stroke-opacity="0.6"/>`,
    credit(ctx, 48, 538, 504),
  ].join('');
}

function horizon(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const line = between(rand, 330, 400);
  const sunR = between(rand, 70, 120);
  const sunX = between(rand, 200, 400);
  const reflections: string[] = [];
  for (let index = 0; index < 9; index += 1) {
    const y = line + 14 + index * 12;
    const width = sunR * 2 * (1 - index * 0.09);
    reflections.push(
      `<rect x="${n(sunX - width / 2)}" y="${n(y)}" width="${n(width)}" height="${n(3 + (index % 3))}" fill="${ink.secondary}" fill-opacity="${n(0.7 - index * 0.06)}"/>`,
    );
  }
  return [
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ink.tint}" stop-opacity="0.55"/><stop offset="1" stop-color="${ink.bg}" stop-opacity="0"/></linearGradient>`,
    `<linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ink.primary}"/><stop offset="1" stop-color="${ink.secondary}"/></linearGradient>`,
    `<clipPath id="above"><rect width="600" height="${n(line)}"/></clipPath>`,
    `<pattern id="grain" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="0.7" fill="${ink.primary}" fill-opacity="0.06"/><circle cx="6" cy="6" r="0.7" fill="${ink.primary}" fill-opacity="0.04"/></pattern></defs>`,
    `<rect width="600" height="${n(line)}" fill="url(#sky)"/>`,
    `<circle cx="${n(sunX)}" cy="${n(line)}" r="${n(sunR)}" fill="url(#sun)" clip-path="url(#above)"/>`,
    `<line x1="40" y1="${n(line)}" x2="560" y2="${n(line)}" stroke="${ink.primary}" stroke-opacity="0.7"/>`,
    reflections.join(''),
    `<rect width="600" height="600" fill="url(#grain)"/>`,
    credit(ctx, 48, 74, 504),
  ].join('');
}

function quiet(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const tilt = between(rand, -35, 35);
  const turn = between(rand, 136, 208);
  const offset = between(rand, 20, 48);
  const aperture = between(rand, 45, 82);
  const loops = Array.from({ length: 30 }, (_, index) => {
    const phase = index / 29;
    const y = offset * Math.sin(phase * Math.PI);
    const radius = aperture + (146 - aperture) * phase;
    const stroke = phase < 0.7 ? ink.secondary : ink.primary;
    return `<ellipse cy="${n(y)}" rx="208" ry="${n(radius)}" transform="rotate(${n(phase * turn)})" stroke="${stroke}"/>`;
  });
  return [
    `<g transform="translate(300 344) rotate(${n(tilt)})" stroke-width="2.6" stroke-opacity="0.86" fill="none">${loops.join('')}</g>`,
    textLine(ctx.artist, 56, 84, 488, 17, ink.primary, { tracking: 0.32, upper: true }),
    textLine(ctx.title, 56, 112, 488, 17, ink.muted, { tracking: 0.12 }),
  ].join('');
}

function botanical(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const stems: string[] = [];
  const leaves: string[] = [];
  const rootX = between(rand, 240, 360);
  const count = 4 + Math.floor(rand() * 3);
  for (let index = 0; index < count; index += 1) {
    const angle = -Math.PI / 2 + between(rand, -0.9, 0.9);
    const length = between(rand, 230, 380);
    const endX = rootX + Math.cos(angle) * length;
    const endY = 500 + Math.sin(angle) * length;
    const ctrlX = rootX + Math.cos(angle) * length * 0.5 + between(rand, -60, 60);
    const ctrlY = 500 + Math.sin(angle) * length * 0.5;
    stems.push(
      `<path d="M${n(rootX)} 500 Q${n(ctrlX)} ${n(ctrlY)} ${n(endX)} ${n(endY)}" fill="none" stroke="${ink.primary}" stroke-opacity="0.7" stroke-width="2"/>`,
    );
    for (let leaf = 1; leaf <= 4; leaf += 1) {
      const t = leaf / 4.6;
      const x = (1 - t) * (1 - t) * rootX + 2 * (1 - t) * t * ctrlX + t * t * endX;
      const y = (1 - t) * (1 - t) * 500 + 2 * (1 - t) * t * ctrlY + t * t * endY;
      const size = between(rand, 22, 46);
      const rotation = (angle * 180) / Math.PI + (leaf % 2 === 0 ? 50 : -50);
      leaves.push(
        `<path d="M0 0 Q${n(size * 0.5)} ${n(-size * 0.42)} ${n(size)} 0 Q${n(size * 0.5)} ${n(size * 0.42)} 0 0 Z" transform="translate(${n(x)} ${n(y)}) rotate(${n(rotation)})" fill="${leaf % 2 === 0 ? ink.secondary : ink.tint}" fill-opacity="0.85"/>`,
      );
    }
  }
  return [
    `<circle cx="${n(rootX)}" cy="230" r="${n(between(rand, 150, 200))}" fill="${ink.muted}" fill-opacity="0.1"/>`,
    stems.join(''),
    leaves.join(''),
    `<rect x="0" y="500" width="600" height="100" fill="${ink.bg}"/>`,
    `<line x1="48" y1="500" x2="552" y2="500" stroke="${ink.primary}" stroke-opacity="0.5"/>`,
    credit(ctx, 48, 542, 504),
  ].join('');
}

function halftone(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const focusX = between(rand, 120, 480);
  const focusY = between(rand, 120, 380);
  const spacing = pick(rand, [24, 28, 32]);
  const frequency = between(rand, 0.012, 0.03);
  const dots: string[] = [];
  for (let y = 40; y <= 460; y += spacing) {
    for (let x = 40; x <= 560; x += spacing) {
      const distance = Math.hypot(x - focusX, y - focusY);
      const radius = (spacing / 2.2) * (0.5 + 0.5 * Math.cos(distance * frequency));
      if (radius > 1.2)
        dots.push(
          `<circle cx="${x}" cy="${y}" r="${n(radius)}" fill="${distance < 160 ? ink.secondary : ink.primary}" fill-opacity="${distance < 160 ? 1 : 0.8}"/>`,
        );
    }
  }
  return `${dots.join('')}${credit(ctx, 40, 530, 520)}`;
}

function kinetic(ctx: MotifContext): string {
  const { rand, ink } = ctx;
  const angle = pick(rand, [-30, -18, 18, 30, 45]);
  const fills = [ink.primary, ink.secondary, ink.tint, ink.muted];
  const bands: string[] = [];
  let offset = -300;
  let index = 0;
  while (offset < 900) {
    const width = pick(rand, [6, 12, 22, 40, 64]);
    if (index % 2 === 0)
      bands.push(`<rect x="${n(offset)}" y="-300" width="${width}" height="1200" fill="${fills[(index / 2) % fills.length]}"/>`);
    offset += width + pick(rand, [6, 10, 18, 30]);
    index += 1;
  }
  const radius = between(rand, 170, 215);
  const cx = between(rand, 260, 340);
  return [
    `<defs><clipPath id="lens"><circle cx="${n(cx)}" cy="250" r="${n(radius)}"/></clipPath></defs>`,
    `<g clip-path="url(#lens)"><g transform="rotate(${angle} 300 250)">${bands.join('')}</g></g>`,
    `<circle cx="${n(cx)}" cy="250" r="${n(radius)}" fill="none" stroke="${ink.primary}" stroke-width="2"/>`,
    credit(ctx, 48, 528, 504),
  ].join('');
}

const MOTIF_RENDERERS: Record<ArtworkMotif, (ctx: MotifContext) => string> = {
  bauhaus,
  grooves,
  swiss,
  contour,
  riso,
  monolith,
  horizon,
  quiet,
  botanical,
  halftone,
  kinetic,
};

export function motifForSeed(seed: number): ArtworkMotif {
  return ARTWORK_MOTIFS[(seed >>> 0) % ARTWORK_MOTIFS.length];
}

export function renderArtworkSvg(seed: number, title: string, artist: string, palette: ArtworkPalette, language = artworkLanguage(title, artist)): string {
  const ink = inkFrom(palette);
  const rand = createRng(seed ^ 0x9e3779b9);
  const body = MOTIF_RENDERERS[motifForSeed(seed)]({ rand, ink, title, artist });
  const fonts = `'Helvetica Neue',Helvetica,Arial,${artworkFonts[language]},'Noto Music','Apple Symbols',sans-serif`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ARTWORK_SIZE}" height="${ARTWORK_SIZE}" viewBox="0 0 ${ARTWORK_SIZE} ${ARTWORK_SIZE}" xml:lang="${language}" font-family="${fonts}"><rect width="${ARTWORK_SIZE}" height="${ARTWORK_SIZE}" fill="${ink.bg}"/>${body}</svg>`;
}

export function generateArtwork(seed: number, title: string, artist: string, palette: ArtworkPalette, locale?: string): string {
  const language = artworkLanguage(title, artist, locale);
  const key = `${language}|${seed}|${title}|${artist}|${palette.bgColor}|${palette.textColor1}|${palette.textColor2}|${palette.textColor3}|${palette.textColor4}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeSvgUri(renderArtworkSvg(seed, title, artist, palette, language))}`;
  cache.set(key, uri);
  return uri;
}

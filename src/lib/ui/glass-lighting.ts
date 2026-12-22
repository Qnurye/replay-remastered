export interface GlassRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GlassEmitter {
  rect: GlassRect;
  luma: number;
}

export interface CornerLighting {
  tl: number;
  tr: number;
  bl: number;
  br: number;
  x: number;
  y: number;
}

export interface SeamLighting {
  axis: [number, number];
  left: number;
  right: number;
  corners: CornerLighting;
}

type Corner = 'tl' | 'tr' | 'bl' | 'br';

export const HDR_PEAK = 1.6;
export const RESTING_LIGHT: Readonly<CornerLighting> = { tl: 0.16, tr: 0.16, bl: 0.16, br: 0.16, x: 50, y: 0 };

const CORNERS: readonly Corner[] = ['tl', 'tr', 'bl', 'br'];
const LIGHT_KEYS: readonly (keyof CornerLighting)[] = [...CORNERS, 'x', 'y'];
const SHADOW_DEPTH = 0.85;
const SEAM_TILT = 1.05;
const SIDE_FLOOR = 0.5;
const PROBE_SPILL = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Rgba extends Rgb {
  alpha: number;
}

export interface ArtworkSample {
  color?: Rgb;
  known: boolean;
}

export function lumaOfRgb(red: number, green: number, blue: number) {
  return clamp((0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255, 0, 1);
}

export function parseHex(hex: string): Rgba | undefined {
  const digits = hex.trim().replace(/^#/, '');
  if (!/^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(digits)) return undefined;
  const full = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join('') : digits;
  const [r, g, b, alpha = 255] = (full.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16));
  return { r, g, b, alpha: alpha / 255 };
}

function channelAlpha(raw: string | undefined) {
  if (raw === undefined) return 1;
  return raw.endsWith('%') ? Number.parseFloat(raw) / 100 : Number.parseFloat(raw);
}

export function parseColor(css: string): Rgba | undefined {
  const value = css.trim();
  if (value.startsWith('#')) return parseHex(value);
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(value);
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]), alpha: channelAlpha(rgb[4]) };
  const srgb = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(value);
  if (srgb) {
    return {
      r: Number(srgb[1]) * 255,
      g: Number(srgb[2]) * 255,
      b: Number(srgb[3]) * 255,
      alpha: channelAlpha(srgb[4]),
    };
  }
  return undefined;
}

export function lumaOfHex(hex: string): number | undefined {
  const color = parseHex(hex);
  return color && lumaOfRgb(color.r, color.g, color.b);
}

export function lumaOfColor(css: string, minAlpha = 0.5): number | undefined {
  const color = parseColor(css);
  return color && color.alpha >= minAlpha ? lumaOfRgb(color.r, color.g, color.b) : undefined;
}

export function lightReach(glass: Pick<GlassRect, 'width' | 'height'>) {
  return clamp(Math.min(glass.width, glass.height) * 0.6, 12, 64);
}

function distanceToRect(x: number, y: number, rect: GlassRect) {
  const dx = Math.max(rect.left - x, 0, x - (rect.left + rect.width));
  const dy = Math.max(rect.top - y, 0, y - (rect.top + rect.height));
  return Math.hypot(dx, dy);
}

function contrast(luma: number, ambient: number) {
  const headroom = luma >= ambient ? 1 - ambient : ambient;
  return clamp((luma - ambient) / Math.max(0.25, headroom), -1, 1);
}

export const RIM_SAMPLES = 48;

export function sampleRimLighting(glass: GlassRect, emitters: readonly GlassEmitter[], ambient: number) {
  const field = new Uint8Array(RIM_SAMPLES * 4);
  const range = lightReach(glass) * 2;
  const sources = emitters.map(({ rect, luma }) => ({
    rect,
    strength: contrast(luma, ambient),
  }));
  const read = (x: number, y: number) => {
    let light = 0;
    let weight = 0;
    for (const source of sources) {
      const gap = distanceToRect(x, y, source.rect);
      if (gap >= range) continue;
      const t = 1 - gap / range;
      const falloff = (t * t * (3 - 2 * t)) ** 2;
      light += source.strength * falloff;
      weight += falloff;
    }
    return Math.round(128 + 127 * light / Math.max(1, weight));
  };
  for (let i = 0; i < RIM_SAMPLES; i++) {
    const ratio = i / (RIM_SAMPLES - 1);
    const x = glass.left + glass.width * ratio;
    const y = glass.top + glass.height * ratio;
    field[i * 4] = read(x, glass.top);
    field[i * 4 + 1] = read(glass.left + glass.width, y);
    field[i * 4 + 2] = read(x, glass.top + glass.height);
    field[i * 4 + 3] = read(glass.left, y);
  }
  return field;
}

export function computeCornerLighting(
  glass: GlassRect,
  emitters: readonly GlassEmitter[],
  ambient = 0.5,
  rest: Readonly<CornerLighting> = RESTING_LIGHT,
): CornerLighting {
  const reach = lightReach(glass);
  const right = glass.left + glass.width;
  const bottom = glass.top + glass.height;
  const points: Record<Corner, [number, number]> = {
    tl: [glass.left, glass.top],
    tr: [right, glass.top],
    bl: [glass.left, bottom],
    br: [right, bottom],
  };
  const lit: CornerLighting = { ...rest };
  let glow = 0;
  let glowX = 0;
  let glowY = 0;
  for (const corner of CORNERS) {
    const [x, y] = points[corner];
    const field = clamp(
      emitters.reduce(
        (sum, emitter) => sum + Math.exp(-distanceToRect(x, y, emitter.rect) / reach) * contrast(emitter.luma, ambient),
        0,
      ),
      -1,
      1,
    );
    lit[corner] = field >= 0 ? mix(rest[corner], HDR_PEAK, field) : rest[corner] * (1 + field * SHADOW_DEPTH);
    const share = Math.max(0, field);
    glow += share;
    glowX += corner.endsWith('r') ? share * 100 : 0;
    glowY += corner.startsWith('b') ? share * 100 : 0;
  }
  const strength = Math.min(1, glow);
  if (glow > 0) {
    lit.x = mix(rest.x, glowX / glow, strength);
    lit.y = mix(rest.y, glowY / glow, strength);
  }
  return lit;
}

export function seamLighting(leftLuma: number, rightLuma: number, seamPercent: number): SeamLighting {
  const seam = clamp(seamPercent / 100, 0, 1);
  const left = clamp(leftLuma, 0, 1);
  const right = clamp(rightLuma, 0, 1);
  const lean = right - left;
  const exposure = lean >= 0 ? 1 - seam : seam;
  const balance = clamp(lean * mix(0.35, 1, exposure), -1, 1);
  const angle = balance * SEAM_TILT;
  const leftGain = mix(SIDE_FLOOR, HDR_PEAK, left * mix(0.6, 1, seam));
  const rightGain = mix(SIDE_FLOOR, HDR_PEAK, right * mix(0.6, 1, 1 - seam));
  return {
    axis: [Math.sin(angle), -Math.cos(angle)],
    left: leftGain,
    right: rightGain,
    corners: {
      tl: leftGain,
      tr: rightGain,
      bl: leftGain * 0.55,
      br: rightGain * 0.55,
      x: 50 + balance * 46,
      y: 6,
    },
  };
}

export function easeLighting(current: CornerLighting, target: CornerLighting, amount: number): CornerLighting {
  const settled = LIGHT_KEYS.every((key) =>
    Math.abs(current[key] - target[key]) < (key === 'x' || key === 'y' ? 0.25 : 0.004),
  );
  if (settled) return target;
  const next = { ...target };
  for (const key of LIGHT_KEYS) next[key] = mix(current[key], target[key], amount);
  return next;
}

export function lightingVars(lighting: CornerLighting): [string, string][] {
  return [
    ['--lg-tl', lighting.tl.toFixed(3)],
    ['--lg-tr', lighting.tr.toFixed(3)],
    ['--lg-bl', lighting.bl.toFixed(3)],
    ['--lg-br', lighting.br.toFixed(3)],
    ['--lg-spec-x', `${lighting.x.toFixed(1)}%`],
    ['--lg-spec-y', `${lighting.y.toFixed(1)}%`],
  ];
}

export function lightingStyle(lighting: CornerLighting) {
  return lightingVars(lighting).map(([name, value]) => `${name}: ${value}`).join('; ');
}

const imageGrids = new Map<string, ReturnType<typeof readImageGrid>>();

function readImageGrid(image: HTMLImageElement) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, 8, 8);
    const { data: pixels } = context.getImageData(0, 0, 8, 8);
    const quadrants = [0, 0, 0, 0];
    for (let pixel = 0; pixel < 64; pixel++) {
      const quadrant = (Math.floor(pixel / 8) >= 4 ? 2 : 0) + (pixel % 8 >= 4 ? 1 : 0);
      quadrants[quadrant] += lumaOfRgb(pixels[pixel * 4], pixels[pixel * 4 + 1], pixels[pixel * 4 + 2]) / 16;
    }
    return { quadrants, pixels };
  } catch {
    return null;
  }
}

function imageGrid(image: HTMLImageElement) {
  const source = image.currentSrc || image.src;
  if (!source || !image.complete || !image.naturalWidth) return undefined;
  if (!imageGrids.has(source)) {
    const oldest = imageGrids.keys().next().value;
    if (imageGrids.size >= 128 && oldest) imageGrids.delete(oldest);
    imageGrids.set(source, readImageGrid(image));
  }
  return imageGrids.get(source) ?? undefined;
}

export function artworkSampler(image: HTMLImageElement) {
  const rect = image.getBoundingClientRect();
  const grid = imageGrid(image);
  const declared = parseHex(image.dataset.artworkColor ?? '');
  return (x: number, y: number): ArtworkSample | undefined => {
    if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return;
    if (!grid) return { color: declared, known: false };
    const col = Math.floor((x - rect.left) * 8 / rect.width);
    const row = Math.floor((y - rect.top) * 8 / rect.height);
    const at = 4 * (row * 8 + col);
    return { color: { r: grid.pixels[at], g: grid.pixels[at + 1], b: grid.pixels[at + 2] }, known: true };
  };
}

function quadrantOf(rect: GlassRect, quadrant: number): GlassRect {
  const width = rect.width / 2;
  const height = rect.height / 2;
  return {
    left: rect.left + (quadrant % 2) * width,
    top: rect.top + Math.floor(quadrant / 2) * height,
    width,
    height,
  };
}

function emittersOf(element: Element): GlassEmitter[] {
  const declared = element.getAttribute('data-glass-emitter')?.trim();
  let luma: number | undefined;
  if (declared) {
    const numeric = Number(declared);
    luma = Number.isFinite(numeric) ? clamp(numeric, 0, 1) : lumaOfColor(declared, 0);
  }
  const grid = luma === undefined && element instanceof HTMLImageElement ? imageGrid(element)?.quadrants : undefined;
  if (!grid) luma ??= lumaOfHex(element.getAttribute('data-artwork-color') ?? '') ?? lumaOfColor(getComputedStyle(element).backgroundColor);
  if (!grid && luma === undefined) return [];
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return [];
  if (luma !== undefined) return [{ rect, luma }];
  return grid?.map((value, quadrant) => ({ luma: value, rect: quadrantOf(rect, quadrant) })) ?? [];
}

function gapBetween(a: GlassRect, b: GlassRect) {
  const dx = Math.max(b.left - (a.left + a.width), 0, a.left - (b.left + b.width));
  const dy = Math.max(b.top - (a.top + a.height), 0, a.top - (b.top + b.height));
  return Math.hypot(dx, dy);
}

export function ambientLuma(node: Element) {
  return lumaOfColor(getComputedStyle(node).getPropertyValue('--bg')) ?? 0.08;
}

export function createEmitterSampler() {
  const cache = new Map<Element, GlassEmitter[]>();
  const declared = document.querySelectorAll('[data-glass-emitter]');

  function read(element: Element) {
    const cached = cache.get(element);
    if (cached) return cached;
    const result = emittersOf(element);
    cache.set(element, result);
    return result;
  }

  return (node: HTMLElement, box: DOMRectReadOnly): GlassEmitter[] => {
    const reach = lightReach(box);
    const spill = reach * PROBE_SPILL;
    const probes: [number, number][] = [
      [box.left - spill, box.top - spill],
      [box.right + spill, box.top - spill],
      [box.left - spill, box.bottom + spill],
      [box.right + spill, box.bottom + spill],
      [box.left + box.width / 2, box.top + box.height / 2],
    ];
    const seen = new Set<Element>();
    const emitters: GlassEmitter[] = [];
    for (const [x, y] of probes) {
      for (const hit of document.elementsFromPoint(x, y)) {
        if (node.contains(hit)) continue;
        if (seen.has(hit)) break;
        const found = read(hit);
        if (!found.length) continue;
        seen.add(hit);
        emitters.push(...found);
        break;
      }
    }
    for (const element of declared) {
      if (seen.has(element) || node.contains(element) || element.closest('[inert]')) continue;
      for (const emitter of read(element)) {
        const { left, top, width, height } = emitter.rect;
        if (left + width <= 0 || left >= window.innerWidth || top + height <= 0 || top >= window.innerHeight) continue;
        if (gapBetween(box, emitter.rect) <= reach * 2) emitters.push(emitter);
      }
    }
    return emitters;
  };
}

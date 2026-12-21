import { hexToRgb, hslToHex, normalizeHex, rgbToHsl } from './color';
import { signature } from './styles/font-stacks';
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

type InkRole = 'monolith' | 'counterweight' | 'plinth' | 'sanctuary' | 'swatch';

interface InkSpec {
  minS: number;
  maxS: number;
  minL: number;
  maxL: number;
}

interface ArchivalPalette {
  monolith: string;
  counterweight: string;
  plinth: string;
  sanctuary: string;
  swatches: string[];
}

const lightPaper = '#f2ede4';
const darkPaper = '#181716';
const lightInk = '#1c1a18';
const darkInk = '#ece6db';
const titleFont = `italic 400 48px ${signature}`;
const fallbackTones = ['#2d3a40', '#87978f', '#b85c3e', '#d6aa68', '#5e554d'];

const lightSpecs: Record<InkRole, InkSpec> = {
  monolith: { minS: 0.12, maxS: 0.3, minL: 0.2, maxL: 0.3 },
  counterweight: { minS: 0.1, maxS: 0.24, minL: 0.56, maxL: 0.68 },
  plinth: { minS: 0.28, maxS: 0.5, minL: 0.44, maxL: 0.54 },
  sanctuary: { minS: 0.26, maxS: 0.46, minL: 0.64, maxL: 0.74 },
  swatch: { minS: 0.12, maxS: 0.44, minL: 0.26, maxL: 0.72 },
};

const darkSpecs: Record<InkRole, InkSpec> = {
  monolith: { minS: 0.12, maxS: 0.28, minL: 0.24, maxL: 0.34 },
  counterweight: { minS: 0.1, maxS: 0.24, minL: 0.44, maxL: 0.56 },
  plinth: { minS: 0.3, maxS: 0.5, minL: 0.48, maxL: 0.58 },
  sanctuary: { minS: 0.26, maxS: 0.46, minL: 0.62, maxL: 0.72 },
  swatch: { minS: 0.14, maxS: 0.44, minL: 0.32, maxL: 0.72 },
};

const grainCount = 260;
const fiberCount = 72;
const golden = 0.6180339887498949;
const plasticA = 0.7548776662466927;
const plasticB = 0.5698402909980532;

const grainSamples = Array.from({ length: grainCount }, (_, i) => {
  const n = i + 1;
  return {
    x: ((n * plasticA) % 1) * 996 + 2,
    y: ((n * plasticB) % 1) * 996 + 2,
    w: i % 3 === 0 ? 2.4 : 1.6,
    h: i % 4 === 0 ? 2.2 : 1.5,
    bright: i % 2 === 0,
  };
});

const fiberSamples = Array.from({ length: fiberCount }, (_, i) => {
  const n = i + 17;
  const horizontal = i % 3 !== 0;
  const span = 7 + ((n * 13) % 11);
  return {
    x: ((n * golden) % 1) * 976 + 12,
    y: ((n * plasticB) % 1) * 976 + 12,
    w: horizontal ? span : 1.2,
    h: horizontal ? 1.2 : span,
    bright: i % 2 === 1,
  };
});

export const SLEEVE_FONTS = ['italic 400 48px "Replay Imprint"'];
export const RESTING_LIGHT = { x: 0.24, y: 0.18 };

export function rankLabel(rank: number) {
  return '#' + String(rank).padStart(2, '0');
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function archivalInk(hex: string, role: InkRole, negative: boolean, hueShift = 0) {
  const spec = (negative ? darkSpecs : lightSpecs)[role];
  const { h, s, l } = rgbToHsl(hexToRgb(normalizeHex(hex)));
  const hue = (h + hueShift + 360) % 360;
  const mutedS = s < 0.04 ? s : clamp(s * 0.72 + spec.minS * 0.28, spec.minS, spec.maxS);
  const tonedL = clamp(l * 0.45 + (spec.minL + spec.maxL) * 0.275, spec.minL, spec.maxL);
  return hslToHex({ h: hue, s: mutedS, l: tonedL });
}

function rgba(hex: string, alpha: number) {
  const { r, g, b } = hexToRgb(normalizeHex(hex));
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function collectSources(colors: string[], label: string) {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const candidate of colors) {
    const normalized = normalizeHex(candidate);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      unique.push(normalized);
    }
  }
  const normalizedLabel = normalizeHex(label);
  if (!seen.has(normalizedLabel)) unique.push(normalizedLabel);
  if (unique.length === 0) return fallbackTones;
  return unique;
}

function pickSource(sources: string[], index: number, fallbackIndex: number) {
  if (sources.length > 5) {
    return sources[Math.floor((index * (sources.length - 1)) / 3)];
  }
  return sources[index] ?? fallbackTones[fallbackIndex % fallbackTones.length];
}

function buildPalette(sleeve: Sleeve, negative: boolean): ArchivalPalette {
  const sources = collectSources(sleeve.colors, sleeve.label);
  const plinthSource = normalizeHex(sleeve.label, pickSource(sources, 2, 2));
  const monolith = archivalInk(pickSource(sources, 0, 0), 'monolith', negative);
  const counterweight = archivalInk(pickSource(sources, 1, 1), 'counterweight', negative);
  const plinth = archivalInk(plinthSource, 'plinth', negative);
  const sanctuary = archivalInk(pickSource(sources, 3, 3), 'sanctuary', negative);
  const swatches = Array.from({ length: 5 }, (_, index) => {
    const source = sources.length >= 5
      ? sources[Math.floor((index * (sources.length - 1)) / 4)]
      : sources[index % sources.length];
    const shift = sources.length < 3 ? (index - 2) * 14 : 0;
    return archivalInk(source, 'swatch', negative, shift);
  });
  return { monolith, counterweight, plinth, sanctuary, swatches };
}

function paintPaperWash(
  ctx: CanvasRenderingContext2D,
  negative: boolean,
  options?: SleeveRenderOptions,
) {
  if (typeof ctx.createLinearGradient !== 'function') return;
  const drift = options ? Math.sin(options.phase ?? 0) * 18 : 0;
  const energy = options ? clamp(options.energy ?? 0, 0, 1) : 0;
  const wash = ctx.createLinearGradient(0, 0, 1000 + drift, 1000);
  if (negative) {
    wash.addColorStop(0, `rgba(255, 248, 236, ${(0.045 + energy * 0.015).toFixed(3)})`);
    wash.addColorStop(0.52, 'rgba(255, 248, 236, 0.000)');
    wash.addColorStop(1, 'rgba(0, 0, 0, 0.140)');
  } else {
    wash.addColorStop(0, `rgba(255, 252, 246, ${(0.18 + energy * 0.04).toFixed(3)})`);
    wash.addColorStop(0.5, 'rgba(242, 237, 228, 0.000)');
    wash.addColorStop(1, 'rgba(54, 42, 28, 0.065)');
  }
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 1000, 1000);
}

function paintPlane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  alpha: number,
  composite: GlobalCompositeOperation,
) {
  ctx.save();
  ctx.globalCompositeOperation = composite;
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, rgba(color, alpha * 0.96));
    grad.addColorStop(1, rgba(color, alpha));
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = rgba(color, alpha);
  }
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function paintPaperGrain(ctx: CanvasRenderingContext2D, negative: boolean) {
  const brightGrain = negative ? 'rgba(255, 248, 236, 0.026)' : 'rgba(255, 253, 247, 0.042)';
  const darkGrain = negative ? 'rgba(0, 0, 0, 0.060)' : 'rgba(32, 26, 20, 0.024)';
  const brightFiber = negative ? 'rgba(255, 248, 236, 0.018)' : 'rgba(255, 252, 245, 0.032)';
  const darkFiber = negative ? 'rgba(0, 0, 0, 0.042)' : 'rgba(38, 30, 22, 0.017)';

  ctx.fillStyle = brightGrain;
  for (const sample of grainSamples) {
    if (sample.bright) ctx.fillRect(sample.x, sample.y, sample.w, sample.h);
  }
  ctx.fillStyle = darkGrain;
  for (const sample of grainSamples) {
    if (!sample.bright) ctx.fillRect(sample.x, sample.y, sample.w, sample.h);
  }
  ctx.fillStyle = brightFiber;
  for (const fiber of fiberSamples) {
    if (fiber.bright) ctx.fillRect(fiber.x, fiber.y, fiber.w, fiber.h);
  }
  ctx.fillStyle = darkFiber;
  for (const fiber of fiberSamples) {
    if (!fiber.bright) ctx.fillRect(fiber.x, fiber.y, fiber.w, fiber.h);
  }
}

export function printSleeve(
  ctx: CanvasRenderingContext2D,
  sleeve: Sleeve,
  x: number,
  y: number,
  size: number,
  options?: SleeveRenderOptions,
) {
  const negative = sleeve.side === 'B';
  const paper = negative ? darkPaper : lightPaper;
  const ink = negative ? darkInk : lightInk;
  const palette = buildPalette(sleeve, negative);
  const overprint: GlobalCompositeOperation = negative ? 'source-over' : 'multiply';

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 1000, size / 1000);

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1000, 1000);

  paintPlane(ctx, 60, 272, 594, 556, palette.monolith, negative ? 0.94 : 0.93, 'source-over');
  paintPlane(ctx, 132, 368, 312, 344, palette.sanctuary, negative ? 0.92 : 0.95, 'source-over');
  paintPlane(ctx, 568, 198, 372, 486, palette.counterweight, negative ? 0.82 : 0.86, overprint);
  paintPlane(ctx, 376, 586, 564, 354, palette.plinth, negative ? 0.84 : 0.88, overprint);

  const swatchWidth = 44;
  const swatchGap = 11;
  const swatchY = 874;
  const swatchHeight = 66;
  palette.swatches.forEach((swatch, index) => {
    paintPlane(
      ctx,
      60 + index * (swatchWidth + swatchGap),
      swatchY,
      swatchWidth,
      swatchHeight,
      swatch,
      0.92,
      'source-over',
    );
  });

  paintPaperGrain(ctx, negative);
  paintPaperWash(ctx, negative, options);

  ctx.fillStyle = ink;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = titleFont;
  ctx.fillText(APP_TITLE, 60, 82, 880);

  ctx.restore();
}

export interface CrystalSurfaceSpec {
  readonly liftChannel: number;
  readonly gain: number;
  readonly curve: number;
  readonly saturation: number;
  readonly entryPeak: number;
  readonly exitPeak: number;
  readonly bevelWidth: number;
  readonly angularPower: number;
  readonly bodySheen: number;
  readonly sheenDepth: number;
  readonly innerShade: number;
  readonly hairlineSide: number;
  readonly hairlineCap: number;
  readonly hairlineWidth: number;
  readonly shadowOpacity: number;
  readonly shadowSigma: number;
  readonly shadowOffset: number;
}

export interface CrystalOpticsSpec {
  readonly bezel: number;
  readonly edgeScale: number;
  readonly edgeFalloff: number;
  readonly chromaticAberration: number;
  readonly fringeReach: number;
  readonly rimAlphaDark: number;
  readonly rimAlphaLight: number;
}

export interface GlassPalette {
  isDark: boolean;
  bgColor: string;
  inkColor: string;
  accentColor: string;
}

export interface CrystalGlassInput extends Partial<GlassPalette> {
  width: number;
  height: number;
  dpr?: number;
  radius?: number;
  bottomRadius?: number;
  bezel?: number;
  edgeScale?: number;
  edgeFalloff?: number;
  chromaticAberration?: number;
  fringeReach?: number;
  bodyAlpha?: number;
  refractive?: boolean;
  selected?: boolean;
  reducedChroma?: boolean;
}

export interface CrystalGlassConfig extends GlassPalette {
  width: number;
  height: number;
  dpr: number;
  radius: number;
  bottomRadius: number;
  bezel: number;
  edgeScale: number;
  edgeFalloff: number;
  chromaticAberration: number;
  fringeReach: number;
  bodyAlpha: number;
  refractive: boolean;
  selected: boolean;
  reducedChroma: boolean;
}

export interface SurfaceFrame {
  frame: ImageBitmap;
  cap: number;
  dpr: number;
}

export type SurfaceMessage =
  | { type: 'surface'; id: number; canvas?: OffscreenCanvas; config: CrystalGlassConfig; rim?: Uint8Array }
  | { type: 'presented'; id: number }
  | { type: 'light'; id: number; rim: Uint8Array }
  | { type: 'press'; id: number; x: number | null }
  | { type: 'dispose'; id: number }
  | { type: 'visibility'; hidden: boolean };

export type SurfaceReply =
  | { type: 'ready'; id: number }
  | ({ type: 'frame'; id: number } & SurfaceFrame);

export interface CrystalCapabilityEnv {
  hasWindow: boolean;
  hasOffscreenCanvas: boolean;
  hasWorker: boolean;
  canTransfer: boolean;
  reducedMotion: boolean;
  reducedTransparency: boolean;
  highContrast: boolean;
}

export interface RefractionSample {
  shiftGreen: [number, number];
  shiftRed: [number, number];
  shiftBlue: [number, number];
  edge: number;
  spread: number;
}

export const CRYSTAL_MARGIN = 16;
export const GLASS_FROST = { ink: 0.024, accent: 0.015 } as const;

export const LENS_CONTEXT: WebGLContextAttributes = Object.freeze({
  alpha: true,
  premultipliedAlpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});

export function glassContext<T>(
  surface: OffscreenCanvas,
  fail: () => void,
  setup: (gl: WebGLRenderingContext | WebGL2RenderingContext, modern: boolean) => T,
) {
  const modern = surface.getContext('webgl2', LENS_CONTEXT);
  const gl = modern ?? surface.getContext('webgl', LENS_CONTEXT);
  if (!gl) {
    fail();
    return;
  }
  surface.addEventListener('webglcontextlost', fail);
  try {
    return setup(gl, Boolean(modern));
  } finally {
    if (gl.isContextLost()) {
      fail();
      return undefined;
    }
  }
}

export const CRYSTAL_LIGHT_SPEC: CrystalSurfaceSpec = Object.freeze({
  liftChannel: 132.5 / 255,
  gain: 0.474,
  curve: 0,
  saturation: 0.9,
  entryPeak: 31 / 255,
  exitPeak: 31 / 255,
  bevelWidth: 1.2,
  angularPower: 3,
  bodySheen: 10 / 255,
  sheenDepth: 6,
  innerShade: 0.019,
  hairlineSide: 78 / 255,
  hairlineCap: 24 / 255,
  hairlineWidth: 0.67,
  shadowOpacity: 0.012,
  shadowSigma: 2.2,
  shadowOffset: 7,
});

export const CRYSTAL_DARK_SPEC: CrystalSurfaceSpec = Object.freeze({
  liftChannel: 32 / 255,
  gain: 0.99,
  curve: 0.395,
  saturation: 1.2,
  entryPeak: 44 / 255,
  exitPeak: 44 / 255,
  bevelWidth: 1.2,
  angularPower: 3,
  bodySheen: 12 / 255,
  sheenDepth: 5.5,
  innerShade: 0.017,
  hairlineSide: 77 / 255,
  hairlineCap: 0,
  hairlineWidth: 0.67,
  shadowOpacity: 0.012,
  shadowSigma: 2.2,
  shadowOffset: 7,
});

export const CRYSTAL_OPTICS_DEFAULTS: CrystalOpticsSpec = Object.freeze({
  bezel: 16.5,
  edgeScale: 0.58,
  edgeFalloff: 2.5,
  chromaticAberration: 0.14,
  fringeReach: 2.4,
  rimAlphaDark: 0.58,
  rimAlphaLight: 0.65,
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

export function floatingShadowOpacity(luminance: number) {
  return smoothstep(0.55, 0.95, luminance);
}

export function shouldUseCrystalGlass(env: CrystalCapabilityEnv): boolean {
  return env.hasWindow
    && env.hasOffscreenCanvas
    && env.hasWorker
    && env.canTransfer
    && !env.reducedMotion
    && !env.reducedTransparency
    && !env.highContrast;
}

export function surfaceDpr(width: number, height: number, dpr: number) {
  return clamp(Math.min(dpr, Math.sqrt(960000 / (width * height))), 1, 3);
}

export function surfacePixels(length: number, dpr: number) {
  return Math.round((length + 2 * CRYSTAL_MARGIN) * dpr);
}

export function resizeCanvas(canvas: { width: number; height: number }, width: number, height: number) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

export function surfaceRadius(value: string, width: number, height: number) {
  const length = parseFloat(value);
  const side = Math.min(width, height);
  if (!Number.isFinite(length)) return 0;
  return clamp(value.endsWith('%') ? side * length / 100 : length, 0, side / 2);
}

export function normalizeCrystalConfig(input: CrystalGlassInput): CrystalGlassConfig {
  const width = Math.max(1, Number.isFinite(input.width) ? input.width : 1);
  const height = Math.max(1, Number.isFinite(input.height) ? input.height : 1);
  const maxRadius = Math.min(width, height) * 0.5;
  const radius = clamp(input.radius ?? 22, 0, maxRadius);
  const bezel = clamp(input.bezel ?? CRYSTAL_OPTICS_DEFAULTS.bezel, 1, Math.min(24, maxRadius));
  const isDark = input.isDark ?? true;
  return {
    width,
    height,
    dpr: clamp(input.dpr ?? 1, 1, 3),
    radius,
    bottomRadius: clamp(input.bottomRadius ?? radius, 0, maxRadius),
    bezel,
    edgeScale: clamp(input.edgeScale ?? CRYSTAL_OPTICS_DEFAULTS.edgeScale, 0.4, 0.95),
    edgeFalloff: clamp(input.edgeFalloff ?? CRYSTAL_OPTICS_DEFAULTS.edgeFalloff, 1, 6),
    chromaticAberration: input.reducedChroma
      ? 0
      : clamp(input.chromaticAberration ?? CRYSTAL_OPTICS_DEFAULTS.chromaticAberration, 0, 0.6),
    fringeReach: clamp(input.fringeReach ?? CRYSTAL_OPTICS_DEFAULTS.fringeReach, 0, 12),
    isDark,
    bgColor: input.bgColor || (isDark ? '#141416' : '#f4f4f6'),
    inkColor: input.inkColor || (isDark ? '#fcfcfd' : '#101013'),
    accentColor: input.accentColor || '#d9a066',
    bodyAlpha: clamp(input.bodyAlpha ?? 1, 0, 1),
    refractive: Boolean(input.refractive),
    selected: Boolean(input.selected),
    reducedChroma: Boolean(input.reducedChroma),
  };
}

export function parseCssRgb(color: string, fallback: [number, number, number] = [24, 24, 26]): [number, number, number] {
  const value = color.trim();
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value);
  if (hex) {
    const raw = hex[1];
    const full = raw.length <= 4 ? [...raw].map((ch) => ch + ch).join('') : raw;
    return [
      Number.parseInt(full.slice(0, 2), 16),
      Number.parseInt(full.slice(2, 4), 16),
      Number.parseInt(full.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(value);
  if (rgb) {
    return [
      clamp(Math.round(Number(rgb[1])), 0, 255),
      clamp(Math.round(Number(rgb[2])), 0, 255),
      clamp(Math.round(Number(rgb[3])), 0, 255),
    ];
  }
  return fallback;
}

export function computeRefraction(
  nx: number,
  ny: number,
  within: number,
  maxBand: number,
  optics: Pick<CrystalGlassConfig, 'bezel' | 'edgeScale' | 'edgeFalloff' | 'chromaticAberration' | 'fringeReach'>,
): RefractionSample {
  const band = clamp(optics.bezel, 1, Math.max(1, maxBand));
  const edge = 1 - clamp(within / band, 0, 1);
  if (edge <= 0) {
    return { shiftGreen: [0, 0], shiftRed: [0, 0], shiftBlue: [0, 0], edge: 0, spread: 0 };
  }
  const curve = Math.pow(edge, optics.edgeFalloff);
  const basePull = band * (1 - optics.edgeScale);
  const pull = optics.chromaticAberration > 0.001
    ? Math.max(basePull, Math.min(optics.fringeReach / (optics.chromaticAberration * 2), band))
    : basePull;
  const gx = -nx * pull * curve;
  const gy = -ny * pull * curve;
  const spread = optics.chromaticAberration * curve;
  return {
    shiftGreen: [gx, gy],
    shiftRed: [gx * (1 - spread), gy * (1 - spread)],
    shiftBlue: [gx * (1 + spread), gy * (1 + spread)],
    edge,
    spread,
  };
}

export function boundedFringeChannel(split: number, middle: number, limit: number): number {
  return middle + clamp(split - middle, -limit, limit);
}

export function applyBodyTone(rgb: [number, number, number], isDark: boolean): [number, number, number] {
  const spec = isDark ? CRYSTAL_DARK_SPEC : CRYSTAL_LIGHT_SPEC;
  const luma = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  const delta = spec.liftChannel + luma * (spec.gain - spec.curve * luma) - luma;
  const tr = rgb[0] + delta;
  const tg = rgb[1] + delta;
  const tb = rgb[2] + delta;
  const tonedLuma = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
  return [
    clamp(tonedLuma + (tr - tonedLuma) * spec.saturation, 0, 1),
    clamp(tonedLuma + (tg - tonedLuma) * spec.saturation, 0, 1),
    clamp(tonedLuma + (tb - tonedLuma) * spec.saturation, 0, 1),
  ];
}

export function glassFaceColor({ bgColor, inkColor, accentColor, isDark }: GlassPalette) {
  const paper = parseCssRgb(bgColor);
  const ink = parseCssRgb(inkColor);
  const accent = parseCssRgb(accentColor);
  const channel = (i: number) => {
    const frost = paper[i] + (ink[i] - paper[i]) * GLASS_FROST.ink;
    return (frost + (accent[i] - frost) * GLASS_FROST.accent) / 255;
  };
  const face = applyBodyTone([channel(0), channel(1), channel(2)], isDark);
  return `rgb(${face.map(value => Math.round(value * 255)).join(' ')})`;
}

export function computeHairlineAlpha(nx: number, ny: number, outside: number, isDark: boolean): number {
  const spec = isDark ? CRYSTAL_DARK_SPEC : CRYSTAL_LIGHT_SPEC;
  if (outside <= -0.5 || outside >= spec.hairlineWidth) return 0;
  const flank = 1 - Math.abs(ny * -1 + nx * 0);
  const band = clamp(outside + 0.5, 0, 1) * (1 - smoothstep(0, spec.hairlineWidth, outside));
  const strength = spec.hairlineCap + (spec.hairlineSide - spec.hairlineCap) * flank;
  return clamp(strength * band, 0, 1);
}

export function easeRim(current: Uint8Array, target: Uint8Array, fraction: number) {
  let pending = false;
  for (let i = 0; i < current.length; i++) {
    const distance = target[i] - current[i];
    if (!distance) continue;
    current[i] += Math.sign(distance) * Math.ceil(Math.abs(distance) * fraction);
    pending ||= current[i] !== target[i];
  }
  return pending;
}

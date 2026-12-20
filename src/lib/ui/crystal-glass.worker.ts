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
  readonly interiorAlphaDark: number;
  readonly interiorAlphaLight: number;
  readonly rimAlphaDark: number;
  readonly rimAlphaLight: number;
}

export interface CrystalGlassInput {
  width: number;
  height: number;
  dpr?: number;
  radius?: number;
  bezel?: number;
  edgeScale?: number;
  edgeFalloff?: number;
  chromaticAberration?: number;
  fringeReach?: number;
  isDark?: boolean;
  bgColor?: string;
  sourceBg?: string;
  accentColor?: string;
  secondaryColor?: string;
  reducedChroma?: boolean;
}

export interface CrystalGlassConfig {
  width: number;
  height: number;
  dpr: number;
  radius: number;
  bezel: number;
  edgeScale: number;
  edgeFalloff: number;
  chromaticAberration: number;
  fringeReach: number;
  isDark: boolean;
  bgColor: string;
  sourceBg: string;
  accentColor: string;
  secondaryColor: string;
  reducedChroma: boolean;
}

export type CrystalWorkerMessage =
  | { type: 'init'; canvas: OffscreenCanvas; config: CrystalGlassConfig }
  | { type: 'config'; config: CrystalGlassConfig }
  | { type: 'backdrop'; bitmap: ImageBitmap | null }
  | { type: 'dispose' };

export interface CrystalCapabilityEnv {
  hasWindow: boolean;
  hasOffscreenCanvas: boolean;
  hasWorker: boolean;
  canTransfer: boolean;
  reducedMotion: boolean;
  reducedTransparency: boolean;
  highContrast: boolean;
}

export interface RoundedRectSample {
  distance: number;
  nx: number;
  ny: number;
}

export interface RefractionSample {
  shiftGreen: [number, number];
  shiftRed: [number, number];
  shiftBlue: [number, number];
  edge: number;
  spread: number;
}

export const CRYSTAL_MARGIN = 16;

export const CRYSTAL_CONTEXT: WebGLContextAttributes = Object.freeze({
  alpha: true,
  premultipliedAlpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance',
});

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
  chromaticAberration: 0.34,
  fringeReach: 6.5,
  interiorAlphaDark: 0.44,
  interiorAlphaLight: 0.46,
  rimAlphaDark: 0.72,
  rimAlphaLight: 0.64,
});

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

export function shouldUseCrystalGlass(env: CrystalCapabilityEnv): boolean {
  return env.hasWindow
    && env.hasOffscreenCanvas
    && env.hasWorker
    && env.canTransfer
    && !env.reducedMotion
    && !env.reducedTransparency
    && !env.highContrast;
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
    bezel,
    edgeScale: clamp(input.edgeScale ?? CRYSTAL_OPTICS_DEFAULTS.edgeScale, 0.4, 0.95),
    edgeFalloff: clamp(input.edgeFalloff ?? CRYSTAL_OPTICS_DEFAULTS.edgeFalloff, 1, 6),
    chromaticAberration: input.reducedChroma
      ? 0
      : clamp(input.chromaticAberration ?? CRYSTAL_OPTICS_DEFAULTS.chromaticAberration, 0, 0.6),
    fringeReach: clamp(input.fringeReach ?? CRYSTAL_OPTICS_DEFAULTS.fringeReach, 0, 12),
    isDark,
    bgColor: input.bgColor || (isDark ? '#141416' : '#f4f4f6'),
    sourceBg: input.sourceBg || input.bgColor || (isDark ? '#242228' : '#e6e4ec'),
    accentColor: input.accentColor || (isDark ? '#d9a066' : '#4a6cf7'),
    secondaryColor: input.secondaryColor || (isDark ? '#f4efe8' : '#18181b'),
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

export function roundedRectSdf(px: number, py: number, halfW: number, halfH: number, corner: number): RoundedRectSample {
  const radius = Math.min(Math.min(halfW, halfH), Math.max(0, corner));
  const qx = Math.abs(px) - (halfW - radius);
  const qy = Math.abs(py) - (halfH - radius);
  const sx = Math.max(qx, 0);
  const sy = Math.max(qy, 0);
  const spineLen = Math.hypot(sx, sy);
  let nx = 0;
  let ny = 1;
  if (spineLen > 0.0001) {
    nx = (sx / spineLen) * Math.sign(px + 0.00001);
    ny = (sy / spineLen) * Math.sign(py + 0.00001);
  } else if (qx > qy) {
    nx = Math.sign(px + 0.00001);
    ny = 0;
  } else {
    nx = 0;
    ny = Math.sign(py + 0.00001);
  }
  const distance = spineLen + Math.min(Math.max(qx, qy), 0) - radius;
  return { distance, nx, ny };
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

export function computeHairlineAlpha(nx: number, ny: number, outside: number, isDark: boolean): number {
  const spec = isDark ? CRYSTAL_DARK_SPEC : CRYSTAL_LIGHT_SPEC;
  if (outside <= -0.5 || outside >= spec.hairlineWidth) return 0;
  const flank = 1 - Math.abs(ny * -1 + nx * 0);
  const band = clamp(outside + 0.5, 0, 1) * (1 - smoothstep(0, spec.hairlineWidth, outside));
  const strength = spec.hairlineCap + (spec.hairlineSide - spec.hairlineCap) * flank;
  return clamp(strength * band, 0, 1);
}

const FRAGMENT_BODY = `
precision highp float;
uniform sampler2D backdropTexture;
uniform vec2 viewport, cardCenter, cardSize;
uniform vec3 bgColor, sourceBg, accentColor, secondaryColor;
uniform float pixel, radius, bezel, edgeScale, edgeFalloff, chromaticAberration, fringeReach, dark, hasTexture;

const vec2 lightAxis = vec2(0.0, -1.0);
const float glassShinePower = 3.0;
const float glassBevel = 1.2;
const float glassShadeStart = 0.0;
const float glassShadePeak = 7.0;
const float glassShadeEnd = 18.0;
const float glassSideShadeStart = 5.0;
const float glassSideShadeEnd = 17.0;
const float glassEdgeWidth = 0.67;
const float shadowOpacity = 0.012;
const float shadowSigma = 2.2;
const float shadowOffset = 7.0;

float gaussianEdge(float x) {
  float a = abs(x) * 0.70710678;
  float t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  float e = 1.0 - 1.0 / (t * t * t * t);
  return 0.5 * (1.0 + sign(x) * e);
}

float shapeDistance(vec2 p, vec2 halfSize, float corner, out vec2 normal) {
  float r = min(min(halfSize.x, halfSize.y), max(corner, 0.0));
  vec2 q = abs(p) - (halfSize - r);
  vec2 spine = max(q, 0.0);
  normal = vec2(0.0, 1.0);
  if (length(spine) > 0.0001) {
    normal = normalize(spine) * sign(p + vec2(0.00001));
  } else if (q.x > q.y) {
    normal = vec2(sign(p.x + 0.00001), 0.0);
  } else {
    normal = vec2(0.0, sign(p.y + 0.00001));
  }
  return length(spine) + min(max(q.x, q.y), 0.0) - r;
}

float cardShadow(vec2 p, vec2 halfSize, float corner) {
  vec2 unusedNormal;
  float d = shapeDistance(p - vec2(0.0, shadowOffset), halfSize, corner, unusedNormal);
  return shadowOpacity * (1.0 - gaussianEdge(d / shadowSigma));
}

float bevelGleam(vec2 normal, float tilt, vec3 lightDir) {
  vec3 surface = vec3(normal * sin(tilt), cos(tilt));
  return pow(max(dot(surface, lightDir), 0.0), glassShinePower);
}

vec3 glassFinish(vec3 seen, vec2 normal, float within) {
  float glassShade = mix(0.019, 0.017, dark);
  float glassShine = mix(31.0, 44.0, dark) / 255.0;
  float glassSheen = mix(10.0, 12.0, dark) / 255.0;
  float sheenDepth = mix(6.0, 5.5, dark);
  float mul = 1.0;
  float add = 0.0;
  float facing = dot(normal, lightAxis);
  float darken = 0.0;
  if (within < glassShadeEnd && facing > 0.0) {
    float bump = smoothstep(glassShadeStart, glassShadePeak, within) * (1.0 - smoothstep(glassShadePeak, glassShadeEnd, within));
    darken += glassShade * facing * bump;
  }
  if (within < glassSideShadeEnd) {
    float flank = 1.0 - abs(facing);
    float flankBand = 1.0 - smoothstep(glassSideShadeStart, glassSideShadeEnd, within);
    darken += glassShade * flank * flankBand;
  }
  if (darken > 0.0) {
    mul *= 1.0 - clamp(darken, 0.0, 1.0);
  }
  if (within < sheenDepth) {
    float entry = facing > 0.0 ? pow(facing, glassShinePower) : 0.0;
    float exitArc = facing < 0.0 ? pow(-facing, glassShinePower) : 0.0;
    float carried = 1.0 - clamp(within / max(sheenDepth, 0.001), 0.0, 1.0);
    float s = clamp(glassSheen * (entry + exitArc) * carried, 0.0, 1.0);
    mul *= 1.0 - s;
    add = add * (1.0 - s) + s;
  }
  if (within < glassBevel) {
    float tilt = (1.0 - clamp(within / glassBevel, 0.0, 1.0)) * 1.5707963;
    float gleam = glassShine * (
      bevelGleam(normal, tilt, vec3(lightAxis, 0.0)) +
      bevelGleam(normal, tilt, vec3(-lightAxis, 0.0))
    );
    add += gleam;
  }
  return min(seen * mul + add, vec3(1.0));
}

float glassHairline(vec2 normal, float outside) {
  if (outside <= -0.5 || outside >= glassEdgeWidth) return 0.0;
  float flank = 1.0 - abs(dot(normal, lightAxis));
  float sideStrength = mix(78.0, 77.0, dark) / 255.0;
  float capStrength = mix(24.0, 0.0, dark) / 255.0;
  float band = clamp(outside + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.0, glassEdgeWidth, outside));
  return clamp(mix(capStrength, sideStrength, flank) * band, 0.0, 1.0);
}

vec3 bodyTone(vec3 seen) {
  float lift = mix(132.5, 32.0, dark) / 255.0;
  float gain = mix(0.474, 0.99, dark);
  float curve = mix(0.0, 0.395, dark);
  float saturation = mix(0.9, 1.2, dark);
  vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float luma = dot(seen, weights);
  vec3 toned = seen + vec3(lift) + vec3(luma * (gain - curve * luma) - luma);
  float tonedLuma = dot(toned, weights);
  return clamp(vec3(tonedLuma) + (toned - vec3(tonedLuma)) * saturation, 0.0, 1.0);
}

vec3 boundedFringe(vec3 split, vec3 middle, float limit) {
  return middle + clamp(split - middle, -limit, limit);
}

vec2 mirrorUv(vec2 uv) {
  vec2 m = mod(uv, 2.0);
  return 1.0 - abs(m - 1.0);
}

vec3 sampleProceduralField(vec2 localPos) {
  vec2 uv = localPos / max(cardSize, vec2(1.0)) + 0.5;
  float waveA = sin((uv.x * 3.2 + uv.y * 2.1) * 3.14159265);
  float waveB = cos((uv.x * 2.1 - uv.y * 3.4) * 3.14159265);
  float band = smoothstep(-0.3, 0.3, waveA * 0.58 + waveB * 0.42);
  float glint = smoothstep(0.35, 0.92, sin((uv.x * 4.4 - uv.y * 2.8) * 3.14159265));
  vec3 base = mix(bgColor, sourceBg, clamp(0.32 + 0.48 * uv.y + 0.2 * waveB, 0.0, 1.0));
  vec3 tinted = mix(base, accentColor, band * 0.62);
  return mix(tinted, secondaryColor, glint * 0.42);
}

vec3 sampleBackdrop(vec2 localPos) {
  if (hasTexture > 0.5) {
    vec2 uv = (localPos / max(cardSize, vec2(1.0))) * vec2(0.88, 0.84) + 0.5;
    return SAMPLE(backdropTexture, mirrorUv(uv)).rgb;
  }
  return sampleProceduralField(localPos);
}

vec4 over(vec4 topLayer, vec4 base) {
  return topLayer + base * (1.0 - topLayer.a);
}

vec4 crystalColor(vec2 here) {
  vec2 halfSize = cardSize * 0.5;
  vec2 p = here - cardCenter;
  vec2 normal;
  float d = shapeDistance(p, halfSize, radius, normal);
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float hairline = glassHairline(normal, d);
  vec4 baseShadow = vec4(0.0, 0.0, 0.0, cardShadow(p, halfSize, radius) * (1.0 - cover));
  if (cover <= 0.0) {
    return over(vec4(0.0, 0.0, 0.0, hairline), baseShadow);
  }
  float within = max(-d, 0.0);
  float band = clamp(bezel, 1.0, min(halfSize.x, halfSize.y));
  float edge = 1.0 - clamp(within / band, 0.0, 1.0);
  vec3 calm = mix(bgColor, sourceBg, 0.32);
  vec3 seen = calm;
  float fresnel = 0.0;
  if (edge > 0.001) {
    float curve = pow(edge, edgeFalloff);
    fresnel = pow(edge, 2.2);
    float basePull = band * (1.0 - edgeScale);
    float pull = chromaticAberration > 0.001
      ? max(basePull, min(fringeReach / (chromaticAberration * 2.0), band))
      : basePull;
    vec2 shiftGreen = -normal * pull * curve;
    float spread = chromaticAberration * curve;
    vec2 shiftRed = shiftGreen * (1.0 - spread);
    vec2 shiftBlue = shiftGreen * (1.0 + spread);
    vec3 middle = sampleBackdrop(p + shiftGreen);
    vec3 refracted = middle;
    if (spread > 0.0005) {
      vec3 split = vec3(
        sampleBackdrop(p + shiftRed).r,
        middle.g,
        sampleBackdrop(p + shiftBlue).b
      );
      refracted = boundedFringe(split, middle, 0.42);
    }
    vec3 dispersion = refracted - middle;
    vec3 rim = mix(calm, middle, 0.32) + dispersion * 0.86;
    seen = mix(calm, rim, pow(edge, 5.8));
  }
  vec3 toned = bodyTone(seen);
  vec3 finished = glassFinish(toned, normal, within);
  float interiorAlpha = mix(0.46, 0.44, dark);
  float rimAlpha = mix(0.64, 0.72, dark);
  float bodyAlpha = mix(interiorAlpha, rimAlpha, fresnel);
  vec4 glassLayer = vec4(finished * bodyAlpha, bodyAlpha) * cover;
  vec4 composited = over(glassLayer, baseShadow);
  return over(vec4(0.0, 0.0, 0.0, hairline), composited);
}

void main() {
  OUTPUT = crystalColor(vec2(gl_FragCoord.x * pixel, viewport.y - gl_FragCoord.y * pixel));
}
`;

export function buildCrystalShaderSources(modern: boolean): { vertex: string; fragment: string } {
  const vertex = (modern ? '#version 300 es\nin' : 'attribute')
    + ' vec2 point; void main() { gl_Position = vec4(point, 0.0, 1.0); }';
  const fragment = (modern ? '#version 300 es\nout highp vec4 result;\n' : '')
    + FRAGMENT_BODY
      .replaceAll('SAMPLE', modern ? 'texture' : 'texture2D')
      .replaceAll('OUTPUT', modern ? 'result' : 'gl_FragColor');
  return { vertex, fragment };
}

interface CrystalRenderer {
  render: (config: CrystalGlassConfig, bitmap?: ImageBitmap | null) => void;
  dispose: () => void;
}

function createWebGLRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext, modern: boolean): CrystalRenderer {
  const { vertex, fragment } = buildCrystalShaderSources(modern);
  const program = gl.createProgram()!;
  function compile(type: number, source: string) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? 'Crystal shader compile failed';
      gl.deleteShader(shader);
      throw new Error(log);
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  compile(gl.VERTEX_SHADER, vertex);
  compile(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'Crystal program link failed');
  }
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const point = gl.getAttribLocation(program, 'point');
  gl.enableVertexAttribArray(point);
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 24, 26, 255]));

  const locations = new Map<string, WebGLUniformLocation | null>();
  function uniform(name: string) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  }
  gl.uniform1i(uniform('backdropTexture'), 0);

  let hasTexture = false;

  return {
    render(config, bitmap) {
      if (bitmap !== undefined) {
        if (bitmap === null) {
          hasTexture = false;
        } else {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
          bitmap.close();
          hasTexture = true;
        }
      }
      const viewportW = config.width + CRYSTAL_MARGIN * 2;
      const viewportH = config.height + CRYSTAL_MARGIN * 2;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uniform('viewport'), viewportW, viewportH);
      gl.uniform2f(uniform('cardCenter'), viewportW * 0.5, viewportH * 0.5);
      gl.uniform2f(uniform('cardSize'), config.width, config.height);
      const bg = parseCssRgb(config.bgColor, config.isDark ? [24, 24, 26] : [245, 245, 247]);
      const src = parseCssRgb(config.sourceBg, bg);
      const accent = parseCssRgb(config.accentColor, config.isDark ? [217, 160, 102] : [74, 108, 247]);
      const secondary = parseCssRgb(config.secondaryColor, config.isDark ? [244, 239, 232] : [24, 24, 27]);
      gl.uniform3f(uniform('bgColor'), bg[0] / 255, bg[1] / 255, bg[2] / 255);
      gl.uniform3f(uniform('sourceBg'), src[0] / 255, src[1] / 255, src[2] / 255);
      gl.uniform3f(uniform('accentColor'), accent[0] / 255, accent[1] / 255, accent[2] / 255);
      gl.uniform3f(uniform('secondaryColor'), secondary[0] / 255, secondary[1] / 255, secondary[2] / 255);
      gl.uniform1f(uniform('pixel'), 1 / config.dpr);
      gl.uniform1f(uniform('radius'), config.radius);
      gl.uniform1f(uniform('bezel'), config.bezel);
      gl.uniform1f(uniform('edgeScale'), config.edgeScale);
      gl.uniform1f(uniform('edgeFalloff'), config.edgeFalloff);
      gl.uniform1f(uniform('chromaticAberration'), config.chromaticAberration);
      gl.uniform1f(uniform('fringeReach'), config.fringeReach);
      gl.uniform1f(uniform('dark'), Number(config.isDark));
      gl.uniform1f(uniform('hasTexture'), Number(hasTexture));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      if (texture) gl.deleteTexture(texture);
      if (buffer) gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}

function run(scope: DedicatedWorkerGlobalScope) {
  let surface: OffscreenCanvas | undefined;
  let renderer: CrystalRenderer | undefined;
  let current: CrystalGlassConfig | undefined;
  let ready = false;

  function resize(config: CrystalGlassConfig) {
    if (!surface) return;
    const width = Math.max(1, Math.round((config.width + CRYSTAL_MARGIN * 2) * config.dpr));
    const height = Math.max(1, Math.round((config.height + CRYSTAL_MARGIN * 2) * config.dpr));
    if (surface.width !== width) surface.width = width;
    if (surface.height !== height) surface.height = height;
  }

  function fail() {
    renderer?.dispose();
    renderer = undefined;
    ready = false;
    scope.postMessage('failed');
  }

  scope.onmessage = ({ data }: MessageEvent<CrystalWorkerMessage>) => {
    try {
      if (data.type === 'dispose') {
        renderer?.dispose();
        renderer = undefined;
        ready = false;
        return;
      }
      if (data.type === 'init') {
        surface = data.canvas;
        current = normalizeCrystalConfig(data.config);
        resize(current);
        const modern = surface.getContext('webgl2', CRYSTAL_CONTEXT);
        const gl = modern ?? surface.getContext('webgl', CRYSTAL_CONTEXT);
        if (!gl) {
          fail();
          return;
        }
        surface.addEventListener('webglcontextlost', () => fail());
        renderer = createWebGLRenderer(gl, Boolean(modern));
        renderer.render(current);
        if (!ready) {
          ready = true;
          scope.postMessage('ready');
        }
        return;
      }
      if (data.type === 'config') {
        if (!renderer) return;
        current = normalizeCrystalConfig(data.config);
        resize(current);
        renderer.render(current);
        return;
      }
      if (data.type === 'backdrop') {
        if (!renderer || !current) {
          data.bitmap?.close();
          return;
        }
        renderer.render(current, data.bitmap);
      }
    } catch {
      if (data.type === 'backdrop') data.bitmap?.close();
      fail();
    }
  };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  run(self as unknown as DedicatedWorkerGlobalScope);
}

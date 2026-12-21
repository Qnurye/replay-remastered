import { RIM_SAMPLES } from './glass-lighting';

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
  reducedChroma: boolean;
}

export type CrystalWorkerMessage =
  | { type: 'init'; canvas: OffscreenCanvas; config: CrystalGlassConfig }
  | { type: 'config'; config: CrystalGlassConfig }
  | { type: 'light'; rim: Uint8Array }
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
uniform vec3 bgColor;
uniform float pixel, radius, bezel, edgeScale, edgeFalloff, chromaticAberration, fringeReach, dark;

const float glassBevel = 1.25;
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

float incident(vec2 pos, vec2 normal) {
  vec2 uv = clamp(pos / cardSize + 0.5, 0.0, 1.0);
  uv = (uv * ${RIM_SAMPLES - 1}.0 + 0.5) / ${RIM_SAMPLES}.0;
  vec4 across = SAMPLE(backdropTexture, vec2(uv.x, 0.5));
  vec4 along = SAMPLE(backdropTexture, vec2(uv.y, 0.5));
  float vertical = normal.y < 0.0 ? across.r : across.b;
  float lateral = normal.x < 0.0 ? along.a : along.g;
  return (mix(lateral, vertical, normal.y * normal.y) * 255.0 - 128.0) / 127.0;
}

vec3 glassFinish(vec3 seen, vec2 normal, float within, float light) {
  float cap = normal.y * normal.y;
  float shine = mix(31.0, 44.0, dark) / 255.0;
  float facing = mix(0.38, 1.0, cap) * (1.0 - 0.18 * normal.y);
  float reflected = max(0.0, light);
  float shade = max(0.0, -light);
  float crest = 1.0 - smoothstep(0.0, glassBevel, within);
  float falloff = 1.0 - smoothstep(0.0, 6.0, within);
  float gleam = facing * (shine * crest + 0.05 * falloff);
  gleam = gleam * (1.0 - 0.88 * shade) + reflected * (0.55 * crest + 0.2 * falloff);
  float inner = (0.04 + 0.28 * shade) * (1.0 - crest) * falloff;
  return clamp(seen * (1.0 - inner) + vec3(gleam), 0.0, 1.0);
}

float glassHairline(vec2 normal, float outside) {
  if (outside <= -0.5 || outside >= glassEdgeWidth) return 0.0;
  float flank = 1.0 - abs(normal.y);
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

vec4 over(vec4 topLayer, vec4 base) {
  return topLayer + base * (1.0 - topLayer.a);
}

vec4 crystalColor(vec2 here) {
  vec2 halfSize = cardSize * 0.5;
  vec2 p = here - cardCenter;
  vec2 normal;
  float d = shapeDistance(p, halfSize, radius, normal);
  float band = clamp(bezel, 1.0, min(halfSize.x, halfSize.y));
  if (d <= -band) return vec4(0.0);
  float cover = clamp(0.5 - d, 0.0, 1.0);
  float hairline = glassHairline(normal, d);
  vec4 baseShadow = vec4(0.0, 0.0, 0.0, cardShadow(p, halfSize, radius) * (1.0 - cover));
  if (cover <= 0.0) {
    return over(vec4(0.0, 0.0, 0.0, hairline), baseShadow);
  }
  float within = max(-d, 0.0);
  float edge = 1.0 - within / band;
  float curve = pow(edge, edgeFalloff);
  float basePull = band * (1.0 - edgeScale);
  float pull = chromaticAberration > 0.001
    ? max(basePull, min(fringeReach / (chromaticAberration * 2.0), band))
    : basePull;
  vec2 tangent = vec2(-normal.y, normal.x);
  vec2 ray = -normal - tangent * dot(p / halfSize, tangent) * 0.42;
  vec2 shift = ray * pull * curve;
  float light = incident(p + shift, normal);
  float spread = chromaticAberration * curve;
  vec3 fringe = vec3(0.0);
  if (spread > 0.01) {
    vec3 split = vec3(incident(p + shift * (1.0 - spread), normal), light, incident(p + shift * (1.0 + spread), normal));
    fringe = boundedFringe(split, vec3(light), 0.035) - vec3(light);
  }
  float fresnel = pow(edge, 3.8);
  vec3 toned = bodyTone(bgColor);
  vec3 finished = glassFinish(toned, normal, within, light) + fringe;
  finished = clamp(finished, 0.0, 1.0);
  float rimAlpha = mix(${CRYSTAL_OPTICS_DEFAULTS.rimAlphaLight}, ${CRYSTAL_OPTICS_DEFAULTS.rimAlphaDark}, dark) * fresnel;
  vec4 glassLayer = vec4(finished * rimAlpha, rimAlpha) * cover;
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
  render: (config: CrystalGlassConfig, rim: Uint8Array, bg: number[], dark: number) => void;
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
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, RIM_SAMPLES, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  const locations = new Map<string, WebGLUniformLocation | null>();
  function uniform(name: string) {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  }
  gl.uniform1i(uniform('backdropTexture'), 0);

  return {
    render(config, rim, bg, dark) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RIM_SAMPLES, 1, gl.RGBA, gl.UNSIGNED_BYTE, rim);
      const viewportW = config.width + CRYSTAL_MARGIN * 2;
      const viewportH = config.height + CRYSTAL_MARGIN * 2;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uniform('viewport'), viewportW, viewportH);
      gl.uniform2f(uniform('cardCenter'), viewportW * 0.5, viewportH * 0.5);
      gl.uniform2f(uniform('cardSize'), config.width, config.height);
      gl.uniform3f(uniform('bgColor'), bg[0] / 255, bg[1] / 255, bg[2] / 255);
      gl.uniform1f(uniform('pixel'), 1 / config.dpr);
      gl.uniform1f(uniform('radius'), config.radius);
      gl.uniform1f(uniform('bezel'), config.bezel);
      gl.uniform1f(uniform('edgeScale'), config.edgeScale);
      gl.uniform1f(uniform('edgeFalloff'), config.edgeFalloff);
      gl.uniform1f(uniform('chromaticAberration'), config.chromaticAberration);
      gl.uniform1f(uniform('fringeReach'), config.fringeReach);
      gl.uniform1f(uniform('dark'), dark);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      if (texture) gl.deleteTexture(texture);
      if (buffer) gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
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

function run(scope: DedicatedWorkerGlobalScope) {
  let surface: OffscreenCanvas | undefined;
  let renderer: CrystalRenderer | undefined;
  let current: CrystalGlassConfig | undefined;
  const rim = new Uint8Array(RIM_SAMPLES * 4).fill(128);
  let targetRim: Uint8Array = rim;
  let background = [0, 0, 0];
  let targetBackground = background;
  let dark = 0;
  let frame = 0;
  let lastFrame = 0;

  function render(now: number) {
    frame = 0;
    if (!renderer || !current) return;
    const elapsed = Math.min(40, Math.max(1, now - lastFrame));
    lastFrame = now;
    const amount = 1 - Math.exp(-elapsed / 55);
    let pending = easeRim(rim, targetRim, amount);
    for (let i = 0; i < 3; i++) {
      const delta = targetBackground[i] - background[i];
      background[i] += Math.abs(delta) < 0.5 ? delta : delta * amount;
      pending ||= background[i] !== targetBackground[i];
    }
    const change = Number(current.isDark) - dark;
    dark += Math.abs(change) < 0.004 ? change : change * amount;
    resize(current);
    renderer.render(current, rim, background, dark);
    if (pending || dark !== Number(current.isDark)) schedule();
  }

  function schedule() {
    if (frame) return;
    frame = scope.requestAnimationFrame
      ? scope.requestAnimationFrame(render)
      : scope.setTimeout(() => render(performance.now()), 16);
  }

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
    scope.postMessage('failed');
  }

  scope.onmessage = ({ data }: MessageEvent<CrystalWorkerMessage>) => {
    try {
      if (data.type === 'dispose') {
        renderer?.dispose();
        renderer = undefined;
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
        background = parseCssRgb(current.bgColor);
        targetBackground = background;
        dark = Number(current.isDark);
        renderer.render(current, rim, background, dark);
        scope.postMessage('ready');
        return;
      }
      if (!renderer || !current) return;
      if (data.type === 'config') {
        current = normalizeCrystalConfig(data.config);
        targetBackground = parseCssRgb(current.bgColor);
      } else if (data.type === 'light') {
        targetRim = data.rim;
      }
      schedule();
    } catch {
      fail();
    }
  };
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  run(self as unknown as DedicatedWorkerGlobalScope);
}

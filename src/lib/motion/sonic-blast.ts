export const BLAST_MARGIN_PX = 48;
export const IGNITION_MS = 90;
export const IGNITION_REACH = 0.42;
export const SHOCK_SHARPNESS = 4.2;
export const EMERGE_START_MS = 240;
export const EMERGE_DURATION_MS = 520;
export const EMERGE_END_MS = EMERGE_START_MS + EMERGE_DURATION_MS;
export const BLAST_END_MS = 650;
export const CANVAS_END_MS = Math.max(BLAST_END_MS, EMERGE_END_MS);
export const MIN_BLAST_MS = 360;
export const REVEAL_MS = 420;
export const ABORT_MS = 240;
export const CALM_FADE_MS = 320;
export const VEIL_TRAIL_PX = 26;
export const PULSE_EPOCH_MS = EMERGE_END_MS;
export const PULSE_PERIOD_MS = 2400;
export const AURA_SPEED_PX_PER_MS = 0.42;
export const AURA_ECHO_MS = 260;
export const LIT_LEAD_MS = PULSE_PERIOD_MS * 0.1;
export const SLEEVE_REFERENCE_PX = 212;
export const CRATE_RADIUS = 6;

export const CHORD = [4, 5, 6, 8, 10] as const;

const TAU = Math.PI * 2;
const GROOVE_ATTACK_MS = 28;
const BUTTON_FLASH_MS = 140;
const GROOVE_DECAY_MS = 220;
const AURA_GAINS = [1, 0.46] as const;
const AURA_FADE_REACH_PX = AURA_SPEED_PX_PER_MS * PULSE_PERIOD_MS * 0.86;

export interface RingProfile {
  delayMs: number;
  durationMs: number;
  reach: number;
  gain: number;
  lobes: number;
  widthFrom: number;
  widthTo: number;
}

export const RINGS: readonly RingProfile[] = CHORD.map((lobes, index) => ({
  delayMs: 40 + index * 36,
  durationMs: 540 - Math.round(Math.sqrt(index) * 60),
  reach: CHORD[0] / lobes,
  gain: index === 0 ? 1 : 0.68 / Math.sqrt(index),
  lobes,
  widthFrom: index === 0 ? 16 : 6 - index * 0.8,
  widthTo: index === 0 ? 2.4 : 1,
}));

export const PRIMARY = RINGS[0];

export interface RingState {
  radius: number;
  opacity: number;
  lineWidth: number;
  chroma: number;
}

export interface IgnitionState {
  radius: number;
  intensity: number;
}

export interface Groove {
  angle: number;
  reach: number;
  kind: 'tick' | 'arc';
  length: number;
  span: number;
  tone: number;
  gain: number;
}

export interface CrateSlot {
  offset: number;
  shift: number;
  depth: number;
  rotateY: number;
  scale: number;
  zIndex: number;
  shade: number;
  peek: number;
  lit: number;
  opacity: number;
}

export interface AuraState {
  radius: number;
  opacity: number;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = unit((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const ax = 1 + 3 * x1 - 3 * x2;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 1 + 3 * y1 - 3 * y2;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const sampleY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;

  function solve(x: number) {
    let s = x;
    for (let step = 0; step < 8; step += 1) {
      const error = sampleX(s) - x;
      if (Math.abs(error) < 1e-7) return s;
      const slope = slopeX(s);
      if (Math.abs(slope) < 1e-6) break;
      s -= error / slope;
    }
    let low = 0;
    let high = 1;
    s = x;
    while (high - low > 1e-7) {
      if (sampleX(s) < x) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return s;
  }

  return (progress: number) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;
    return sampleY(solve(progress));
  };
}

export const editorialEase = cubicBezier(0.22, 1, 0.36, 1);

function shockEase(progress: number) {
  return (1 - Math.exp(-SHOCK_SHARPNESS * progress)) / (1 - Math.exp(-SHOCK_SHARPNESS));
}

export function maxCornerDistance(originX: number, originY: number, width: number, height: number) {
  return Math.max(
    Math.hypot(originX, originY),
    Math.hypot(width - originX, originY),
    Math.hypot(originX, height - originY),
    Math.hypot(width - originX, height - originY),
  );
}

export function blastReach(originX: number, originY: number, width: number, height: number) {
  return maxCornerDistance(originX, originY, width, height) + BLAST_MARGIN_PX;
}

export function shockwaveRadius(elapsedMs: number, maxRadius: number, durationMs: number) {
  if (elapsedMs <= 0 || maxRadius <= 0) return 0;
  if (durationMs <= 0 || elapsedMs >= durationMs) return maxRadius;
  return maxRadius * shockEase(elapsedMs / durationMs);
}

export function shockwaveArrival(distance: number, maxRadius: number, durationMs: number) {
  if (distance <= 0 || maxRadius <= 0) return 0;
  if (distance >= maxRadius) return durationMs;
  const swept = (distance / maxRadius) * (1 - Math.exp(-SHOCK_SHARPNESS));
  return (-durationMs / SHOCK_SHARPNESS) * Math.log(1 - swept);
}

export function harmonicRingState(elapsedMs: number, ringIndex: number, maxRadius: number): RingState {
  const ring = RINGS[ringIndex];
  if (!ring) return { radius: 0, opacity: 0, lineWidth: 0, chroma: 0 };
  const local = elapsedMs - ring.delayMs;
  const reach = maxRadius * ring.reach;
  if (local <= 0) return { radius: 0, opacity: 0, lineWidth: 0, chroma: 0 };
  if (local >= ring.durationMs) return { radius: reach, opacity: 0, lineWidth: 0, chroma: 0 };
  const progress = local / ring.durationMs;
  const attack = smoothstep(0, 0.07, progress);
  return {
    radius: shockwaveRadius(local, reach, ring.durationMs),
    opacity: ring.gain * attack * (1 - progress) ** 1.6,
    lineWidth: mix(ring.widthFrom, ring.widthTo, 1 - (1 - progress) ** 3),
    chroma: ring.gain * (1 - progress) ** 2,
  };
}

export function ignitionState(elapsedMs: number, maxRadius: number): IgnitionState {
  if (elapsedMs <= 0) return { radius: 0, intensity: 0 };
  const attack = smoothstep(0, 18, elapsedMs);
  const decay = Math.exp(-Math.max(0, elapsedMs - 18) / 95);
  return {
    radius: shockwaveRadius(elapsedMs, maxRadius * IGNITION_REACH, IGNITION_MS * 2.2),
    intensity: attack * decay,
  };
}

export function veilRadius(elapsedMs: number, maxRadius: number) {
  const local = elapsedMs - PRIMARY.delayMs;
  if (local <= 0) return 0;
  if (local >= PRIMARY.durationMs) return maxRadius;
  const trail = VEIL_TRAIL_PX * (1 - local / PRIMARY.durationMs);
  return Math.max(0, shockwaveRadius(local, maxRadius, PRIMARY.durationMs) - trail);
}

export function primaryArrival(distance: number, maxRadius: number) {
  return PRIMARY.delayMs + shockwaveArrival(distance, maxRadius, PRIMARY.durationMs);
}

export function skeletonEmergence(elapsedMs: number) {
  return editorialEase(unit((elapsedMs - EMERGE_START_MS) / EMERGE_DURATION_MS));
}

export function wakeDelay(distance: number, maxRadius: number, stagger = 0) {
  return Math.max(EMERGE_START_MS, primaryArrival(distance, maxRadius)) + stagger;
}

export function acousticWaveOffset(angleRad: number, timeSec: number, harmonic: number, amplitude: number) {
  if (amplitude === 0) return 0;
  const lobes = Math.max(1, Math.round(harmonic));
  const drift = timeSec * TAU * 0.9;
  return (
    amplitude *
    (0.62 * Math.sin(lobes * angleRad + drift) +
      0.26 * Math.sin((lobes * 2 + 1) * angleRad - drift * 1.7 + 1.3) +
      0.12 * Math.sin((lobes * 3 + 2) * angleRad + drift * 2.3 + 2.1))
  );
}

export function grooveIntensity(sinceArrivalMs: number) {
  if (sinceArrivalMs <= 0) return 0;
  return smoothstep(0, GROOVE_ATTACK_MS, sinceArrivalMs) * Math.exp(-Math.max(0, sinceArrivalMs - GROOVE_ATTACK_MS) / GROOVE_DECAY_MS);
}

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function spectrum(angle: number) {
  return 0.35 + 0.65 * Math.abs(Math.sin(angle * 3) * 0.6 + Math.sin(angle * 7 + 1.1) * 0.4);
}

export function grooveField(ticks = 132, arcs = 72, seed = 0x5e11d): Groove[] {
  const random = seededRandom(seed);
  const field: Groove[] = [];
  for (let index = 0; index < ticks; index += 1) {
    const angle = ((index + random() * 0.6) / ticks) * TAU;
    field.push({
      angle,
      reach: 0.14 + random() * 0.84,
      kind: 'tick',
      length: 6 + spectrum(angle) * 18,
      span: 0,
      tone: Math.floor(random() * 4),
      gain: 0.45 + random() * 0.55,
    });
  }
  for (let index = 0; index < arcs; index += 1) {
    const ring = 4 + Math.floor(random() * 92);
    field.push({
      angle: random() * TAU,
      reach: ring / 100,
      kind: 'arc',
      length: 0,
      span: 0.04 + random() * 0.2,
      tone: Math.floor(random() * 4),
      gain: 0.35 + random() * 0.5,
    });
  }
  return field;
}

export function sleeveSize(viewportWidth: number, viewportHeight: number, crateWidth: number) {
  if (viewportWidth >= 720) {
    return Math.max(128, Math.min(272, Math.round(crateWidth * 0.66), viewportHeight - 230));
  }
  return Math.max(128, Math.min(SLEEVE_REFERENCE_PX, Math.round(crateWidth * 0.55), viewportHeight - 450));
}

export function crateSlot(offset: number): CrateSlot {
  const abs = Math.abs(offset);
  const side = Math.sign(offset);
  const near = Math.min(1, abs);
  const far = Math.max(0, abs - 1);
  const spread = near * 148 + far * 46 + Math.sin(near * Math.PI) * 18;
  return {
    offset,
    shift: (side * spread) / SLEEVE_REFERENCE_PX,
    depth: abs < 1 ? (1 - abs) * 34 - abs * 64 : -64 - far * 18,
    rotateY: side === 0 ? 0 : -side * near * 52,
    scale: abs < 1 ? 1 - abs * 0.14 : Math.max(0.72, 0.86 - far * 0.04),
    zIndex: 100 - Math.round(abs * 12),
    shade: Math.min(0.68, near * 0.36 + far * 0.06),
    peek: Math.max(0, 1 - abs * 1.6),
    lit: Math.max(0, 1 - abs * 1.15),
    opacity: unit(CRATE_RADIUS + 0.5 - abs),
  };
}

export function auraPulse(sinceEpochMs: number, index: number): AuraState {
  const gain = AURA_GAINS[index];
  if (gain === undefined || sinceEpochMs < 0) return { radius: 0, opacity: 0 };
  const local = sinceEpochMs - index * AURA_ECHO_MS;
  if (local < 0) return { radius: 0, opacity: 0 };
  const phase = local % PULSE_PERIOD_MS;
  const radius = phase * AURA_SPEED_PX_PER_MS;
  const fade = unit(1 - radius / AURA_FADE_REACH_PX) ** 1.5;
  return { radius, opacity: gain * smoothstep(0, 140, phase) * fade };
}

export function pulseLitDelay(distance: number) {
  return PULSE_EPOCH_MS + Math.max(0, distance) / AURA_SPEED_PX_PER_MS - LIT_LEAD_MS;
}

export interface BlastSceneInput {
  x: number;
  y: number;
  width: number;
  height: number;
  buttonWidth?: number;
  buttonHeight?: number;
  focusX?: number;
  focusY?: number;
  focusRadius?: number;
}

export interface PlacedGroove extends Groove {
  distance: number;
  arrival: number;
}

export interface BlastScene {
  x: number;
  y: number;
  width: number;
  height: number;
  maxRadius: number;
  buttonWidth: number;
  buttonHeight: number;
  focusX: number;
  focusY: number;
  focusRadius: number;
  grooves: PlacedGroove[];
}

export function createBlastScene(input: BlastSceneInput): BlastScene {
  const maxRadius = blastReach(input.x, input.y, input.width, input.height);
  return {
    x: input.x,
    y: input.y,
    width: input.width,
    height: input.height,
    maxRadius,
    buttonWidth: Math.max(0, input.buttonWidth ?? 0),
    buttonHeight: Math.max(0, input.buttonHeight ?? 0),
    focusX: input.focusX ?? input.width / 2,
    focusY: input.focusY ?? input.height * 0.42,
    focusRadius: input.focusRadius ?? Math.min(input.width, input.height) * 0.3,
    grooves: grooveField().map((groove) => {
      const distance = groove.reach * maxRadius;
      return { ...groove, distance, arrival: primaryArrival(distance, maxRadius) };
    }),
  };
}

type Rgb = readonly [number, number, number];

const IVORY: Rgb = [255, 247, 232];
const CREAM: Rgb = [241, 235, 226];
const AMBER: Rgb = [217, 160, 102];
const TERRACOTTA: Rgb = [216, 100, 62];
const SAGE: Rgb = [156, 174, 170];
const VERMILION: Rgb = [186, 73, 47];
const OBSIDIAN: Rgb = [8, 7, 6];
const GROOVE_TONES: readonly Rgb[] = [CREAM, AMBER, TERRACOTTA, SAGE];
const RING_TONES: readonly Rgb[] = [IVORY, AMBER, CREAM, TERRACOTTA, SAGE];

const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r}, ${g}, ${b}, ${unit(alpha).toFixed(3)})`;
const GROOVE_STROKES = GROOVE_TONES.map((tone) => rgba(tone, 1));

function annulus(ctx: CanvasRenderingContext2D, x: number, y: number, inner: number, outer: number) {
  ctx.beginPath();
  ctx.arc(x, y, outer, 0, TAU);
  if (inner > 0) {
    ctx.moveTo(x + inner, y);
    ctx.arc(x, y, inner, 0, TAU, true);
  }
}

function traceWave(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  lobes: number,
  timeSec: number,
  amplitude: number,
) {
  const points = Math.max(48, Math.min(240, Math.round((TAU * radius) / 9)));
  ctx.beginPath();
  for (let index = 0; index <= points; index += 1) {
    const angle = (index / points) * TAU;
    const r = Math.max(0, radius + acousticWaveOffset(angle, timeSec, lobes, amplitude));
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function bandStops(inner: number, outer: number, stops: Array<[number, string]>) {
  const span = Math.max(1e-3, outer - inner);
  let floor = 0;
  return stops.map(([radius, color]) => {
    floor = Math.max(floor, unit((radius - inner) / span));
    return [floor, color] as const;
  });
}

function paintTrough(ctx: CanvasRenderingContext2D, scene: BlastScene, ring: RingState) {
  if (ring.opacity <= 0.002) return;
  const outer = ring.radius - ring.lineWidth * 0.6;
  if (outer <= 0) return;
  const inner = Math.max(0, ring.radius - ring.lineWidth * 7 - 18);
  const gradient = ctx.createRadialGradient(scene.x, scene.y, inner, scene.x, scene.y, outer);
  gradient.addColorStop(0, rgba(OBSIDIAN, 0));
  gradient.addColorStop(0.72, rgba(OBSIDIAN, 0.42 * ring.opacity));
  gradient.addColorStop(1, rgba(OBSIDIAN, 0));
  ctx.fillStyle = gradient;
  annulus(ctx, scene.x, scene.y, inner, outer);
  ctx.fill('evenodd');
}

function paintCrest(ctx: CanvasRenderingContext2D, scene: BlastScene, ring: RingState, timeSec: number) {
  if (ring.opacity <= 0.002 || ring.radius <= 0) return;
  const width = ring.lineWidth;
  const split = width * (1.1 + ring.chroma * 1.6);
  const inner = Math.max(0, ring.radius - split - width * 2.4);
  const outer = ring.radius + split + width * 2.4;
  const gradient = ctx.createRadialGradient(scene.x, scene.y, inner, scene.x, scene.y, outer);
  for (const [at, color] of bandStops(inner, outer, [
    [inner, rgba(AMBER, 0)],
    [ring.radius - split, rgba(AMBER, 0.5 * ring.opacity)],
    [ring.radius - width * 0.3, rgba(IVORY, 0.9 * ring.opacity)],
    [ring.radius, rgba(IVORY, ring.opacity)],
    [ring.radius + width * 0.3, rgba(CREAM, 0.78 * ring.opacity)],
    [ring.radius + split, rgba(TERRACOTTA, (0.3 + ring.chroma * 0.4) * ring.opacity)],
    [ring.radius + split + width * 1.2, rgba(VERMILION, 0.12 * ring.opacity)],
    [outer, rgba(VERMILION, 0)],
  ])) {
    gradient.addColorStop(at, color);
  }
  ctx.fillStyle = gradient;
  annulus(ctx, scene.x, scene.y, inner, outer);
  ctx.fill('evenodd');
  ctx.strokeStyle = rgba(IVORY, 0.85 * ring.opacity);
  ctx.lineWidth = Math.max(1, width * 0.24);
  traceWave(ctx, scene.x, scene.y, ring.radius, PRIMARY.lobes, timeSec, width * 0.22);
  ctx.stroke();
}

function paintHarmonic(ctx: CanvasRenderingContext2D, scene: BlastScene, ring: RingState, index: number, timeSec: number) {
  if (ring.opacity <= 0.002 || ring.radius <= 0) return;
  const profile = RINGS[index];
  const tone = RING_TONES[index] ?? CREAM;
  const amplitude = Math.min(10, 2 + ring.radius * 0.014) * (0.35 + ring.chroma);
  traceWave(ctx, scene.x, scene.y, ring.radius, profile.lobes, timeSec, amplitude);
  ctx.strokeStyle = rgba(tone, 0.2 * ring.opacity);
  ctx.lineWidth = ring.lineWidth * 3.4;
  ctx.stroke();
  ctx.strokeStyle = rgba(tone, 0.82 * ring.opacity);
  ctx.lineWidth = ring.lineWidth;
  ctx.stroke();
  if (ring.chroma > 0.04) {
    traceWave(ctx, scene.x, scene.y, ring.radius + ring.chroma * 5, profile.lobes, timeSec, amplitude);
    ctx.strokeStyle = rgba(TERRACOTTA, 0.34 * ring.chroma);
    ctx.lineWidth = Math.max(0.75, ring.lineWidth * 0.6);
    ctx.stroke();
  }
}

function paintGrooves(ctx: CanvasRenderingContext2D, scene: BlastScene, elapsedMs: number) {
  for (const groove of scene.grooves) {
    const intensity = grooveIntensity(elapsedMs - groove.arrival) * groove.gain;
    if (intensity < 0.02) continue;
    ctx.globalAlpha = intensity * 0.72;
    ctx.strokeStyle = GROOVE_STROKES[groove.tone];
    ctx.beginPath();
    if (groove.kind === 'tick') {
      const cos = Math.cos(groove.angle);
      const sin = Math.sin(groove.angle);
      const drift = (elapsedMs - groove.arrival) * 0.03;
      const from = groove.distance - groove.length / 2 + drift;
      const to = groove.distance + groove.length / 2 + drift;
      ctx.lineWidth = 1.25;
      ctx.moveTo(scene.x + cos * from, scene.y + sin * from);
      ctx.lineTo(scene.x + cos * to, scene.y + sin * to);
    } else {
      ctx.lineWidth = 1;
      ctx.arc(scene.x, scene.y, groove.distance, groove.angle - groove.span / 2, groove.angle + groove.span / 2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function pillPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, width: number, height: number) {
  const radius = Math.min(width, height) / 2;
  const left = cx - width / 2 + radius;
  const right = cx + width / 2 - radius;
  ctx.beginPath();
  ctx.moveTo(left, cy - radius);
  ctx.lineTo(right, cy - radius);
  ctx.arc(right, cy, radius, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(left, cy + radius);
  ctx.arc(left, cy, radius, Math.PI / 2, Math.PI * 1.5);
  ctx.closePath();
}

function paintIgnition(ctx: CanvasRenderingContext2D, scene: BlastScene, elapsedMs: number) {
  const { radius, intensity } = ignitionState(elapsedMs, scene.maxRadius);
  if (intensity <= 0.003 || radius <= 0) return;
  const gradient = ctx.createRadialGradient(scene.x, scene.y, 0, scene.x, scene.y, radius);
  gradient.addColorStop(0, rgba(IVORY, intensity));
  gradient.addColorStop(0.12, rgba(IVORY, 0.82 * intensity));
  gradient.addColorStop(0.32, rgba(AMBER, 0.5 * intensity));
  gradient.addColorStop(0.62, rgba(TERRACOTTA, 0.18 * intensity));
  gradient.addColorStop(1, rgba(TERRACOTTA, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(scene.x, scene.y, radius, 0, TAU);
  ctx.fill();
  const flash = intensity * (1 - smoothstep(0, BUTTON_FLASH_MS, elapsedMs));
  if (scene.buttonWidth <= 0 || scene.buttonHeight <= 0 || flash <= 0.003) return;
  const swell = 1 + unit(elapsedMs / BUTTON_FLASH_MS) * 0.22;
  pillPath(ctx, scene.x, scene.y, scene.buttonWidth * swell, scene.buttonHeight * swell);
  ctx.fillStyle = rgba(IVORY, 0.7 * flash);
  ctx.fill();
  ctx.strokeStyle = rgba(AMBER, 0.9 * flash);
  ctx.lineWidth = 2;
  ctx.stroke();
}

function paintCoalescence(ctx: CanvasRenderingContext2D, scene: BlastScene, elapsedMs: number) {
  const glow = Math.sin(Math.PI * skeletonEmergence(elapsedMs)) * 0.34;
  if (glow <= 0.004) return;
  const gradient = ctx.createRadialGradient(scene.focusX, scene.focusY, 0, scene.focusX, scene.focusY, scene.focusRadius);
  gradient.addColorStop(0, rgba(AMBER, glow));
  gradient.addColorStop(0.5, rgba(TERRACOTTA, glow * 0.32));
  gradient.addColorStop(1, rgba(TERRACOTTA, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(scene.focusX, scene.focusY, scene.focusRadius, 0, TAU);
  ctx.fill();
}

export function paintSonicBlast(ctx: CanvasRenderingContext2D, scene: BlastScene, elapsedMs: number) {
  ctx.clearRect(0, 0, scene.width, scene.height);
  if (elapsedMs >= CANVAS_END_MS) return false;
  if (elapsedMs <= 0) return true;
  const timeSec = elapsedMs / 1000;
  const primary = harmonicRingState(elapsedMs, 0, scene.maxRadius);
  ctx.globalCompositeOperation = 'source-over';
  paintTrough(ctx, scene, primary);
  ctx.globalCompositeOperation = 'lighter';
  paintGrooves(ctx, scene, elapsedMs);
  for (let index = RINGS.length - 1; index >= 1; index -= 1) {
    paintHarmonic(ctx, scene, harmonicRingState(elapsedMs, index, scene.maxRadius), index, timeSec);
  }
  paintCrest(ctx, scene, primary, timeSec);
  paintCoalescence(ctx, scene, elapsedMs);
  paintIgnition(ctx, scene, elapsedMs);
  ctx.globalCompositeOperation = 'source-over';
  return true;
}

export function paintAura(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  focusX: number,
  focusY: number,
  sinceEpochMs: number,
) {
  ctx.clearRect(0, 0, width, height);
  if (sinceEpochMs < 0) return;
  ctx.globalCompositeOperation = 'lighter';
  AURA_GAINS.forEach((_, index) => {
    const { radius, opacity } = auraPulse(sinceEpochMs, index);
    if (opacity <= 0.003 || radius <= 1) return;
    const band = Math.max(14, radius * 0.16);
    const inner = Math.max(0, radius - band);
    const outer = radius + band * 0.5;
    const gradient = ctx.createRadialGradient(focusX, focusY, inner, focusX, focusY, outer);
    gradient.addColorStop(0, rgba(TERRACOTTA, 0));
    gradient.addColorStop(0.55, rgba(TERRACOTTA, 0.1 * opacity));
    gradient.addColorStop(0.82, rgba(AMBER, 0.26 * opacity));
    gradient.addColorStop(0.9, rgba(CREAM, 0.16 * opacity));
    gradient.addColorStop(1, rgba(AMBER, 0));
    ctx.fillStyle = gradient;
    annulus(ctx, focusX, focusY, inner, outer);
    ctx.fill('evenodd');
  });
  ctx.globalCompositeOperation = 'source-over';
}

export type RevealMode = 'dock' | 'fan';
export type RevealDirection = 'up' | 'down';

export interface RevealBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface RevealFrame {
  strip: RevealBox;
  cells: RevealBox[];
  bounds: { left: number; right: number };
}

export interface RevealSettings {
  open: number;
  focus: number;
  mode: RevealMode;
  direction: RevealDirection;
  size: number;
  gap: number;
  lift: number;
  reach: number;
  margin: number;
}

export interface RevealPose {
  index: number;
  weight: number;
  presence: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

const VISIBLE_WEIGHT = 0.002;
const SETTLED_WEIGHT = 0.02;
const SETTLED_PRESENCE = 0.2;
const RISE_SPAN = 0.7;
const WAVE_REACH_SLOTS = 2;

export const unit = (value: number) => Math.min(1, Math.max(0, value));

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

export function smoothstep(edge0: number, edge1: number, value: number) {
  const t = unit((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function dockProfile(distance: number) {
  const reach = Math.abs(distance);
  return reach >= 1 ? 0 : (1 + Math.cos(Math.PI * reach)) / 2;
}

export function spansOf(cells: RevealBox[]): Array<[number, number]> {
  return cells.map((cell, index) => {
    const start = index === 0 ? cell.left : (cells[index - 1].right + cell.left) / 2;
    const end = index === cells.length - 1 ? cell.right : (cell.right + cells[index + 1].left) / 2;
    return [start, Math.max(start, end)];
  });
}

export function locate(spans: Array<[number, number]>, x: number) {
  const last = spans.length - 1;
  if (x <= spans[0][0]) return { index: 0, frac: 0 };
  if (x >= spans[last][1]) return { index: last, frac: 1 };
  const index = Math.max(0, spans.findIndex(([, end]) => x < end));
  const [start, end] = spans[index];
  return { index, frac: end > start ? unit((x - start) / (end - start)) : 0.5 };
}

export function revealCells(strip: RevealBox, count: number, ends?: (number | undefined)[]): RevealBox[] {
  const width = strip.right - strip.left;
  const edge = (index: number) => strip.left + width * (ends?.[index - 1] ?? index / count);
  return Array.from({ length: count }, (_, index) => ({
    left: edge(index),
    right: edge(index + 1),
    top: strip.top,
    bottom: strip.bottom,
  }));
}

export function fitsFan(count: number, settings: Pick<RevealSettings, 'size' | 'gap' | 'margin'>, width: number) {
  return count * (settings.size + settings.gap) - settings.gap <= width - settings.margin * 2;
}

export function revealWeights(spans: Array<[number, number]>, settings: Pick<RevealSettings, 'open' | 'focus' | 'mode' | 'reach'>) {
  if (settings.mode === 'fan') return spans.map(() => settings.open);
  const at = locate(spans, settings.focus);
  const center = at.index + at.frac - 0.5;
  return spans.map((_, index) => settings.open * dockProfile((index - center) / settings.reach));
}

export function cellCorners(cell: RevealBox, radius: number) {
  const width = cell.right - cell.left;
  const height = cell.bottom - cell.top;
  if (!width || !height) return '0';
  const corner = Math.min(width / 2, height / 2, radius);
  return `${100 * corner / width}% / ${100 * corner / height}%`;
}

type ShapeSettings = Pick<RevealSettings, 'size' | 'lift' | 'direction'>;

function growPose(index: number, cell: RevealBox, strip: RevealBox, settings: ShapeSettings, weight: number, centerX: number, presence: number): RevealPose {
  const cellWidth = cell.right - cell.left;
  const cellHeight = cell.bottom - cell.top;
  const height = mix(cellHeight, settings.size, weight);
  const width = mix(mix(cellWidth, settings.size, weight), height, smoothstep(0, 0.28, weight));
  const rise = 1 - (1 - unit(weight / RISE_SPAN)) ** 2;
  const y =
    settings.direction === 'up'
      ? mix(cell.bottom, strip.top - settings.lift, rise) - height
      : mix(cell.top, strip.bottom + settings.lift, rise);
  return { index, weight, presence, x: centerX - width / 2, y, width, height };
}

export interface WaveSettings extends ShapeSettings {
  crest: number;
  strength: number;
  gap: number;
  margin: number;
}

export function waveSlots(frame: RevealFrame, settings: Pick<WaveSettings, 'size' | 'gap' | 'margin'>) {
  const { cells, strip, bounds } = frame;
  if (!cells.length) return [];
  const room = Math.min(strip.right, bounds.right - settings.margin) - Math.max(strip.left, bounds.left + settings.margin);
  const count = Math.max(1, Math.min(cells.length, Math.floor((room + settings.gap) / (settings.size + settings.gap))));
  const spans = spansOf(cells);
  const width = strip.right - strip.left;
  const slots: number[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const index = locate(spans, strip.left + ((slot + 0.5) / count) * width).index;
    if (slots[slots.length - 1] !== index) slots.push(index);
  }
  return slots;
}

export function layoutWave(frame: RevealFrame, settings: WaveSettings): RevealPose[] {
  const { cells, strip, bounds } = frame;
  if (!cells.length || settings.strength <= 0) return [];
  const slots = waveSlots(frame, settings);
  const reach = (WAVE_REACH_SLOTS * (strip.right - strip.left)) / slots.length;
  const floor = bounds.left + settings.margin + settings.size / 2;
  const ceiling = bounds.right - settings.margin - settings.size / 2;
  const poses: RevealPose[] = [];
  for (const index of slots) {
    const cell = cells[index];
    const center = (cell.left + cell.right) / 2;
    const weight = settings.strength * dockProfile((center - settings.crest) / reach);
    if (weight < VISIBLE_WEIGHT) continue;
    const settled = Math.min(ceiling, Math.max(floor, center));
    poses.push(growPose(index, cell, strip, settings, weight, mix(center, settled, unit(weight)), 1));
  }
  return poses;
}

export function mergePoses(primary: RevealPose[], secondary: RevealPose[]) {
  if (!secondary.length) return primary;
  if (!primary.length) return secondary;
  const merged = new Map(primary.map((pose) => [pose.index, pose]));
  for (const pose of secondary) {
    const current = merged.get(pose.index);
    if (!current || pose.weight > current.weight) merged.set(pose.index, pose);
  }
  return [...merged.values()].sort((a, b) => a.index - b.index);
}

export function layoutReveal(frame: RevealFrame, settings: RevealSettings): RevealPose[] {
  const { cells, strip, bounds } = frame;
  if (!cells.length || settings.open <= 0) return [];
  const spans = spansOf(cells);
  const pitch = settings.size + settings.gap;
  const weights = revealWeights(spans, settings);
  const widths = spans.map(([start, end], index) => {
    const weight = weights[index];
    const cell = cells[index];
    const squarePitch = mix(cell.bottom - cell.top, pitch, weight);
    return mix(mix(end - start, pitch, weight), squarePitch, smoothstep(0, 0.28, weight));
  });
  const starts: number[] = [];
  let cursor = 0;
  for (const width of widths) {
    starts.push(cursor);
    cursor += width;
  }
  const anchor = Math.min(spans[spans.length - 1][1], Math.max(spans[0][0], settings.focus));
  const at = locate(spans, anchor);
  const origin = anchor - (starts[at.index] + at.frac * widths[at.index]);

  const poses: RevealPose[] = [];
  for (let index = 0; index < cells.length; index += 1) {
    const weight = weights[index];
    if (weight < VISIBLE_WEIGHT) continue;
    const cell = cells[index];
    const [spanStart, spanEnd] = spans[index];
    const drift = (cell.left + cell.right) / 2 - (spanStart + spanEnd) / 2;
    const centerX = origin + starts[index] + widths[index] / 2 + (1 - unit(weight)) * drift;
    const presence = settings.mode === 'fan' ? 1 : weight / settings.open;
    poses.push(growPose(index, cell, strip, settings, weight, centerX, presence));
  }

  const settled = poses.filter((pose) => pose.weight >= SETTLED_WEIGHT && pose.presence >= SETTLED_PRESENCE);
  if (!settled.length) return poses;
  const left = Math.min(...settled.map((pose) => pose.x));
  const right = Math.max(...settled.map((pose) => pose.x + pose.width));
  const floor = bounds.left + settings.margin;
  const ceiling = bounds.right - settings.margin;
  let shift = 0;
  if (right - left > ceiling - floor) shift = (floor + ceiling) / 2 - (left + right) / 2;
  else if (left < floor) shift = floor - left;
  else if (right > ceiling) shift = ceiling - right;
  if (!shift) return poses;
  return poses.map((pose) => ({ ...pose, x: pose.x + shift }));
}

export function revealRise(strip: RevealBox, poses: RevealPose[], direction: RevealDirection) {
  let rise = 0;
  for (const pose of poses) {
    rise = Math.max(rise, direction === 'up' ? strip.top - pose.y : pose.y + pose.height - strip.bottom);
  }
  return rise;
}

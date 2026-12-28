import { artworkThumb } from './api/apple-artwork';
import { canonical } from './catalog-name';
import { classifyGenre, primaryGenre } from './listening-preference';
import type { RankedSong } from './types';

export interface StreamBand {
  path: string;
  space: (left: number, right: number) => { y: number; height: number };
  label: { month: number; x: number; y: number; room: number };
}

export const STICKER_FRAME = { radius: 4, inset: 2 } as const;

const MONTHS = 12;
const SAMPLE_INTERVALS = (MONTHS - 1) * 4;
const TAKEOVER_STEPS = 8;
const LABEL_HEIGHT = 20;
const PADDING = 5;
const CUT_ROOM = 10;
const TILTS = [-7, 5, -4, 7];
const maxTilt = Math.max(...TILTS.map(Math.abs)) * Math.PI / 180;
const rotatedSide = Math.cos(maxTilt) + Math.sin(maxTilt);

const monthX = (month: number, width: number) => month / (MONTHS - 1) * width;

export function monthTicks(mark?: number) {
  const quarters = [0, 3, 6, 9];
  if (mark === undefined) return quarters;
  return [...quarters.filter(month => Math.abs(month - mark) > 1), mark].sort((a, b) => a - b);
}

function boundary(edges: readonly number[], width: number, height: number) {
  return edges.map((edge, month) => [monthX(month, width), height * (1 - edge)] as const);
}

function bump(points: ReadonlyArray<readonly [number, number]>) {
  let path = '';
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    const middle = ((x0 + x1) / 2).toFixed(2);
    path += ` C${middle} ${y0.toFixed(2)} ${middle} ${y1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return path;
}

function edgeAt(edges: readonly number[], month: number) {
  const index = Math.floor(month);
  if (month === index) return edges[index];
  let low = 0;
  let high = 1;
  for (let step = 0; step < 14; step++) {
    const t = (low + high) / 2;
    const x = t * (1.5 - t * (1.5 - t));
    if (x < month - index) low = t;
    else high = t;
  }
  const t = (low + high) / 2;
  return edges[index] + (edges[index + 1] - edges[index]) * t * t * (3 - 2 * t);
}

function labelPosition(lower: number[], upper: number[]) {
  let best = { month: 0, middle: 0, room: 0 };
  for (const span of [5, 3, 1]) {
    for (let start = 0; start <= MONTHS - span; start++) {
      const end = start + span;
      const floor = Math.max(...lower.slice(start, end));
      const ceiling = Math.min(...upper.slice(start, end));
      const room = ceiling - floor;
      if (room > best.room) best = { month: start + (span - 1) / 2, middle: (floor + ceiling) / 2, room };
    }
    if (best.room >= 0.06) break;
  }
  return best;
}

export function streamBands(layers: readonly (readonly number[])[], width: number, height: number): StreamBand[] {
  const floor = Array.from({ length: MONTHS }, (_, month) =>
    Math.max(0, 1 - layers.reduce((sum, share) => sum + (share[month] ?? 0), 0)) / 2);
  return layers.map(share => {
    const lower = [...floor];
    const upper = lower.map((edge, month) => edge + (share[month] ?? 0));
    for (let month = 0; month < MONTHS; month++) floor[month] = upper[month];
    const top = boundary(upper, width, height);
    const bottom = boundary(lower, width, height).reverse();
    const path = `M${top[0][0].toFixed(2)} ${top[0][1].toFixed(2)}${bump(top)} L${bottom[0][0].toFixed(2)} ${bottom[0][1].toFixed(2)}${bump(bottom)} Z`;
    const { month, middle, room } = labelPosition(lower, upper);
    return {
      path,
      space(left, right) {
        const start = Math.max(0, left / width * (MONTHS - 1));
        const end = Math.min(MONTHS - 1, right / width * (MONTHS - 1));
        const floor = Math.max(edgeAt(lower, start), edgeAt(lower, end), ...lower.slice(Math.ceil(start), Math.ceil(end)));
        const ceiling = Math.min(edgeAt(upper, start), edgeAt(upper, end), ...upper.slice(Math.ceil(start), Math.ceil(end)));
        return { y: height * (1 - (floor + ceiling) / 2), height: height * (ceiling - floor) };
      },
      label: {
        month,
        x: monthX(month, width),
        y: height * (1 - middle),
        room: room * height,
      },
    };
  });
}

export interface StreamTakeover {
  x: number;
  from: string;
  to: string;
  edges: string;
}

type Curve = (month: number) => number;

function crossing(gap: Curve, start: number, end: number) {
  const rising = gap(end) > 0;
  let low = start;
  let high = end;
  for (let step = 0; step < 20; step++) {
    const middle = (low + high) / 2;
    if (gap(middle) > 0 === rising) high = middle;
    else low = middle;
  }
  return high;
}

export function streamTakeover(
  from: readonly number[], to: readonly number[], month: number, width: number, height: number,
): StreamTakeover {
  const peak = Math.max(...from, ...to);
  const fromCurve: Curve = at => edgeAt(from, at);
  const toCurve: Curve = at => edgeAt(to, at);
  const gap: Curve = at => toCurve(at) - fromCurve(at);
  const trailing: Curve = at => Math.min(fromCurve(at), toCurve(at));
  const leading: Curve = at => Math.max(fromCurve(at), toCurve(at));
  const baseline: Curve = () => 0;

  const months = [0];
  for (let step = 1; step <= (MONTHS - 1) * TAKEOVER_STEPS; step++) {
    const previous = (step - 1) / TAKEOVER_STEPS;
    const at = step / TAKEOVER_STEPS;
    if (gap(previous) > 0 !== gap(at) > 0) months.push(crossing(gap, previous, at));
    months.push(at);
  }

  const point = (at: number, share: number) =>
    `${monthX(at, width).toFixed(2)} ${(height * (1 - share / peak)).toFixed(2)}`;
  const outline = (span: number[], ceiling: Curve, floor: Curve) =>
    `M${[...span.map(at => point(at, ceiling(at))), ...[...span].reverse().map(at => point(at, floor(at)))].join(' L')} Z`;
  const paths = { from: '', to: '' };
  const fill = (sideAt: (middle: number) => 'from' | 'to', ceiling: Curve, floor: Curve) => {
    let start = 0;
    for (let index = 1; index < months.length; index++) {
      const side = sideAt((months[index - 1] + months[index]) / 2);
      const next = months[index + 1];
      if (next !== undefined && sideAt((months[index] + next) / 2) === side) continue;
      paths[side] += outline(months.slice(start, index + 1), ceiling, floor);
      start = index;
    }
  };

  const handover = gap(month - 1) <= 0 ? month - 1 : month;
  fill(middle => gap(middle) > 0 ? 'to' : 'from', leading, trailing);
  fill(middle => gap(middle) > 0 && (middle < handover || middle > month) ? 'from' : 'to', trailing, baseline);
  return {
    x: monthX(month, width), ...paths,
    edges: outline(months, fromCurve, baseline) + outline(months, toCurve, baseline),
  };
}

interface StreamAlbum {
  url: string;
  months: number[];
}

export function streamAlbums(tracks: readonly RankedSong[]) {
  const groups = new Map<string, Map<string, StreamAlbum>>();
  for (const { genreNames, artwork, history, albumId } of tracks) {
    if (!artwork.url || artwork.isPlaceholder || !history?.months) continue;
    if (artwork.hasSourceBg === false && artwork.url.startsWith('data:')) continue;
    const name = canonical(primaryGenre(genreNames));
    if (!name) continue;
    const genre = classifyGenre(name).family ?? name;
    let albums = groups.get(genre);
    if (!albums) {
      albums = new Map();
      groups.set(genre, albums);
    }
    const url = artworkThumb(artwork.url);
    const key = albumId || url;
    const album = albums.get(key);
    if (!album) albums.set(key, { url, months: [...history.months] });
    else history.months.forEach((ms, month) => album.months[month] += ms);
  }
  return groups;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Sticker {
  x: number;
  y: number;
  side: number;
  tilt: number;
  url: string;
}

export function streamLayout(
  bands: StreamBand[],
  labelWidths: number[],
  albums: (Map<string, StreamAlbum> | undefined)[],
  width: number,
  height: number,
  cut?: number,
) {
  const positions = Array.from({ length: SAMPLE_INTERVALS + 1 }, (_, i) => width * i / SAMPLE_INTERVALS);
  const occupied: Box[] = [];
  const clearOf = (box: Box) => (other: Box) =>
    Math.abs(other.x - box.x) * 2 >= other.width + box.width || Math.abs(other.y - box.y) * 2 >= other.height + box.height;
  const uncut = (box: Box) => cut === undefined || Math.abs(cut - box.x) * 2 >= CUT_ROOM + box.width;
  const free = (box: Box) => uncut(box) && occupied.every(clearOf(box));
  const labels = bands.map((band, index) => {
    if (!labelWidths[index]) return null;
    const labelWidth = labelWidths[index] + PADDING * 2;
    const half = labelWidth / 2;
    const anchor = Math.max(half, Math.min(width - half, band.label.x));
    const candidates = [anchor, ...positions]
      .filter(x => x >= half && x <= width - half)
      .sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor));
    let best: Box | undefined;
    let room = 0;
    for (const x of candidates) {
      const space = band.space(x - half, x + half);
      if (space.height <= room) continue;
      const box = { x, y: space.y, width: labelWidth, height: LABEL_HEIGHT };
      if (!free(box)) continue;
      best = box;
      room = space.height;
      if (room >= LABEL_HEIGHT) break;
    }
    const label = best ?? { x: anchor, y: band.label.y, width: labelWidth, height: LABEL_HEIGHT };
    label.y = Math.max(LABEL_HEIGHT / 2, Math.min(height - LABEL_HEIGHT / 2, label.y));
    if (!occupied.every(clearOf(label))) return null;
    occupied.push(label);
    return label;
  });

  const used = new Set<string>();
  const limit = Math.min(TILTS.length, Math.ceil(width / 150));
  const maxSide = Math.min(64, Math.round(width * 0.15));
  const stickers = bands.map((band, index) => {
    const placed: Sticker[] = [];
    const records = albums[index];
    if (!records || !labels[index]) return placed;
    for (let side = maxSide; side >= 32; side -= 6) {
      const extent = Math.ceil(side * rotatedSide) + PADDING * 2;
      const slots = positions
        .filter(x => x >= extent / 2 && x <= width - extent / 2)
        .map(x => ({ x, ...band.space(x - extent / 2, x + extent / 2) }))
        .filter(slot => slot.height >= extent)
        .sort((a, b) => b.height - a.height);
      for (const { x, y } of slots) {
        const box = { x, y, width: extent, height: extent };
        if (!free(box)) continue;
        const month = Math.round(x / width * (MONTHS - 1));
        let best: StreamAlbum | undefined;
        for (const album of records.values()) {
          if (!used.has(album.url) && album.months[month] > (best?.months[month] ?? 0)) best = album;
        }
        if (!best) continue;
        used.add(best.url);
        occupied.push(box);
        placed.push({ x, y, side, tilt: TILTS[(index + placed.length) % TILTS.length], url: best.url });
        if (placed.length === limit || placed.length === records.size) return placed;
      }
    }
    return placed;
  });
  return { labels, stickers };
}

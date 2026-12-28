export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Placed<T> {
  item: T;
  rect: Rect;
}

export interface CoverSong {
  rank: number;
  albumId?: string;
  albumName: string;
  artistName: string;
  artwork: { url: string };
}

export interface GenreGroup<S extends CoverSong> {
  key: string;
  count: number;
  songs: readonly S[];
}

export interface CoverTile<S extends CoverSong> {
  key: string;
  song: S;
  tracks: number;
  rect: Rect;
}

export interface GenreTerritory<S extends CoverSong> {
  key: string;
  rect: Rect;
  content: Rect;
  tiles: CoverTile<S>[];
}

export interface TreemapOptions {
  width: number;
  height: number;
  trackTotal?: number;
  inset?: number;
  minTileSide?: number;
}

const ALBUM_DAMPING = 0.6;
const RANK_LIFT = 0.5;
const THIN_TOLERANCE = 0.6;
const DEFAULT_MIN_TILE_SIDE = 26;
const WEIGHT_EASINGS = [1, 0.7, 0.4];
const EASING_PENALTY = 0.04;

interface Cell<T> {
  item: T;
  area: number;
}

interface Unit<S extends CoverSong> {
  song: S;
  tracks: number;
  weight: number;
}

export function squarify<T>(entries: readonly { value: number; item: T }[], frame: Rect): Placed<T>[] {
  const positive = entries.filter((entry) => Number.isFinite(entry.value) && entry.value > 0);
  const total = positive.reduce((sum, entry) => sum + entry.value, 0);
  if (!positive.length || total <= 0 || frame.width <= 0 || frame.height <= 0) return [];
  const scale = (frame.width * frame.height) / total;
  const cells = positive.map((entry) => ({ item: entry.item, area: entry.value * scale }));
  const placed: Placed<T>[] = [];
  let free = { ...frame };
  let row: Cell<T>[] = [];
  let index = 0;
  while (index < cells.length) {
    const side = Math.min(free.width, free.height);
    const grown = [...row, cells[index]];
    if (!row.length || worstRatio(grown, side) <= worstRatio(row, side)) {
      row = grown;
      index++;
      continue;
    }
    free = layRow(row, free, placed, false);
    row = [];
  }
  if (row.length) layRow(row, free, placed, true);
  return placed;
}

function worstRatio<T>(row: readonly Cell<T>[], side: number) {
  const sum = row.reduce((total, cell) => total + cell.area, 0);
  const largest = Math.max(...row.map((cell) => cell.area));
  const smallest = Math.min(...row.map((cell) => cell.area));
  const sideSquared = side * side;
  const sumSquared = sum * sum;
  return Math.max((sideSquared * largest) / sumSquared, sumSquared / (sideSquared * smallest));
}

function layRow<T>(row: readonly Cell<T>[], free: Rect, placed: Placed<T>[], last: boolean): Rect {
  const sum = row.reduce((total, cell) => total + cell.area, 0);
  const vertical = free.width >= free.height;
  const length = vertical ? free.height : free.width;
  const thickness = last ? (vertical ? free.width : free.height) : Math.min(sum / length, vertical ? free.width : free.height);
  let offset = 0;
  row.forEach((cell, position) => {
    const extent = position === row.length - 1 ? length - offset : (cell.area / sum) * length;
    placed.push({
      item: cell.item,
      rect: vertical
        ? { x: free.x, y: free.y + offset, width: thickness, height: extent }
        : { x: free.x + offset, y: free.y, width: extent, height: thickness },
    });
    offset += extent;
  });
  return vertical
    ? { x: free.x + thickness, y: free.y, width: free.width - thickness, height: free.height }
    : { x: free.x, y: free.y + thickness, width: free.width, height: free.height - thickness };
}

export function albumKey(song: CoverSong) {
  if (song.artwork.url) return song.artwork.url;
  if (song.albumId) return `id:${song.albumId}`;
  if (song.albumName) return `name:${song.artistName}\u0000${song.albumName}`;
  return `rank:${song.rank}`;
}

export function coverSamples<S extends CoverSong>(songs: readonly S[], limit = 3): S[] {
  const samples = new Map<string, S>();
  for (const song of songs) {
    if (samples.size === limit) break;
    const key = albumKey(song);
    if (!samples.has(key)) samples.set(key, song);
  }
  return [...samples.values()];
}

export function coverUnits<S extends CoverSong>(songs: readonly S[], trackTotal: number): Unit<S>[] {
  const units = new Map<string, { song: S; tracks: number }>();
  for (const song of [...songs].sort((a, b) => a.rank - b.rank)) {
    const key = albumKey(song);
    const unit = units.get(key);
    if (unit) unit.tracks++;
    else units.set(key, { song, tracks: 1 });
  }
  const span = Math.max(1, trackTotal - 1);
  return [...units.values()]
    .map((unit) => {
      const prominence = 1 - Math.min(1, Math.max(0, unit.song.rank - 1) / span);
      return { ...unit, weight: unit.tracks ** ALBUM_DAMPING * (1 + RANK_LIFT * prominence) };
    })
    .sort((a, b) => b.weight - a.weight || a.song.rank - b.song.rank);
}

function insetRect(rect: Rect, inset: number): Rect {
  const dx = Math.min(inset, rect.width / 2);
  const dy = Math.min(inset, rect.height / 2);
  return { x: rect.x + dx, y: rect.y + dy, width: rect.width - dx * 2, height: rect.height - dy * 2 };
}

export function shapeCost<T>(placed: readonly Placed<T>[]) {
  const total = placed.reduce((sum, { rect }) => sum + rect.width * rect.height, 0);
  if (!total) return 0;
  return placed.reduce((sum, { rect }) => {
    const ratio = Math.max(rect.width / rect.height, rect.height / rect.width);
    return sum + rect.width * rect.height * Math.log(ratio);
  }, 0) / total;
}

function packCovers<S extends CoverSong>(units: readonly Unit<S>[], content: Rect, minSide: number) {
  const layout = (kept: readonly Unit<S>[]) =>
    WEIGHT_EASINGS.map((easing, order) => {
      const placed = squarify(
        kept.map((unit) => ({ value: unit.weight ** easing, item: unit })),
        content,
      );
      return { placed, cost: shapeCost(placed) + order * EASING_PENALTY };
    }).reduce((best, next) => (next.cost < best.cost ? next : best)).placed;
  const capacity = Math.max(1, Math.floor((content.width * content.height) / (minSide * minSide)));
  let kept = units.slice(0, capacity);
  let placed = layout(kept);
  const tooThin = () => placed.some(({ rect }) => Math.min(rect.width, rect.height) < minSide * THIN_TOLERANCE);
  while (kept.length > 1 && tooThin()) {
    kept = kept.slice(0, -1);
    placed = layout(kept);
  }
  return placed;
}

export function genreTreemap<S extends CoverSong>(
  groups: readonly GenreGroup<S>[],
  options: TreemapOptions,
): GenreTerritory<S>[] {
  const frame = { x: 0, y: 0, width: options.width, height: options.height };
  const trackTotal = Math.max(1, options.trackTotal ?? groups.reduce((sum, group) => sum + group.count, 0));
  const minSide = options.minTileSide ?? DEFAULT_MIN_TILE_SIDE;
  const inset = options.inset ?? 0;
  return squarify(
    groups.map((group) => ({ value: group.count, item: group })),
    frame,
  ).map(({ item: group, rect }) => {
    const content = insetRect(rect, inset);
    const tiles = packCovers(coverUnits(group.songs, trackTotal), content, minSide).map(({ item: unit, rect: tile }) => ({
      key: `${group.key}#${unit.song.rank}`,
      song: unit.song,
      tracks: unit.tracks,
      rect: tile,
    }));
    return { key: group.key, rect, content, tiles };
  });
}

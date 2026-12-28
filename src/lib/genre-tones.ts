import { buildSlidePalette, hexToRgb, hslToHex, normalizeHex, relativeLuminance, rgbToHsl } from './color';
import type { RankedSong, SlidePalette } from './types';

export interface GenreTone {
  fill: string;
  ringed: boolean;
}

interface TonedGenre {
  key: string;
  color: string;
  songs: readonly RankedSong[];
}

const CONTRAST_FLOOR = 0.18;
const CHROMA_CEILING = 0.56;
const DISTINCT = 60;
const SOURCE_COVERS = 24;

export function toneDistance(first: string, second: string) {
  const a = hexToRgb(first);
  const b = hexToRgb(second);
  const redMean = (a.r + b.r) / 510;
  return Math.sqrt((2 + redMean) * (a.r - b.r) ** 2 + 4 * (a.g - b.g) ** 2 + (3 - redMean) * (a.b - b.b) ** 2);
}

function separate(hex: string, backdrop: number, lighten: boolean) {
  const { h, s, l } = rgbToHsl(hexToRgb(hex));
  const chroma = Math.min(CHROMA_CEILING, s * 1.2 + 0.12);
  let near = l;
  let far = lighten ? 1 : 0;
  let best = hslToHex({ h, s: chroma, l: far });
  for (let step = 0; step < 14; step++) {
    const middle = (near + far) / 2;
    const candidate = hslToHex({ h, s: chroma, l: middle });
    if (Math.abs(relativeLuminance(candidate) - backdrop) >= CONTRAST_FLOOR) {
      best = candidate;
      far = middle;
    } else {
      near = middle;
    }
  }
  return best;
}

export function toneFor(color: string, against: SlidePalette | null): GenreTone {
  const hex = normalizeHex(color, '');
  if (!hex) return { fill: against?.textMuted ?? color, ringed: false };
  if (!against) return { fill: hex, ringed: false };
  const backdrop = relativeLuminance(against.bg);
  if (Math.abs(relativeLuminance(hex) - backdrop) >= CONTRAST_FLOOR) return { fill: hex, ringed: false };
  return { fill: separate(hex, backdrop, against.isDark), ringed: true };
}

export function distinctColors(genres: readonly TonedGenre[], against: SlidePalette | null) {
  const colors = new Map<string, string>();
  const used = genres.filter(genre => !normalizeHex(genre.color, '')).map(genre => toneFor(genre.color, against).fill)
    .filter(fill => normalizeHex(fill, ''));
  for (const genre of genres) {
    if (!normalizeHex(genre.color, '')) {
      colors.set(genre.key, genre.color);
      continue;
    }
    const sources = new Set([genre.color, ...genre.songs.slice(0, SOURCE_COVERS).map(song => buildSlidePalette(song.artwork).bg)]);
    let choice = genre.color;
    let widest = -1;
    for (const source of sources) {
      const { fill } = toneFor(source, against);
      const gap = Math.min(...used.map(other => toneDistance(fill, other)), Infinity);
      if (gap > widest) {
        choice = source;
        widest = gap;
      }
      if (gap >= DISTINCT) break;
    }
    colors.set(genre.key, choice);
    used.push(toneFor(choice, against).fill);
  }
  return colors;
}

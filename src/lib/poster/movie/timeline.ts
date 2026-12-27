import { ribbonSongStops } from '../../analytics';
import { cubicBezier } from '../../motion/sonic-blast';
import type { RibbonStory } from '../page';

export const ribbonSeconds = 6.8;
export const comparisonSeconds = 6.2;
export const identitySeconds = 6;

const slide = cubicBezier(0.42, 0, 0.32, 1);
const lift = cubicBezier(0.4, 0, 0.32, 1);
const settle = cubicBezier(0.4, 0, 0.24, 1);

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

const sweepSteps = 5;
const minimumSpan = 0.2;

function shelfPath({ tracks, center }: RibbonStory, positions: Map<number, number>) {
  const last = tracks.length - 1;
  const direction = last - center >= center ? 1 : -1;
  const count = Math.min(sweepSteps, direction > 0 ? last - center : center);
  const nearby = Array.from({ length: count + 1 }, (_, i) => center + direction * i);
  const at = (index: number) => positions.get(tracks[index].rank);
  const origin = at(center);
  if (origin === undefined || tracks.length <= sweepSteps + 1) return nearby;
  const locations = nearby.map(at).filter(value => value !== undefined);
  const sameCover = (index: number) => tracks[index].artwork.url === tracks[center].artwork.url;
  const span = Math.max(...locations) - Math.min(...locations);
  if (span >= minimumSpan && !nearby.every(sameCover)) return nearby;

  const toward = origin < 0.5 ? 1 : -1;
  const room = toward > 0 ? 1 - origin : origin;
  const spacing = 0.8 * room / sweepSteps;
  const sweep = [center];
  let previous = origin;
  for (let i = center + toward; tracks[i] && sweep.length <= sweepSteps; i += toward) {
    const share = at(i);
    if (share === undefined || (share - previous) * toward < spacing) continue;
    sweep.push(i);
    previous = share;
  }
  if (sweep.every(sameCover)) {
    for (let i = sweep[sweep.length - 1] + toward; tracks[i]; i += toward) {
      const share = at(i);
      if (share === undefined || (share - previous) * toward <= 0 || sameCover(i)) continue;
      sweep[Math.min(sweepSteps, sweep.length)] = i;
      previous = share;
      break;
    }
  }
  return Math.abs(previous - origin) > span ? sweep : nearby;
}

export function ribbonRoute(story: RibbonStory) {
  const { tracks, center, bands } = story;
  const positions = new Map(ribbonSongStops(bands).map(({ rank, start, end }) => [rank, (start + end) / 2]));
  const path = shelfPath(story, positions);
  const end = path[path.length - 1];
  const middle = tracks.length === 3 && center === 1 ? 0 : path[Math.round((path.length - 1) * 0.6)];
  const stops = middle === end ? [center, end, center] : [center, end, middle, center];
  const first = Math.min(center, end);
  const last = Math.max(center, end);
  const before = tracks.slice(Math.max(0, first - 2), first);
  const after = tracks.slice(last + 1, last + 3);
  const ordered = center < end ? path : path.reverse();
  const covers = [...before, ...ordered.map(index => tracks[index]), ...after];
  return {
    tracks: covers,
    stops: stops.map(index => covers.indexOf(tracks[index])),
    marker: ribbonMarker(covers.map(song => positions.get(song.rank))),
  };
}

function ribbonMarker(locations: (number | undefined)[]) {
  return (position: number) => {
    const left = Math.floor(position);
    const a = locations[left];
    const b = locations[Math.ceil(position)];
    const mix = position - left;
    if (a !== undefined && b !== undefined) return { at: lerp(a, b, mix), opacity: 1 };
    if (a !== undefined) return { at: a, opacity: 1 - mix };
    if (b !== undefined) return { at: b, opacity: mix };
  };
}

export function ribbonMotion(stops: number[], seconds: number) {
  const count = stops.length - 1;
  const duration = ribbonSeconds / count;
  const step = Math.min(count - 1, Math.floor(seconds / duration));
  const time = seconds - step * duration;
  const from = stops[step];
  const to = stops[step + 1];
  const mix = slide((time - 0.68) / (duration - 0.81));
  const press = lift((time - 0.34) / 0.54) * settle((duration - time - 0.04) / 0.58);
  return { from, to, mix, press, position: lerp(from, to, mix) };
}

export function comparisonSplit(seam: number, seconds: number) {
  const time = Math.min(seconds, comparisonSeconds - seconds);
  const edge = seam >= 50 ? 0.96 : 0.04;
  const start = lerp(seam / 100, edge, slide((time - 0.18) / 0.68));
  return lerp(start, 1 - edge, slide((time - 0.91) / 1.58));
}

export function recordTurn(seconds: number) {
  const half = identitySeconds / 2;
  const reverse = seconds >= half;
  const progress = Math.min(1, Math.max(0, ((reverse ? seconds - half : seconds) - 0.7) / 1.48));
  const t = reverse ? 1 - progress : progress;
  return {
    split: t < 0.5 ? lift(t * 2) : 1 - settle((t - 0.5) * 2),
    swap: slide((t - 0.24) / 0.54),
    tint: slide((t - 0.13) / 0.85),
    turn: slide(t),
    front: t < 0.5 ? 0 : 1,
    captions: [1 - slide((t - 0.28) / 0.245), slide((t - 0.46) / 0.245)],
  };
}

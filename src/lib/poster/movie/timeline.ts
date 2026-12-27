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

export function ribbonRoute({ tracks, center }: RibbonStory) {
  const last = tracks.length - 1;
  const direction = last - center >= center ? 1 : -1;
  const travel = Math.min(5, direction === 1 ? last - center : center);
  const end = center + direction * travel;
  const middle = travel > 1 ? center + direction * Math.round(travel * 0.6) : last - end;
  const stops = middle !== end && middle !== center ? [center, end, middle, center] : [center, end, center];
  const first = Math.max(0, Math.min(...stops) - 2);
  const past = Math.min(last + 1, Math.max(...stops) + 3);
  return { stops, first, tracks: tracks.slice(first, past) };
}

export function ribbonMarker(bands: RibbonStory['bands'], tracks: RibbonStory['tracks']) {
  const stops = ribbonSongStops(bands);
  const locations = tracks.map(song => {
    const stop = stops.find(item => item.rank === song.rank);
    if (stop) return (stop.start + stop.end) / 2;
  });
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
  const step = Math.min(count - 1, Math.floor(seconds * count / ribbonSeconds));
  const time = seconds - step * ribbonSeconds / count;
  const from = stops[step];
  const to = stops[step + 1];
  const mix = slide((time - 0.68) / 1.46);
  return { from, to, mix, position: lerp(from, to, mix) };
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

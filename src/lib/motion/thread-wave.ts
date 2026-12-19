import { acquireProMotionBoost } from './promotion';

export const WAVE_ARRIVE_S = 0.7;
export const WAVE_TRAVEL_S = 4.6;
export const WAVE_DEPART_S = 0.5;
export const WAVE_SETTLE_S = 0.8;
export const WAVE_END_S = WAVE_ARRIVE_S + WAVE_TRAVEL_S + WAVE_DEPART_S;
export const WAVE_CRUISE_RAMP = 0.2;
export const WAVE_REST_PX = 3;
export const WAVE_RISE_PX = 5;
export const WAVE_RIPPLE_SHARE = 0.9;
export const WAVE_RIPPLE_PERIOD_S = 0.6;
export const WAVE_RIPPLE_DECAY_S = 0.45;
export const WAVE_RELEASE_S = 0.14;
const SPREAD_SHARE = 0.055;
const SPREAD_MIN_PX = 16;
const SPREAD_MAX_PX = 26;
const SAMPLE_STEP_PX = 4;

export interface WaveSample {
  x: number;
  pass: number;
}

export interface WaveCrest {
  ratio: number;
  strength: number;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = unit((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function rampArea(progress: number) {
  return progress ** 3 - progress ** 4 / 2;
}

export function cruise(progress: number) {
  const t = unit(progress);
  const ramp = WAVE_CRUISE_RAMP;
  const total = 1 - ramp;
  if (t < ramp) return (ramp * rampArea(t / ramp)) / total;
  if (t > 1 - ramp) return 1 - (ramp * rampArea((1 - t) / ramp)) / total;
  return (ramp / 2 + (t - ramp)) / total;
}

export function cruiseProgress(ratio: number) {
  const target = unit(ratio);
  let low = 0;
  let high = 1;
  for (let index = 0; index < 28; index += 1) {
    const middle = (low + high) / 2;
    if (cruise(middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function waveCrest(elapsed: number): WaveCrest {
  if (elapsed <= 0) return { ratio: 0, strength: 0 };
  if (elapsed < WAVE_ARRIVE_S) return { ratio: 0, strength: 1 - (1 - elapsed / WAVE_ARRIVE_S) ** 3 };
  const travelled = elapsed - WAVE_ARRIVE_S;
  if (travelled < WAVE_TRAVEL_S) return { ratio: cruise(travelled / WAVE_TRAVEL_S), strength: 1 };
  return { ratio: 1, strength: 1 - smoothstep(0, WAVE_DEPART_S, travelled - WAVE_TRAVEL_S) };
}

export function waveSpread(width: number) {
  return Math.min(SPREAD_MAX_PX, Math.max(SPREAD_MIN_PX, width * SPREAD_SHARE));
}

export function waveSamples(width: number): WaveSample[] {
  const count = Math.max(2, Math.ceil(width / SAMPLE_STEP_PX) + 1);
  return Array.from({ length: count }, (_, index) => {
    const x = (index / (count - 1)) * width;
    return { x, pass: WAVE_ARRIVE_S + cruiseProgress(width > 0 ? x / width : 0) * WAVE_TRAVEL_S };
  });
}

export function waveHeights(samples: WaveSample[], width: number, elapsed: number, gain = 1) {
  const spread = waveSpread(width);
  const crest = waveCrest(elapsed);
  const center = crest.ratio * width;
  return samples.map(({ x, pass }) => {
    const swell = WAVE_RISE_PX * crest.strength * Math.exp(-((x - center) ** 2) / (2 * spread * spread));
    const since = elapsed - pass;
    const wake =
      since > 0
        ? WAVE_RISE_PX *
          WAVE_RIPPLE_SHARE *
          waveCrest(pass).strength *
          Math.exp(-since / WAVE_RIPPLE_DECAY_S) *
          Math.sin((Math.PI * since) / WAVE_RIPPLE_PERIOD_S) ** 2
        : 0;
    return (swell + wake * (1 - swell / WAVE_RISE_PX)) * gain;
  });
}

export function waveOutline(samples: WaveSample[], heights: number[], width: number) {
  const edge = samples
    .map((sample, index) => `${sample.x.toFixed(1)}px ${(WAVE_REST_PX + heights[index]).toFixed(2)}px`)
    .reverse();
  return `polygon(0px 0px, ${width.toFixed(1)}px 0px, ${edge.join(', ')})`;
}

export interface ThreadWaveHooks {
  onCrest?: (crest: WaveCrest) => void;
  onEnd?: () => void;
}

export interface ThreadWaveHandle {
  release: () => void;
  stop: () => void;
}

export function playThreadWave(surface: HTMLElement, hooks: ThreadWaveHooks = {}): ThreadWaveHandle {
  const releaseBoost = acquireProMotionBoost();
  let width = surface.getBoundingClientRect().width;
  let samples = waveSamples(width);
  let start = 0;
  let releasedAt: number | null = null;
  let frozen = 0;
  let raf = requestAnimationFrame(frame);
  let done = false;
  surface.style.setProperty('--wave-spread', `${waveSpread(width).toFixed(1)}px`);

  function frame(now: number) {
    start ||= now;
    const measured = surface.getBoundingClientRect().width;
    if (Math.abs(measured - width) > 0.5) {
      width = measured;
      samples = waveSamples(width);
      surface.style.setProperty('--wave-spread', `${waveSpread(width).toFixed(1)}px`);
    }
    const running = (now - start) / 1000;
    const elapsed = releasedAt === null ? running : frozen;
    const fade = releasedAt === null ? 1 : 1 - smoothstep(0, WAVE_RELEASE_S, (now - releasedAt) / 1000);
    const heights = waveHeights(samples, width, elapsed, fade);
    const crest = waveCrest(elapsed);
    surface.style.clipPath = waveOutline(samples, heights, width);
    surface.style.setProperty('--wave-x', `${(crest.ratio * width).toFixed(1)}px`);
    surface.style.setProperty('--wave-lift', (crest.strength * fade).toFixed(3));
    hooks.onCrest?.({ ratio: crest.ratio, strength: crest.strength * fade });
    if (fade <= 0 || running >= WAVE_END_S + WAVE_SETTLE_S) {
      finish();
      return;
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    releaseBoost();
    surface.style.removeProperty('clip-path');
    surface.style.removeProperty('--wave-x');
    surface.style.removeProperty('--wave-lift');
    surface.style.removeProperty('--wave-spread');
    hooks.onEnd?.();
  }

  return {
    release() {
      if (done || releasedAt !== null) return;
      releasedAt = performance.now();
      frozen = start ? (releasedAt - start) / 1000 : 0;
    },
    stop: finish,
  };
}

import { acquireProMotionBoost } from './promotion';

export const WAVE_TRAVEL_S = 1.6;
export const WAVE_SETTLE_S = 0.55;
export const WAVE_REST_PX = 3;
export const WAVE_RISE_PX = 5;
export const WAVE_RIPPLE_SHARE = 0.6;
export const WAVE_RIPPLE_PERIOD_S = 0.3;
export const WAVE_RIPPLE_DECAY_S = 0.2;
export const WAVE_RELEASE_S = 0.14;
export const WAVE_PEEK_OPEN = 0.5;
const PEEK_FROM_RATIO = 0.28;
const PEEK_FULL_RATIO = 0.48;
const SPREAD_SHARE = 0.055;
const SPREAD_MIN_PX = 16;
const SPREAD_MAX_PX = 26;
const ARRIVE_SHARE = 0.16;
const DEPART_SHARE = 0.22;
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

export function minimumJerk(progress: number) {
  const t = unit(progress);
  return t * t * t * (10 - 15 * t + 6 * t * t);
}

export function crestEnvelope(progress: number) {
  return smoothstep(0, ARRIVE_SHARE, progress) * (1 - smoothstep(1 - DEPART_SHARE, 1, progress));
}

export function waveSpread(width: number) {
  return Math.min(SPREAD_MAX_PX, Math.max(SPREAD_MIN_PX, width * SPREAD_SHARE));
}

export function passProgress(ratio: number) {
  const target = unit(ratio);
  let low = 0;
  let high = 1;
  for (let index = 0; index < 24; index += 1) {
    const middle = (low + high) / 2;
    if (minimumJerk(middle) < target) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

export function waveSamples(width: number): WaveSample[] {
  const count = Math.max(2, Math.ceil(width / SAMPLE_STEP_PX) + 1);
  return Array.from({ length: count }, (_, index) => {
    const x = (index / (count - 1)) * width;
    return { x, pass: passProgress(width > 0 ? x / width : 0) * WAVE_TRAVEL_S };
  });
}

export function waveCrest(elapsed: number): WaveCrest {
  const progress = elapsed / WAVE_TRAVEL_S;
  return { ratio: minimumJerk(progress), strength: progress >= 1 ? 0 : crestEnvelope(progress) };
}

export function wavePeek(crest: WaveCrest) {
  return WAVE_PEEK_OPEN * crest.strength * smoothstep(PEEK_FROM_RATIO, PEEK_FULL_RATIO, crest.ratio);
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
          crestEnvelope(pass / WAVE_TRAVEL_S) *
          Math.exp(-since / WAVE_RIPPLE_DECAY_S) *
          Math.sin((Math.PI * since) / WAVE_RIPPLE_PERIOD_S) ** 2
        : 0;
    return (swell + wake) * gain;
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
    hooks.onCrest?.({ ratio: crest.ratio, strength: releasedAt === null ? crest.strength : 0 });
    if (fade <= 0 || running >= WAVE_TRAVEL_S + WAVE_SETTLE_S) {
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

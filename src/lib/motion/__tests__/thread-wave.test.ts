import { describe, expect, it } from 'vitest';
import {
  WAVE_ARRIVE_S,
  WAVE_END_S,
  WAVE_REST_PX,
  WAVE_RISE_PX,
  WAVE_SETTLE_S,
  WAVE_TRAVEL_S,
  cruise,
  cruiseProgress,
  waveCrest,
  waveHeights,
  waveOutline,
  waveSamples,
} from '../thread-wave';

const WIDTH = 390;

function peakOf(heights: number[], samples: ReturnType<typeof waveSamples>) {
  let index = 0;
  heights.forEach((height, at) => {
    if (height > heights[index]) index = at;
  });
  return { x: samples[index].x, height: heights[index] };
}

describe('thread wave', () => {
  it('glides at a steady pace between gentle starts and stops', () => {
    expect(cruise(0)).toBe(0);
    expect(cruise(1)).toBe(1);
    expect(cruise(0.5)).toBeCloseTo(0.5, 6);
    const steady = [0.3, 0.4, 0.5, 0.6].map((at) => cruise(at + 0.05) - cruise(at));
    steady.forEach((step) => expect(step).toBeCloseTo(steady[0], 6));
    expect(cruise(0.02) - cruise(0)).toBeLessThan(steady[0] / 10);
    for (let step = 0; step < 100; step += 1) expect(cruise((step + 1) / 100)).toBeGreaterThanOrEqual(cruise(step / 100));
  });

  it('inverts the glide to find when the crest passes a point', () => {
    for (const ratio of [0, 0.1, 0.37, 0.5, 0.82, 1]) expect(cruise(cruiseProgress(ratio))).toBeCloseTo(ratio, 5);
  });

  it('holds at the left edge while the first covers grow, then travels, then holds at the right edge', () => {
    expect(waveCrest(0)).toEqual({ ratio: 0, strength: 0 });
    const growing = waveCrest(WAVE_ARRIVE_S * 0.3);
    expect(growing.ratio).toBe(0);
    expect(growing.strength).toBeGreaterThan(0.6);
    expect(waveCrest(WAVE_ARRIVE_S).strength).toBe(1);
    expect(waveCrest(WAVE_ARRIVE_S + WAVE_TRAVEL_S / 2).ratio).toBeCloseTo(0.5, 6);
    expect(waveCrest(WAVE_ARRIVE_S + WAVE_TRAVEL_S + 0.01).ratio).toBe(1);
    expect(waveCrest(WAVE_END_S).strength).toBe(0);
  });

  it('swells to the engaged height under the crest and stays flat far ahead of it', () => {
    const samples = waveSamples(WIDTH);
    const elapsed = WAVE_ARRIVE_S + WAVE_TRAVEL_S / 2;
    const heights = waveHeights(samples, WIDTH, elapsed);
    const peak = peakOf(heights, samples);
    expect(peak.x).toBeCloseTo(WIDTH / 2, -1);
    expect(peak.height).toBeGreaterThan(WAVE_RISE_PX * 0.95);
    expect(peak.height).toBeLessThanOrEqual(WAVE_RISE_PX * 1.1);
    const ahead = samples.findIndex((sample) => sample.x > WIDTH / 2 + 90);
    expect(heights.slice(ahead).every((height) => height < 0.05)).toBe(true);
  });

  it('never lets the trailing ripple pile far above the crest height', () => {
    const samples = waveSamples(WIDTH);
    for (let elapsed = 0; elapsed <= WAVE_END_S + WAVE_SETTLE_S; elapsed += 0.05) {
      expect(Math.max(...waveHeights(samples, WIDTH, elapsed))).toBeLessThan(WAVE_RISE_PX * 1.2);
    }
  });

  it('leaves a trough and then a smaller ripple behind the crest instead of a sliding block', () => {
    const samples = waveSamples(WIDTH);
    for (const share of [0.3, 0.5]) {
      const elapsed = WAVE_ARRIVE_S + WAVE_TRAVEL_S * share;
      const heights = waveHeights(samples, WIDTH, elapsed);
      const crestX = waveCrest(elapsed).ratio * WIDTH;
      const between = (from: number, to: number) =>
        samples.flatMap((sample, index) => (sample.x - crestX >= from && sample.x - crestX <= to ? [heights[index]] : []));
      const trough = Math.min(...between(-75, -55));
      const ripple = Math.max(...between(-105, -75));
      expect(trough).toBeLessThan(0.25);
      expect(ripple).toBeGreaterThan(trough + 0.3);
      expect(ripple).toBeLessThan(WAVE_RISE_PX / 4);
    }
  });

  it('settles completely once the wave is over', () => {
    const samples = waveSamples(WIDTH);
    const heights = waveHeights(samples, WIDTH, WAVE_END_S + WAVE_SETTLE_S);
    expect(Math.max(...heights)).toBeLessThan(0.12);
  });

  it('scales the whole profile when released', () => {
    const samples = waveSamples(WIDTH);
    const elapsed = WAVE_ARRIVE_S + 1;
    const full = waveHeights(samples, WIDTH, elapsed);
    const half = waveHeights(samples, WIDTH, elapsed, 0.5);
    half.forEach((height, index) => expect(height).toBeCloseTo(full[index] / 2, 6));
  });

  it('outlines the bar from the top edge down to the rest line plus the swell', () => {
    const samples = waveSamples(100);
    const outline = waveOutline(samples, samples.map(() => 0), 100);
    expect(outline.startsWith('polygon(0px 0px, 100.0px 0px, 100.0px 3.00px')).toBe(true);
    expect(outline.endsWith(`0.0px ${WAVE_REST_PX.toFixed(2)}px)`)).toBe(true);
  });
});

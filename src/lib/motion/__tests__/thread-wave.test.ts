import { describe, expect, it } from 'vitest';
import {
  WAVE_PEEK_OPEN,
  WAVE_REST_PX,
  WAVE_RISE_PX,
  WAVE_SETTLE_S,
  WAVE_TRAVEL_S,
  crestEnvelope,
  minimumJerk,
  passProgress,
  waveCrest,
  waveHeights,
  waveOutline,
  wavePeek,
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
  it('moves the crest like a hand: still at both ends, fastest in the middle', () => {
    expect(minimumJerk(0)).toBe(0);
    expect(minimumJerk(1)).toBe(1);
    expect(minimumJerk(0.5)).toBeCloseTo(0.5, 6);
    const early = minimumJerk(0.05) - minimumJerk(0);
    const middle = minimumJerk(0.525) - minimumJerk(0.475);
    expect(middle).toBeGreaterThan(early * 10);
    for (let step = 0; step < 100; step += 1) expect(minimumJerk((step + 1) / 100)).toBeGreaterThanOrEqual(minimumJerk(step / 100));
  });

  it('inverts the crest path to find when the crest passes a point', () => {
    for (const ratio of [0, 0.1, 0.37, 0.5, 0.82, 1]) expect(minimumJerk(passProgress(ratio))).toBeCloseTo(ratio, 5);
  });

  it('fades the crest in at the left edge and out at the right edge', () => {
    expect(crestEnvelope(0)).toBe(0);
    expect(crestEnvelope(0.5)).toBe(1);
    expect(crestEnvelope(1)).toBe(0);
    expect(waveCrest(WAVE_TRAVEL_S + 0.1).strength).toBe(0);
  });

  it('swells to the engaged height under the crest and stays flat far ahead of it', () => {
    const samples = waveSamples(WIDTH);
    const elapsed = WAVE_TRAVEL_S / 2;
    const heights = waveHeights(samples, WIDTH, elapsed);
    const peak = peakOf(heights, samples);
    expect(peak.x).toBeCloseTo(WIDTH / 2, -1);
    expect(peak.height).toBeGreaterThan(WAVE_RISE_PX * 0.95);
    expect(peak.height).toBeLessThan(WAVE_RISE_PX * 1.15);
    const ahead = samples.findIndex((sample) => sample.x > WIDTH / 2 + 90);
    expect(heights.slice(ahead).every((height) => height < 0.05)).toBe(true);
  });

  it('leaves a smaller damped ripple behind the crest instead of a sliding block', () => {
    const samples = waveSamples(WIDTH);
    const elapsed = WAVE_TRAVEL_S * 0.6;
    const heights = waveHeights(samples, WIDTH, elapsed);
    const crestX = waveCrest(elapsed).ratio * WIDTH;
    const behind = samples.map((sample, index) => ({ x: sample.x, height: heights[index] })).filter((point) => point.x < crestX - 50);
    const wake = Math.max(...behind.map((point) => point.height));
    expect(wake).toBeGreaterThan(0.8);
    expect(wake).toBeLessThan(WAVE_RISE_PX * 0.6);
    const farBehind = behind.filter((point) => point.x < crestX - 220);
    expect(Math.max(...farBehind.map((point) => point.height))).toBeLessThan(wake / 2);
  });

  it('settles completely once the wave is over', () => {
    const samples = waveSamples(WIDTH);
    const heights = waveHeights(samples, WIDTH, WAVE_TRAVEL_S + WAVE_SETTLE_S);
    expect(Math.max(...heights)).toBeLessThan(0.12);
  });

  it('scales the whole profile when released', () => {
    const samples = waveSamples(WIDTH);
    const full = waveHeights(samples, WIDTH, 0.9);
    const half = waveHeights(samples, WIDTH, 0.9, 0.5);
    half.forEach((height, index) => expect(height).toBeCloseTo(full[index] / 2, 6));
  });

  it('outlines the bar from the top edge down to the rest line plus the swell', () => {
    const samples = waveSamples(100);
    const outline = waveOutline(samples, samples.map(() => 0), 100);
    expect(outline.startsWith('polygon(0px 0px, 100.0px 0px, 100.0px 3.00px')).toBe(true);
    expect(outline.endsWith(`0.0px ${WAVE_REST_PX.toFixed(2)}px)`)).toBe(true);
  });

  it('peeks covers only once the crest has cleared the chrome on the left', () => {
    expect(wavePeek({ ratio: 0.1, strength: 1 })).toBe(0);
    expect(wavePeek({ ratio: 0.6, strength: 1 })).toBeCloseTo(WAVE_PEEK_OPEN, 6);
    expect(wavePeek({ ratio: 0.6, strength: 0.5 })).toBeCloseTo(WAVE_PEEK_OPEN / 2, 6);
  });
});

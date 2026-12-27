import { expect, it } from 'vitest';
import { buildColorRibbon, buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import type { RibbonStory } from '../page';
import { movieConfig } from '../movie/config';
import { comparisonSeconds, comparisonSplit, identitySeconds, recordTurn, ribbonMarker, ribbonMotion, ribbonRoute, ribbonSeconds } from '../movie/timeline';

function shelf(count: number, center: number): RibbonStory {
  const demo = loadDemoScenario('singles-chaser');
  if (demo.kind !== 'dataset') throw new Error('No chart');
  const report = buildReplayReport(demo.dataset);
  return { tracks: report.portrait.tracks.slice(0, count), center, bands: [], minuteUnit: '', words: [] };
}

it('keeps a short window around the selected album, even when playing backwards from the last track', () => {
  const story = shelf(24, 0);
  for (let count = 2; count <= story.tracks.length; count++) {
    const tracks = story.tracks.slice(0, count);
    for (let center = 0; center < count; center++) {
      const route = ribbonRoute({ ...story, tracks, center });
      expect(route.tracks.length).toBeLessThanOrEqual(10);
      expect(route.tracks[center - route.first]).toBe(tracks[center]);
      expect(route.stops[0]).toBe(center);
      expect(route.stops.at(-1)).toBe(center);
      expect(route.stops[1]).not.toBe(center);
      for (const stop of route.stops) expect(route.tracks).toContain(tracks[stop]);
    }
  }
});

it('fades out the marker for records outside the ribbon without pointing at a different album', () => {
  const { tracks } = shelf(4, 0);
  const [first, second] = tracks;
  const marker = ribbonMarker(buildColorRibbon([first, second]), [first, tracks[2], tracks[3], second]);
  expect(marker(0)?.opacity).toBe(1);
  expect(marker(0.75)).toEqual({ at: marker(0)?.at, opacity: 0.25 });
  expect(marker(1)).toBeUndefined();
  expect(marker(1.5)).toBeUndefined();
  expect(marker(2.75)).toEqual({ at: marker(3)?.at, opacity: 0.75 });
  expect(marker(3)?.opacity).toBe(1);
});

it('eases between albums, holds the selected cover and closes the loop on the exact first frame', () => {
  const { stops } = ribbonRoute(shelf(24, 4));
  expect(stops).toEqual([4, 9, 7, 4]);
  const at = (seconds: number) => ribbonMotion(stops, seconds).position;
  expect(at(0)).toBe(4);
  expect(at(0.6)).toBe(4);
  expect(at(1.2) - at(1.1)).toBeGreaterThan(at(0.9) - at(0.8));
  expect(at(2.2)).toBe(9);
  expect(at(4.5)).toBe(7);
  expect(at(ribbonSeconds - 1 / movieConfig.framerate)).toBe(at(0));
  for (let frame = 0; frame < ribbonSeconds * movieConfig.framerate; frame++) {
    const pos = at(frame / movieConfig.framerate);
    expect(pos).toBeGreaterThanOrEqual(4);
    expect(pos).toBeLessThanOrEqual(9);
  }
});

it.each([4, 12, 44, 50, 76, 88, 96])('shows both songs and loops back to the selected %i%% split', seam => {
  const at = (time: number) => comparisonSplit(seam, time);
  expect(at(0)).toBe(seam / 100);
  expect(at(0.9)).toBeCloseTo(seam >= 50 ? 0.96 : 0.04);
  expect(at(comparisonSeconds / 2)).toBeCloseTo(seam >= 50 ? 0.04 : 0.96);
  expect(at(comparisonSeconds - 1 / movieConfig.framerate)).toBe(at(0));
});

it('opens the two sleeves before moving the reverse side to the front, then returns to the selected face', () => {
  expect(recordTurn(0)).toMatchObject({ front: 0, split: 0, turn: 0, captions: [1, 0] });
  expect(recordTurn(1.44).split).toBeCloseTo(1);
  expect(recordTurn(identitySeconds / 2)).toMatchObject({ front: 1, split: 0, turn: 1, captions: [0, 1] });
  expect(recordTurn(identitySeconds - 1 / movieConfig.framerate)).toEqual(recordTurn(0));
  for (let frame = 0; frame < identitySeconds * movieConfig.framerate; frame++) {
    const { split, swap, tint, turn, captions } = recordTurn(frame / movieConfig.framerate);
    for (const value of [split, swap, tint, turn, ...captions]) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  }
});

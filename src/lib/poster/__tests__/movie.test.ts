import { expect, it } from 'vitest';
import { buildColorRibbon, buildReplayReport } from '../../analytics';
import { loadDemoScenario } from '../../demo/datasets';
import type { RibbonStory } from '../page';
import { movieConfig } from '../movie/config';
import { comparisonSeconds, comparisonSplit, identitySeconds, recordTurn, ribbonMotion, ribbonRoute, ribbonSeconds } from '../movie/timeline';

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
      expect(route.tracks[route.stops[0]]).toBe(tracks[center]);
      expect(route.stops.at(-1)).toBe(route.stops[0]);
      expect(route.stops[1]).not.toBe(route.stops[0]);
      for (const stop of route.stops) expect(tracks).toContain(route.tracks[stop]);
    }
  }
});

function repeatedShelf(repeated: number, center: number) {
  const story = shelf(1, center);
  const [single] = story.tracks;
  const tracks = Array.from({ length: 100 }, (_, index) => {
    const album = Math.max(0, index - repeated + 1);
    const artwork = { ...single.artwork, url: 'cover-' + album, bgColor: album % 2 ? '#cf673a' : '#314e69' };
    return { ...single, id: String(index), albumId: String(album), rank: index + 1, artwork };
  });
  return { ...story, tracks, bands: buildColorRibbon(tracks) };
}

it.each([[25, 0], [25, 14], [100, 0], [100, 49], [100, 99]])(
  'sweeps the actual ribbon when %i leading songs share one cover, starting at index %i', (repeated, center) => {
    const story = repeatedShelf(repeated, center);
    const { tracks, stops, marker } = ribbonRoute(story);
    const [start, end, middle, finish] = stops;
    expect(tracks.length).toBeLessThanOrEqual(10);
    expect(new Set(tracks).size).toBe(tracks.length);
    const ranks = tracks.map(song => song.rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(tracks[start]).toBe(story.tracks[center]);
    expect(finish).toBe(start);
    if (repeated < 100) expect(tracks[end].albumId).not.toBe(tracks[start].albumId);
    const range = marker(end)!.at - marker(start)!.at;
    expect(Math.abs(range)).toBeGreaterThan(0.45);
    expect((marker(middle)!.at - marker(start)!.at) / range).toBeCloseTo(0.6, 1);
    for (let index = Math.min(start, end); index <= Math.max(start, end); index++) {
      const song = tracks[index];
      expect(song).toBe(story.tracks[song.rank - 1]);
      const band = story.bands.find(item => item.ranks.includes(song.rank))!;
      const share = (band.ranks.indexOf(song.rank) + 0.5) / band.ranks.length;
      expect(marker(index)!.at).toBeCloseTo(band.start + share * (band.end - band.start));
      if (index < Math.max(start, end)) expect(marker(index + 1)!.at).toBeGreaterThan(marker(index)!.at);
    }
  },
);

it.each([1, 1000])('reaches the only different sleeve at the end of a chart with %i plays on that song', plays => {
  const story = repeatedShelf(26, 0);
  const tracks = story.tracks.slice(0, 27).map(song => ({
    ...song, history: { plays: song.rank === 27 ? plays : 1, ms: 0 },
  }));
  const route = ribbonRoute({ ...story, tracks, bands: buildColorRibbon(tracks) });
  const [start, end] = route.stops;
  expect(route.tracks[end]).toBe(tracks[26]);
  expect(route.marker(end)!.at - route.marker(start)!.at).toBeGreaterThan(0.45);
  expect(route.stops.at(-1)).toBe(start);
});

it('fades out the marker for records outside the ribbon without pointing at a different album', () => {
  const story = shelf(4, 0);
  const [first, second, third, fourth] = story.tracks;
  const { marker } = ribbonRoute({ ...story, tracks: [first, third, fourth, second], bands: buildColorRibbon([first, second]) });
  expect(marker(0)?.opacity).toBe(1);
  expect(marker(0.75)).toEqual({ at: marker(0)?.at, opacity: 0.25 });
  expect(marker(1)).toBeUndefined();
  expect(marker(1.5)).toBeUndefined();
  expect(marker(2.75)).toEqual({ at: marker(3)?.at, opacity: 0.75 });
  expect(marker(3)?.opacity).toBe(1);
});

it('eases between albums, holds the selected cover and closes the loop on the exact first frame', () => {
  const { stops, tracks } = ribbonRoute(shelf(24, 4));
  expect(stops.map(index => tracks[index].rank)).toEqual([5, 10, 8, 5]);
  const at = (seconds: number) => ribbonMotion(stops, seconds).position;
  expect(at(0)).toBe(stops[0]);
  expect(at(0.6)).toBe(stops[0]);
  expect(ribbonMotion(stops, 0.6).press).toBeGreaterThan(0);
  expect(at(1.2) - at(1.1)).toBeGreaterThan(at(0.9) - at(0.8));
  expect(at(2.2)).toBe(stops[1]);
  expect(at(4.5)).toBe(stops[2]);
  expect(ribbonMotion(stops, ribbonSeconds - 1 / movieConfig.framerate)).toMatchObject({ position: at(0), press: 0 });
  for (let frame = 0; frame < ribbonSeconds * movieConfig.framerate; frame++) {
    const pos = at(frame / movieConfig.framerate);
    expect(pos).toBeGreaterThanOrEqual(stops[0]);
    expect(pos).toBeLessThanOrEqual(stops[1]);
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

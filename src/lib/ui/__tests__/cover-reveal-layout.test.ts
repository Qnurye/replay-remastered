import { describe, expect, it } from 'vitest';
import { artworkThumb } from '../../api/apple-artwork';
import {
  cellCorners,
  fitsFan,
  layoutReveal,
  layoutWave,
  mergePoses,
  revealRise,
  revealCells,
  waveSlots,
  type RevealFrame,
  type RevealSettings,
  type WaveSettings,
} from '../cover-reveal-layout';

const strip = { left: 16, right: 374, top: 0, bottom: 3 };
const thread: RevealFrame = { strip, cells: revealCells(strip, 100), bounds: { left: 0, right: 390 } };

const dock = (overrides: Partial<RevealSettings> = {}): RevealSettings => ({
  open: 1,
  focus: 195,
  mode: 'dock',
  direction: 'down',
  size: 44,
  gap: 6,
  lift: 12,
  reach: 4.5,
  margin: 10,
  ...overrides,
});

const sweep = (overrides: Partial<WaveSettings> = {}): WaveSettings => ({
  crest: 195,
  strength: 1,
  direction: 'down',
  size: 44,
  gap: 6,
  lift: 12,
  margin: 10,
  ...overrides,
});

describe('cover reveal layout', () => {
  it('renders nothing while closed', () => {
    expect(layoutReveal(thread, dock({ open: 0 }))).toEqual([]);
  });

  it('aligns cover hit cells with weighted ribbon boundaries', () => {
    expect(revealCells({ ...strip, left: 10, right: 410 }, 2, [0.75, 1])).toEqual([
      { ...strip, left: 10, right: 310 },
      { ...strip, left: 310, right: 410 },
    ]);
  });

  it('starts every tile on its own color segment', () => {
    const poses = layoutReveal(thread, dock({ open: 0.003 }));
    expect(poses.length).toBeGreaterThan(0);
    for (const pose of poses) {
      const cell = thread.cells[pose.index];
      expect(pose.x).toBeCloseTo(cell.left, 0);
      expect(pose.width).toBeCloseTo(cell.right - cell.left, 0);
      expect(pose.y).toBeCloseTo(cell.top, 0);
    }
  });

  it('magnifies only the window around the finger and keeps the far strip as color', () => {
    const poses = layoutReveal(thread, dock({ focus: 197 }));
    const indices = poses.map((pose) => pose.index);
    const focused = Math.floor(((197 - 16) / (374 - 16)) * 100);
    expect(indices).toContain(focused);
    expect(Math.min(...indices)).toBeGreaterThan(focused - 6);
    expect(Math.max(...indices)).toBeLessThan(focused + 6);
    const peak = poses.reduce((best, pose) => (pose.weight > best.weight ? pose : best));
    expect(peak.index).toBe(focused);
    expect(peak.width).toBeGreaterThan(40);
  });

  it('keeps the cover under the finger and never overlaps neighbours', () => {
    const poses = layoutReveal(thread, dock({ focus: 200 }));
    const peak = poses.reduce((best, pose) => (pose.weight > best.weight ? pose : best));
    expect(peak.x).toBeLessThanOrEqual(200);
    expect(peak.x + peak.width).toBeGreaterThanOrEqual(200);
    for (let index = 1; index < poses.length; index += 1) {
      expect(poses[index].x).toBeGreaterThanOrEqual(poses[index - 1].x + poses[index - 1].width - 0.001);
    }
  });

  it('grows downward from a top thread and upward from an in-page strip', () => {
    const down = layoutReveal(thread, dock());
    const peakDown = down.reduce((best, pose) => (pose.weight > best.weight ? pose : best));
    expect(peakDown.y).toBeCloseTo(strip.bottom + 12, 0);
    const up = layoutReveal(thread, dock({ direction: 'up' }));
    const peakUp = up.reduce((best, pose) => (pose.weight > best.weight ? pose : best));
    expect(peakUp.y + peakUp.height).toBeCloseTo(strip.top - 12, 0);
    expect(revealRise(strip, up, 'up')).toBeCloseTo(12 + peakUp.height, 0);
  });

  it('pushes a fan that would leave the screen back inside the bounds', () => {
    const poses = layoutReveal(thread, dock({ focus: 20 }));
    const visible = poses.filter((pose) => pose.weight >= 0.02 && pose.presence >= 0.2);
    expect(Math.min(...visible.map((pose) => pose.x))).toBeGreaterThanOrEqual(10 - 0.001);
    const edge = layoutReveal(thread, dock({ focus: 372 }));
    const right = Math.max(...edge.filter((pose) => pose.weight >= 0.02 && pose.presence >= 0.2).map((pose) => pose.x + pose.width));
    expect(right).toBeLessThanOrEqual(380 + 0.001);
  });

  it('expands every swatch of a sparse palette from its anchor', () => {
    const dots: RevealFrame = {
      strip: { left: 300, right: 360, top: 100, bottom: 123 },
      cells: [0, 1, 2, 3, 4].map((slot) => ({ left: 308 + slot * 8, right: 319 + slot * 8, top: 106, bottom: 117 })),
      bounds: { left: 0, right: 390 },
    };
    const poses = layoutReveal(dots, dock({ mode: 'fan', focus: 360, direction: 'up', size: 38 }));
    expect(poses).toHaveLength(5);
    for (const pose of poses) {
      expect(pose.width).toBeCloseTo(38);
      expect(pose.height).toBeCloseTo(38);
    }
    expect(poses[4].x + poses[4].width).toBeLessThanOrEqual(380);
    expect(cellCorners(dots.cells[0], 99)).toBe('50% / 50%');
  });

  it('chooses a fan only when every cover fits', () => {
    expect(fitsFan(5, { size: 38, gap: 6, margin: 10 }, 390)).toBe(true);
    expect(fitsFan(100, { size: 44, gap: 6, margin: 10 }, 390)).toBe(false);
  });

  it('asks Apple Music for a thumbnail sized artwork', () => {
    expect(artworkThumb('https://is1-ssl.mzstatic.com/image/thumb/a/b/1200x1200bb.jpg', 120)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/a/b/120x120bb.jpg',
    );
    expect(artworkThumb('data:image/svg+xml,abc', 120)).toBe('data:image/svg+xml,abc');
  });

  it('spaces the wave covers one cover apart so none overlap', () => {
    const slots = waveSlots(thread, sweep());
    expect(slots.length).toBe(7);
    const centers = slots.map((index) => (thread.cells[index].left + thread.cells[index].right) / 2);
    centers.slice(1).forEach((center, index) => expect(center - centers[index]).toBeGreaterThanOrEqual(44 + 6 - 4));
  });

  it('grows each wave cover out of its own chip, in place', () => {
    const slots = waveSlots(thread, sweep());
    const index = slots[3];
    const cell = thread.cells[index];
    const center = (cell.left + cell.right) / 2;
    const [faint] = layoutWave(thread, sweep({ crest: center, strength: 0.003 }));
    expect(faint.index).toBe(index);
    expect(faint.x).toBeCloseTo(cell.left, 0);
    expect(faint.y).toBeCloseTo(cell.top, 0);
    const full = layoutWave(thread, sweep({ crest: center })).find((pose) => pose.index === index)!;
    expect(full.width).toBeCloseTo(44, 1);
    expect(full.x + full.width / 2).toBeCloseTo(center, 1);
    expect(full.y).toBeCloseTo(strip.bottom + 12, 1);
  });

  it('lifts the covers around the crest like a swell: full under it, smaller beside it, flat far away', () => {
    const slots = waveSlots(thread, sweep());
    const centerOf = (index: number) => (thread.cells[index].left + thread.cells[index].right) / 2;
    const poses = layoutWave(thread, sweep({ crest: centerOf(slots[3]) }));
    const weightOf = (index: number) => poses.find((pose) => pose.index === index)?.weight ?? 0;
    expect(weightOf(slots[3])).toBeCloseTo(1, 3);
    expect(weightOf(slots[2])).toBeGreaterThan(0.3);
    expect(weightOf(slots[2])).toBeLessThan(0.7);
    expect(weightOf(slots[0])).toBe(0);
    expect(weightOf(slots[6])).toBe(0);
  });

  it('keeps the first wave cover inside the screen at full size', () => {
    const [first] = layoutWave(thread, sweep({ crest: strip.left }));
    expect(first.weight).toBeGreaterThan(0.8);
    expect(first.x).toBeGreaterThanOrEqual(10 - 0.01);
  });

  it('merges the real hover with the wave, keeping the larger pose for each cover', () => {
    const dockPoses = layoutReveal(thread, dock({ open: 0.4 }));
    const wavePoses = layoutWave(thread, sweep());
    const merged = mergePoses(dockPoses, wavePoses);
    const indices = merged.map((pose) => pose.index);
    expect(new Set(indices).size).toBe(indices.length);
    for (const pose of merged) {
      const fromDock = dockPoses.find((other) => other.index === pose.index)?.weight ?? 0;
      const fromWave = wavePoses.find((other) => other.index === pose.index)?.weight ?? 0;
      expect(pose.weight).toBe(Math.max(fromDock, fromWave));
    }
  });
});

it('keeps visible artwork square across uneven album bands on hover and during a wave', () => {
  for (const ends of [[0.42, 0.75, 1], [0.6, 0.7, 0.75, 0.8, 0.9, 0.95, 1]]) {
    const frame = { ...thread, cells: revealCells(strip, ends.length, ends) };
    for (let focus = strip.left; focus < strip.right; focus += 7) {
      const poses = [...layoutWave(frame, sweep({ crest: focus })), ...layoutReveal(frame, dock({ focus }))];
      for (const pose of poses) if (pose.weight >= 0.28) expect(pose.width).toBeCloseTo(pose.height, 6);
    }
  }
});

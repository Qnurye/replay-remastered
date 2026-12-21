import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LAUNCH_PARTS,
  LAUNCH_STAGES,
  PART_ENTER_MS,
  PART_FIRST_MS,
  PART_STAGGER_MS,
  launchProgress,
  partEntryTimes,
  partIndex,
  reachStage,
} from '../launch-progress';

const names = (count: number) => LAUNCH_PARTS.slice(0, count).map(([name]) => name);

describe('launch stage order', () => {
  it('unfolds the frame first, then the title, then the library-backed parts', () => {
    expect(LAUNCH_PARTS.map(([name]) => name)).toEqual(['chrome', 'dock', 'title', 'crate', 'player', 'rail']);
    const stageOrder = LAUNCH_PARTS.map(([, stage]) => LAUNCH_STAGES.indexOf(stage));
    expect(stageOrder).toEqual([...stageOrder].sort((a, b) => a - b));
    expect(partIndex('rail')).toBe(LAUNCH_PARTS.length - 1);
  });

  it('holds every part until the stage that unlocks it arrives', () => {
    const opening = reachStage([], 'opening', 0);
    expect(names(partEntryTimes(opening).length)).toEqual(['chrome', 'dock']);
    const connecting = reachStage(opening, 'connecting', 40);
    expect(names(partEntryTimes(connecting).length)).toEqual(['chrome', 'dock', 'title']);
    const fetching = reachStage(connecting, 'fetching', 90);
    expect(names(partEntryTimes(fetching).length)).toEqual(['chrome', 'dock', 'title', 'crate']);
    const summary = reachStage(fetching, 'summary', 1100);
    expect(names(partEntryTimes(summary).length).at(-1)).toBe('player');
    expect(partEntryTimes(reachStage(summary, 'tracks', 1500))).toHaveLength(LAUNCH_PARTS.length);
  });

  it('never retracts a reached stage and fills skipped stages at the same moment', () => {
    const fetching = reachStage([0], 'fetching', 300);
    expect(fetching).toEqual([0, 300, 300]);
    expect(reachStage(fetching, 'connecting', 900)).toBe(fetching);
    expect(reachStage(fetching, 'opening', 900)).toBe(fetching);
  });
});

describe('part entry timing', () => {
  it('staggers an instant load into a short cascade instead of one block', () => {
    const times = partEntryTimes(reachStage([], 'tracks', 0));
    expect(times[0]).toBe(PART_FIRST_MS);
    for (let index = 1; index < times.length; index += 1) {
      expect(times[index] - times[index - 1]).toBe(PART_STAGGER_MS);
    }
    expect(times.at(-1)! + PART_ENTER_MS).toBeLessThanOrEqual(1500);
  });

  it('enters a slow stage the moment it arrives without padding the wait', () => {
    const opening = reachStage([], 'opening', 0);
    const connecting = reachStage(opening, 'connecting', 4000);
    const fetching = reachStage(connecting, 'fetching', 9000);
    const summary = reachStage(fetching, 'summary', 10000);
    expect(partEntryTimes(reachStage(summary, 'tracks', 10040))).toEqual([
      PART_FIRST_MS,
      PART_FIRST_MS + PART_STAGGER_MS,
      4000,
      9000,
      10000,
      10000 + PART_STAGGER_MS,
    ]);
  });

  it('keeps already scheduled entries stable when later stages arrive', () => {
    const connecting = reachStage(reachStage([], 'opening', 0), 'connecting', 150);
    const before = partEntryTimes(connecting);
    const after = partEntryTimes(reachStage(connecting, 'fetching', 200));
    expect(after.slice(0, before.length)).toEqual(before);
  });
});

describe('launch progress lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function track(stage: Parameters<typeof launchProgress>[0] = 'opening') {
    const counts: number[] = [];
    const progress = launchProgress(stage, entered => counts.push(entered), () => Date.now());
    return { counts, progress };
  }

  it('enters parts one at a time as real stages resolve', () => {
    const { counts, progress } = track();
    vi.advanceTimersByTime(PART_FIRST_MS + PART_STAGGER_MS);
    expect(counts).toEqual([1, 2]);
    vi.advanceTimersByTime(5000);
    expect(counts).toEqual([1, 2]);
    expect(vi.getTimerCount()).toBe(0);

    progress.reach('connecting');
    vi.advanceTimersByTime(0);
    expect(counts).toEqual([1, 2, 3]);

    progress.reach('fetching');
    vi.advanceTimersByTime(PART_STAGGER_MS - 1);
    expect(counts).toEqual([1, 2, 3]);
    vi.advanceTimersByTime(1);
    expect(counts).toEqual([1, 2, 3, 4]);
    vi.advanceTimersByTime(2000);
    expect(counts).toEqual([1, 2, 3, 4]);
    progress.reach('summary');
    vi.advanceTimersByTime(0);
    expect(counts).toEqual([1, 2, 3, 4, 5]);
    progress.reach('tracks');
    vi.advanceTimersByTime(PART_STAGGER_MS);
    expect(counts).toEqual([1, 2, 3, 4, 5, 6]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the entries apart after a long frame misses several deadlines', () => {
    let elapsed = 0;
    const entered: number[] = [];
    const progress = launchProgress('tracks', n => entered.push(n), () => elapsed);
    elapsed = 2000;
    vi.advanceTimersByTime(PART_FIRST_MS + PART_STAGGER_MS - 1);
    expect(entered).toEqual([1]);
    elapsed += PART_STAGGER_MS;
    vi.advanceTimersByTime(1);
    expect(entered).toEqual([1, 2]);
    progress.stop();
  });

  it('freezes on abort and ignores stages that resolve afterwards', () => {
    const { counts, progress } = track();
    vi.advanceTimersByTime(PART_FIRST_MS);
    expect(counts).toEqual([1]);
    progress.stop();
    expect(vi.getTimerCount()).toBe(0);
    progress.reach('fetching');
    vi.advanceTimersByTime(10_000);
    expect(counts).toEqual([1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows nothing when the report resolves before the first part is due', () => {
    const { counts, progress } = track();
    progress.reach('fetching');
    vi.advanceTimersByTime(PART_FIRST_MS - 1);
    progress.stop();
    vi.advanceTimersByTime(10_000);
    expect(counts).toEqual([]);
  });

  it('restarts a retry from the opening frame while the cancelled run stays silent', () => {
    const first = track();
    first.progress.reach('fetching');
    vi.advanceTimersByTime(PART_FIRST_MS + 2 * PART_STAGGER_MS);
    first.progress.stop();

    const retry = track();
    first.progress.reach('fetching');
    vi.advanceTimersByTime(PART_FIRST_MS + PART_STAGGER_MS + 1000);
    expect(first.counts).toEqual([1, 2, 3]);
    expect(retry.counts).toEqual([1, 2]);
    retry.progress.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

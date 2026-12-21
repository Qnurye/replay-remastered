export const LAUNCH_STAGES = ['opening', 'connecting', 'fetching', 'summary', 'tracks'] as const;
export type LaunchStage = (typeof LAUNCH_STAGES)[number];

export const LAUNCH_PARTS = [
  ['chrome', 'opening'],
  ['dock', 'opening'],
  ['title', 'connecting'],
  ['crate', 'fetching'],
  ['player', 'summary'],
  ['rail', 'tracks'],
] as const satisfies readonly (readonly [string, LaunchStage])[];
export type LaunchPart = (typeof LAUNCH_PARTS)[number][0];

export const PART_FIRST_MS = 80;
export const PART_STAGGER_MS = 140;
export const PART_ENTER_MS = 640;

export interface LaunchProgress {
  reach(stage: LaunchStage): void;
  stop(): void;
}

export function partIndex(part: LaunchPart) {
  return LAUNCH_PARTS.findIndex(([name]) => name === part);
}

export function reachStage(arrivals: readonly number[], stage: LaunchStage, elapsedMs: number): readonly number[] {
  const missing = LAUNCH_STAGES.indexOf(stage) + 1 - arrivals.length;
  if (missing <= 0) return arrivals;
  return [...arrivals, ...Array<number>(missing).fill(Math.max(0, elapsedMs, arrivals.at(-1) ?? 0))];
}

export function partEntryTimes(arrivals: readonly number[]): number[] {
  const times: number[] = [];
  for (const [, stage] of LAUNCH_PARTS) {
    const arrival = arrivals[LAUNCH_STAGES.indexOf(stage)];
    if (arrival === undefined) break;
    const previous = times.at(-1);
    times.push(Math.max(arrival, previous === undefined ? PART_FIRST_MS : previous + PART_STAGGER_MS));
  }
  return times;
}

export function launchProgress(
  stage: LaunchStage,
  onEnter: (entered: number) => void,
  now: () => number = () => performance.now(),
): LaunchProgress {
  const startedAt = now();
  let arrivals = reachStage([], stage, 0);
  let entered = 0;
  let nextEntry = PART_FIRST_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  function pump() {
    const at = partEntryTimes(arrivals)[entered];
    if (stopped || timer !== undefined || at === undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      nextEntry = now() - startedAt + PART_STAGGER_MS;
      entered += 1;
      onEnter(entered);
      pump();
    }, Math.max(0, Math.max(at, nextEntry) - (now() - startedAt)));
  }

  pump();
  return {
    reach(next) {
      if (stopped) return;
      arrivals = reachStage(arrivals, next, now() - startedAt);
      pump();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      timer = undefined;
    },
  };
}

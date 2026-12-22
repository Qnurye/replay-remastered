import { createSpring, retargetSpring, stepSpring } from '../ui/rida-physics';
import { acquireProMotionBoost } from './promotion';

export interface SpringTuning {
  dampingRatio: number;
  response: number;
}

type Spring = ReturnType<typeof createSpring>;

export interface SpringRig<K extends string> {
  to: (key: K, target: number, tuning: SpringTuning) => void;
  kick: (key: K, velocity: number, tuning: SpringTuning) => void;
  set: (key: K, value: number) => void;
  target: (key: K) => number;
  destroy: () => void;
}

const MAX_STEP_SECONDS = 1 / 30;

export function createSpringLoop(
  step: (elapsed: number) => boolean,
  schedule: (callback: FrameRequestCallback) => number = (callback) => requestAnimationFrame(callback),
  cancel: (handle: number) => void = (handle) => cancelAnimationFrame(handle),
) {
  let frame = 0;
  let last = 0;
  let release: (() => void) | null = null;
  let awake = false;

  function pause() {
    if (frame) cancel(frame);
    frame = 0;
    release?.();
    release = null;
  }

  function stop() {
    pause();
    awake = false;
    if (typeof document !== 'undefined') document.removeEventListener?.('visibilitychange', sync);
  }

  function tick(now: number) {
    const seconds = Math.min(MAX_STEP_SECONDS, Math.max(0, (now - last) / 1000));
    last = now;
    if (!step(seconds)) stop();
    else if (awake) frame = schedule(tick);
  }

  function sync() {
    if (typeof document !== 'undefined' && document.hidden) return pause();
    if (frame) return;
    release ??= acquireProMotionBoost();
    last = performance.now();
    frame = schedule(tick);
  }

  function wake() {
    if (awake) return;
    awake = true;
    if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', sync);
    sync();
  }

  return { wake, stop };
}

export function createSpringRig<K extends string>(
  initial: Record<K, number>,
  onFrame: (values: Record<K, number>) => void,
  schedule: (callback: FrameRequestCallback) => number = (callback) => requestAnimationFrame(callback),
  cancel: (handle: number) => void = (handle) => cancelAnimationFrame(handle),
): SpringRig<K> {
  const keys = Object.keys(initial) as K[];
  const springs = Object.fromEntries(keys.map((key) => [key, createSpring(initial[key])])) as Record<K, Spring>;
  const snapshot = () => Object.fromEntries(keys.map((key) => [key, springs[key].value])) as Record<K, number>;
  const { wake, stop } = createSpringLoop(seconds => {
    let moving = false;
    for (const key of keys) {
      stepSpring(springs[key], seconds);
      moving ||= springs[key].active;
    }
    onFrame(snapshot());
    return moving;
  }, schedule, cancel);

  return {
    to(key, target, tuning) {
      retargetSpring(springs[key], target, tuning);
      if (springs[key].active) wake();
    },
    kick(key, velocity, tuning) {
      const spring = springs[key];
      spring.velocity += velocity;
      retargetSpring(spring, spring.target, tuning);
      wake();
    },
    set(key, value) {
      const spring = springs[key];
      spring.value = value;
      spring.target = value;
      spring.velocity = 0;
      spring.active = false;
      onFrame(snapshot());
    },
    target(key) {
      return springs[key].target;
    },
    destroy: stop,
  };
}

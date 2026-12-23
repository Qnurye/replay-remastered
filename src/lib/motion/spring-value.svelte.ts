import { onDestroy } from 'svelte';
import { createSpring, retargetSpring, stepSpring } from '../ui/rida-physics';
import { observeReducedMotion, prefersReducedMotion } from './reduced-motion';
import { createSpringLoop } from './spring-rig';

const tuning = { response: 0.26, dampingRatio: 1 };
const maxStep = 1 / 45;

export function springValue(initial = 0, unit: 'fraction' | 'px' = 'fraction') {
  let current = $state(initial);
  const spring = createSpring(initial);
  const tolerance = unit === 'px' ? 0.05 : 0.0001;
  let unsubscribe: (() => void) | undefined;

  function release() {
    unsubscribe?.();
    unsubscribe = undefined;
  }

  const loop = createSpringLoop(seconds => {
    stepSpring(spring, Math.min(seconds, maxStep), tolerance, tolerance * 10);
    current = spring.value;
    if (!spring.active) release();
    return spring.active;
  });

  function stop() {
    loop.stop();
    release();
  }

  function set(next: number) {
    stop();
    spring.value = spring.target = current = next;
    spring.velocity = 0;
    spring.active = false;
  }

  function to(next: number) {
    if (next === spring.target) return;
    if (prefersReducedMotion()) return set(next);
    retargetSpring(spring, next, tuning);
    if (!spring.active) return stop();
    unsubscribe ??= observeReducedMotion(reduced => {
      if (reduced) set(spring.target);
    });
    loop.wake();
  }

  onDestroy(stop);
  return { get current() { return current; }, set, to };
}

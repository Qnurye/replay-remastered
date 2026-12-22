import { fade } from 'svelte/transition';
import { prefersReducedMotion } from './reduced-motion';

const SWAP_IN_MS = 300;
const SWAP_OUT_MS = 180;

function springEase(t: number) {
  const k = 7.4;
  const end = 1 - (1 + k) * Math.exp(-k);
  return Math.min(1, (1 - (1 + k * t) * Math.exp(-k * t)) / end);
}

export function swapIn(node: HTMLElement, { duration = SWAP_IN_MS, delay = 60 }: { duration?: number; delay?: number } = {}) {
  const reduced = prefersReducedMotion();
  return fade(node, { duration: reduced ? 0 : duration, delay: reduced ? 0 : delay, easing: springEase });
}

export function swapOut(node: HTMLElement, { duration = SWAP_OUT_MS }: { duration?: number } = {}) {
  node.style.position = 'absolute';
  node.style.inset = '0 0 auto';
  node.style.marginInline = 'auto';
  node.style.pointerEvents = 'none';
  return fade(node, { duration: prefersReducedMotion() ? 0 : duration });
}

import { fade, type TransitionConfig } from 'svelte/transition';
import { prefersReducedMotion } from './reduced-motion';

const REVEAL_MS = 460;
const SWAP_IN_MS = 300;
const SWAP_OUT_MS = 180;
const SETTLED_PX = 0.5;

export function springEase(t: number) {
  const k = 7.4;
  const end = 1 - (1 + k) * Math.exp(-k);
  return Math.min(1, (1 - (1 + k * t) * Math.exp(-k * t)) / end);
}

export function autoHeight() {
  return (node: HTMLElement) => {
    let height = 0;
    let motion: Animation | undefined;
    let from = 1;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.height;
      if (Math.abs(next - height) < SETTLED_PX) return;
      const progress = motion?.effect?.getComputedTiming().progress ?? 1;
      const previous = height * (1 + (from - 1) * (1 - progress));
      height = next;
      motion?.cancel();
      motion = undefined;
      if (!previous || !next || prefersReducedMotion()) return;
      from = previous / next;
      motion = node.animate(
        [{ transform: `scaleY(${from})` }, { transform: 'scaleY(1)' }],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    });
    observer.observe(node);
    return () => {
      motion?.cancel();
      observer.disconnect();
    };
  };
}

export function reveal(_node: HTMLElement, { duration = REVEAL_MS }: { duration?: number } = {}): TransitionConfig {
  return {
    duration: prefersReducedMotion() ? 0 : duration,
    easing: springEase,
    css: (t, u) => `transform: translateY(${-8 * u}px) scaleY(${1 - u * 0.04}); opacity: ${t}`,
  };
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

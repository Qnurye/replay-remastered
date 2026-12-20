import { fade, slide, type TransitionConfig } from 'svelte/transition';
import { createSpringRig, type SpringTuning } from './spring-rig';
import { prefersReducedMotion } from './reduced-motion';

export const HEIGHT_SPRING: SpringTuning = { dampingRatio: 1, response: 0.42 };

const REVEAL_MS = 460;
const SWAP_IN_MS = 300;
const SWAP_OUT_MS = 180;
const SETTLED_PX = 0.5;

export function springEase(t: number) {
  const k = 7.4;
  const end = 1 - (1 + k) * Math.exp(-k);
  return Math.min(1, (1 - (1 + k * t) * Math.exp(-k * t)) / end);
}

export function autoHeight(tuning: SpringTuning = HEIGHT_SPRING) {
  return (node: HTMLElement) => {
    let content = node.firstElementChild as HTMLElement | null;
    let resting = content?.getBoundingClientRect().height ?? 0;
    let animating = false;

    const release = () => {
      animating = false;
      node.style.removeProperty('height');
      node.style.removeProperty('overflow');
    };

    const rig = createSpringRig({ height: resting }, ({ height }) => {
      if (!animating) return;
      if (Math.abs(height - rig.target('height')) < SETTLED_PX) {
        release();
        return;
      }
      node.style.height = `${height.toFixed(2)}px`;
    });

    const measure = () => {
      const next = content?.getBoundingClientRect().height ?? 0;
      if (Math.abs(next - rig.target('height')) < SETTLED_PX) return;
      if (prefersReducedMotion() || !node.isConnected) {
        resting = next;
        rig.set('height', next);
        release();
        return;
      }
      if (!animating) {
        rig.set('height', resting);
        animating = true;
        node.style.overflow = 'clip';
        node.style.height = `${resting}px`;
      }
      resting = next;
      rig.to('height', next, tuning);
    };

    const observer = new ResizeObserver(measure);
    const watch = () => {
      const next = node.firstElementChild as HTMLElement | null;
      if (next === content && content) return;
      if (content) observer.unobserve(content);
      content = next;
      if (content) observer.observe(content);
    };
    if (content) observer.observe(content);
    const children = new MutationObserver(() => {
      watch();
      measure();
    });
    children.observe(node, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      children.disconnect();
      rig.destroy();
      release();
    };
  };
}

export function reveal(node: HTMLElement, { duration = REVEAL_MS }: { duration?: number } = {}): TransitionConfig {
  const base = slide(node, { duration: prefersReducedMotion() ? 0 : duration, easing: springEase });
  return {
    ...base,
    css: (t, u) => `${base.css?.(t, u) ?? ''}; opacity: ${Math.max(0, (t - 0.2) / 0.8).toFixed(3)}`,
  };
}

export function swapIn(node: HTMLElement, { duration = SWAP_IN_MS, delay = 60 }: { duration?: number; delay?: number } = {}) {
  const reduced = prefersReducedMotion();
  return fade(node, { duration: reduced ? 0 : duration, delay: reduced ? 0 : delay, easing: springEase });
}

export function swapOut(node: HTMLElement, { duration = SWAP_OUT_MS }: { duration?: number } = {}) {
  const parent = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
  if (parent) {
    const { offsetTop, offsetLeft, offsetWidth } = node;
    node.style.position = 'absolute';
    node.style.top = `${offsetTop}px`;
    node.style.left = `${offsetLeft}px`;
    node.style.width = `${offsetWidth}px`;
    node.style.margin = '0';
    node.style.pointerEvents = 'none';
  }
  return fade(node, { duration: prefersReducedMotion() ? 0 : duration });
}

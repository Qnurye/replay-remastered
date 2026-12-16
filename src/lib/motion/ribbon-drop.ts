import { prefersReducedMotion } from './transition';

export interface RibbonDropOptions {
  rank: number;
  total: number;
  hex?: string;
  delay?: number;
  disabled?: boolean;
}

export interface RibbonPulseEvent {
  index: number;
  total: number;
  hex?: string;
}

type PulseListener = (event: RibbonPulseEvent) => void;

let ribbonElement: HTMLElement | null = null;
const pulseListeners = new Set<PulseListener>();

export function registerRibbonTrack(node: HTMLElement) {
  ribbonElement = node;
  return () => {
    if (ribbonElement === node) ribbonElement = null;
  };
}

export function subscribeRibbonPulse(listener: PulseListener) {
  pulseListeners.add(listener);
  return () => {
    pulseListeners.delete(listener);
  };
}

export function triggerRibbonDrop(node: HTMLElement, options: RibbonDropOptions) {
  if (options.disabled || prefersReducedMotion() || typeof node.animate !== 'function') return;
  if (!ribbonElement || options.total <= 0) return;

  const ribbonRect = ribbonElement.getBoundingClientRect();
  const targetRect = node.getBoundingClientRect();
  if (!ribbonRect.width || !targetRect.width || !targetRect.height) return;

  const index = Math.max(0, Math.min(options.total - 1, options.rank - 1));
  const originX = ribbonRect.left + ((index + 0.5) / options.total) * ribbonRect.width;
  const originY = ribbonRect.top + ribbonRect.height / 2;
  const targetCenterX = targetRect.left + targetRect.width / 2;
  const targetCenterY = targetRect.top + targetRect.height / 2;

  const dx = originX - targetCenterX;
  const dy = originY - targetCenterY;
  const scaleX = Math.max(0.03, Math.min(0.14, 10 / targetRect.width));
  const scaleY = Math.max(0.02, Math.min(0.08, 6 / targetRect.height));

  for (const listener of pulseListeners) {
    listener({ index, total: options.total, hex: options.hex });
  }

  node.animate(
    [
      {
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
        opacity: 0.9,
        filter: 'brightness(1.3)',
      },
      {
        transform: `translate3d(${(dx * 0.12).toFixed(1)}px, ${(dy * 0.2).toFixed(1)}px, 0) scale(0.95, 0.97)`,
        opacity: 1,
        filter: 'brightness(1.06)',
        offset: 0.64,
      },
      {
        transform: 'translate3d(0, 0, 0) scale(1, 1)',
        opacity: 1,
        filter: 'brightness(1)',
      },
    ],
    {
      duration: 520,
      delay: options.delay ?? 0,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'backwards',
    },
  );
}

export function dropFromRibbon(node: HTMLElement, options: RibbonDropOptions) {
  let active = options;
  const frame = requestAnimationFrame(() => {
    triggerRibbonDrop(node, active);
  });

  return {
    update(next: RibbonDropOptions) {
      active = next;
    },
    destroy() {
      cancelAnimationFrame(frame);
    },
  };
}

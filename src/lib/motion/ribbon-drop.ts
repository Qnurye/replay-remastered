import { prefersReducedMotion } from './transition';

export interface RibbonDropOptions {
  rank: number;
  total: number;
  hex?: string;
  delay?: number;
  disabled?: boolean;
}

export interface HeroCoverOptions {
  key: string;
  artworkUrl: string;
  rank: number;
  total: number;
  hex?: string;
  disabled?: boolean;
}

export interface RibbonPulseEvent {
  index: number;
  total: number;
  hex?: string;
}

export interface OutgoingHeroSnapshot {
  key: string;
  artworkUrl: string;
  rank: number;
  total: number;
  hex?: string;
  rect: DOMRect;
}

type PulseListener = (event: RibbonPulseEvent) => void;

let ribbonElement: HTMLElement | null = null;
let activeHero: { node: HTMLElement; options: HeroCoverOptions } | null = null;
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

export function emitRibbonPulse(index: number, total: number, hex?: string) {
  for (const listener of pulseListeners) {
    listener({ index, total, hex });
  }
}

export function heroCover(node: HTMLElement, options: HeroCoverOptions) {
  let current = options;
  activeHero = { node, options: current };
  return {
    update(next: HeroCoverOptions) {
      current = next;
      if (activeHero?.node === node) activeHero = { node, options: current };
    },
    destroy() {
      if (activeHero?.node === node) activeHero = null;
    },
  };
}

export function captureOutgoingHero(): OutgoingHeroSnapshot | null {
  if (!activeHero || !activeHero.node.isConnected || activeHero.options.disabled) return null;
  const rect = activeHero.node.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    key: activeHero.options.key,
    artworkUrl: activeHero.options.artworkUrl,
    rank: activeHero.options.rank,
    total: activeHero.options.total,
    hex: activeHero.options.hex,
    rect,
  };
}

export function runCoverTransition(_outgoing: OutgoingHeroSnapshot | null): void {}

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
  const scaleX = Math.max(0.03, Math.min(0.12, 10 / targetRect.width));
  const scaleY = Math.max(0.02, Math.min(0.07, 6 / targetRect.height));

  emitRibbonPulse(index, options.total, options.hex);

  node.animate(
    [
      {
        transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`,
        opacity: 0.92,
        filter: 'brightness(1.25)',
      },
      {
        transform: `translate3d(${(dx * 0.12).toFixed(1)}px, ${(dy * 0.18).toFixed(1)}px, 0) scale(0.96, 0.98)`,
        opacity: 1,
        filter: 'brightness(1.05)',
        offset: 0.65,
      },
      {
        transform: 'translate3d(0, 0, 0) scale(1, 1)',
        opacity: 1,
        filter: 'brightness(1)',
      },
    ],
    {
      duration: 900,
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

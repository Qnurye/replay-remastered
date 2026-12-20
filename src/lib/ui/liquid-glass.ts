import type { GlassInstance, GlassOptions } from '@liquidglassjs/core';
import { prefersReducedMotion } from '../motion/reduced-motion';

export type LiquidGlassVariant = 'pill' | 'control' | 'sheet' | 'card';

export interface LiquidGlassActionOptions extends Partial<GlassOptions> {
  variant?: LiquidGlassVariant;
  optical?: boolean;
  disabled?: boolean;
}

const PRESETS: Record<LiquidGlassVariant, GlassOptions> = {
  pill: {
    radius: 999,
    depth: 12,
    dome: 10,
    strength: 12,
    edge: 0.85,
    glow: 0.28,
    chroma: 0.28,
    blur: 3,
    tint: 14,
    spec: 0.95,
    vibrancy: 0.2,
    mode: 'auto',
  },
  control: {
    radius: 999,
    depth: 14,
    dome: 12,
    strength: 14,
    edge: 0.9,
    glow: 0.3,
    chroma: 0.3,
    blur: 4,
    tint: 18,
    spec: 1,
    vibrancy: 0.22,
    mode: 'auto',
  },
  sheet: {
    radius: 26,
    depth: 22,
    dome: 16,
    strength: 18,
    edge: 0.82,
    glow: 0.24,
    chroma: 0.22,
    blur: 10,
    tint: 42,
    spec: 0.88,
    vibrancy: 0.18,
    mode: 'auto',
  },
  card: {
    radius: 18,
    depth: 16,
    dome: 12,
    strength: 14,
    edge: 0.84,
    glow: 0.24,
    chroma: 0.25,
    blur: 5,
    tint: 16,
    spec: 0.9,
    vibrancy: 0.18,
    mode: 'auto',
  },
};

function supportsBackdropUrl() {
  return typeof window !== 'undefined'
    && typeof ResizeObserver !== 'undefined'
    && typeof CSS !== 'undefined'
    && CSS.supports('backdrop-filter', 'url("#a")');
}

function allowOptics() {
  const { deviceMemory } = navigator as Navigator & { deviceMemory?: number };
  const lowMemoryTouch = deviceMemory !== undefined && deviceMemory <= 4
    && window.matchMedia('(pointer: coarse) and (max-width: 768px)').matches;
  return !lowMemoryTouch && !prefersReducedMotion()
    && !window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)').matches;
}

function deferOptics(node: HTMLElement, options: GlassOptions) {
  let cancelled = false;
  let idle: number | undefined;
  let layer: HTMLElement | undefined;
  let instance: GlassInstance | undefined;

  async function mount() {
    if (cancelled || !node.isConnected || node.closest('[inert]') || !allowOptics()) return;
    const modules = await Promise.all([
      import('@liquidglassjs/core'),
      import('@liquidglassjs/core/css'),
    ]).catch(() => null);
    if (!modules) return;
    const [{ isChromium, mountGlass }] = modules;
    if (cancelled || !node.isConnected || node.closest('[inert]') || !isChromium()) return;
    layer = document.createElement('span');
    layer.className = 'lg-optics';
    layer.setAttribute('aria-hidden', 'true');
    node.prepend(layer);
    instance = mountGlass(layer, options);
  }

  const timer = window.setTimeout(async () => {
    const slide = node.closest('.slide-frame');
    const entering = slide?.getAnimations().filter((animation) =>
      animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime),
    );
    if (entering?.length) await Promise.allSettled(entering.map((animation) => animation.finished));
    if (cancelled) return;
    if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(() => void mount());
    else void mount();
  }, 320);

  return () => {
    cancelled = true;
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
    instance?.dispose();
    layer?.remove();
  };
}

export function liquidGlass(node: HTMLElement, options: LiquidGlassActionOptions = {}) {
  let stopOptics: (() => void) | undefined;

  function setup({ variant = 'pill', disabled, optical, ...overrides }: LiquidGlassActionOptions) {
    if (disabled) return;
    node.classList.add('lg-surface', `lg-${variant}`);
    if (optical === true && supportsBackdropUrl() && allowOptics()) {
      stopOptics = deferOptics(node, { ...PRESETS[variant], ...overrides });
    }
  }

  function teardown() {
    stopOptics?.();
    stopOptics = undefined;
    if (!options.disabled) node.classList.remove('lg-surface', `lg-${options.variant ?? 'pill'}`);
  }

  setup(options);

  return {
    update(next: LiquidGlassActionOptions = {}) {
      const keys = Object.keys({ ...options, ...next }) as (keyof LiquidGlassActionOptions)[];
      if (keys.every((key) => next[key] === options[key])) return;
      teardown();
      options = next;
      setup(next);
    },
    destroy: teardown,
  };
}

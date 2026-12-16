import { mountGlass, type GlassInstance, type GlassOptions } from '@liquidglassjs/core';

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

function canMountGlass() {
  return typeof window !== 'undefined' && typeof ResizeObserver !== 'undefined';
}

function stripInjectedChrome(node: HTMLElement) {
  for (const selector of [':scope > .ps-glass__surface', ':scope > .ps-glass__tint', ':scope > .ps-glass__rim']) {
    node.querySelectorAll(selector).forEach((el) => el.remove());
  }
  node.classList.remove('ps-glass', 'lg-surface');
  delete node.dataset.glass;
  delete node.dataset.render;
}

export function liquidGlass(node: HTMLElement, options: LiquidGlassActionOptions = {}) {
  let instance: GlassInstance | null = null;

  function setup(next: LiquidGlassActionOptions) {
    teardown();
    if (next.disabled || !canMountGlass()) return;
    const { variant = 'pill', disabled: _disabled, ...overrides } = next;
    const preset = PRESETS[variant];
    node.classList.add('lg-surface', `lg-${variant}`);
    instance = mountGlass(node, { ...preset, ...overrides });
  }

  function teardown() {
    if (instance) {
      instance.dispose();
      instance = null;
    }
    stripInjectedChrome(node);
    node.classList.remove('lg-pill', 'lg-control', 'lg-sheet', 'lg-card');
  }

  setup(options);

  return {
    update(next: LiquidGlassActionOptions = {}) {
      if (Boolean(next.disabled) !== Boolean(options.disabled) || next.variant !== options.variant) {
        options = next;
        setup(next);
      }
    },
    destroy() {
      teardown();
    },
  };
}

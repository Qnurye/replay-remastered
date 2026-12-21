import type { GlassInstance, GlassOptions } from '@liquidglassjs/core';
import { prefersReducedMotion } from '../motion/reduced-motion';
import { createBackdropSampler, type BackdropKind, type GlassBackdrop } from './glass-backdrop';
import {
  RESTING_LIGHT,
  ambientLuma,
  computeCornerLighting,
  createEmitterSampler,
  easeLighting,
  lightingVars,
  sampleRimLighting,
  type CornerLighting,
} from './glass-lighting';

export type LiquidGlassVariant = 'pill' | 'control' | 'sheet' | 'card';

export interface LiquidGlassActionOptions extends Partial<GlassOptions> {
  variant?: LiquidGlassVariant;
  backdrop?: BackdropKind;
  optical?: boolean;
  disabled?: boolean;
  onRim?: (light: Uint8Array) => void;
}

const PRESETS: Record<LiquidGlassVariant, GlassOptions> = {
  pill: {
    radius: 999,
    depth: 12,
    dome: 10,
    strength: 12,
    edge: 0.82,
    glow: 0.22,
    chroma: 0.18,
    blur: 3,
    tint: 16,
    spec: 0.9,
    vibrancy: 0.16,
    mode: 'auto',
  },
  control: {
    radius: 999,
    depth: 14,
    dome: 12,
    strength: 14,
    edge: 0.86,
    glow: 0.24,
    chroma: 0.2,
    blur: 4,
    tint: 20,
    spec: 0.94,
    vibrancy: 0.18,
    mode: 'auto',
  },
  sheet: {
    radius: 28,
    depth: 20,
    dome: 14,
    strength: 16,
    edge: 0.8,
    glow: 0.18,
    chroma: 0.14,
    blur: 10,
    tint: 44,
    spec: 0.84,
    vibrancy: 0.14,
    mode: 'auto',
  },
  card: {
    radius: 20,
    depth: 16,
    dome: 12,
    strength: 14,
    edge: 0.82,
    glow: 0.2,
    chroma: 0.18,
    blur: 4,
    tint: 18,
    spec: 0.88,
    vibrancy: 0.16,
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

interface LitSurface {
  current: CornerLighting;
  target: CornerLighting;
  kind: BackdropKind;
  backdrop?: GlassBackdrop;
  visible: boolean;
  onRim?: LiquidGlassActionOptions['onRim'];
  rim?: Uint8Array;
}

const SAMPLE_INTERVAL_MS = 48;
const LIGHT_EASE = 0.3;
const LIGHT_TRIGGERS = ['style', 'class', 'src', 'hidden', 'data-surface', 'data-glass-emitter', 'data-artwork-color'];
const LIGHT_VAR_NAMES = lightingVars(RESTING_LIGHT).map(([name]) => name);
const surfaces = new Map<HTMLElement, LitSurface>();
let lightFrame = 0;
let lightStale = false;
let slideMotions = 0;
let lastSample = -Infinity;

function lightingAllowed() {
  return !prefersReducedMotion()
    && !window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)').matches;
}

function writeLighting(node: HTMLElement, lighting: CornerLighting) {
  for (const [name, value] of lightingVars(lighting)) {
    if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
  }
}

function clearLighting(node: HTMLElement) {
  for (const name of LIGHT_VAR_NAMES) node.style.removeProperty(name);
}

function requestLighting(resample: boolean) {
  lightStale ||= resample;
  if (!lightFrame) lightFrame = requestAnimationFrame(paintLighting);
}

export function prioritizeFloatingGlass() {
  if (!slideMotions) lastSample = performance.now();
  slideMotions++;
  if (surfaces.size) requestLighting(true);
  return () => {
    slideMotions--;
    if (!slideMotions && surfaces.size) requestLighting(true);
  };
}

function sceneBackdrop(node: HTMLElement): GlassBackdrop | undefined {
  const tone = node.closest<HTMLElement>('[data-surface]')?.dataset.surface;
  if (tone === 'dark' || tone === 'light') return { tone, mixed: false };
}

function resampleLighting() {
  const sample = !slideMotions && lightingAllowed() ? createEmitterSampler() : null;
  const backdrop = createBackdropSampler();
  for (const [node, surface] of surfaces) {
    if (!surface.visible || !node.isConnected) continue;
    if (slideMotions && surface.kind !== 'floating') {
      if (surface.kind === 'surface') surface.backdrop = sceneBackdrop(node);
      continue;
    }
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const ambient = ambientLuma(node);
    surface.backdrop = backdrop(node, box, surface.kind, ambient, surface.backdrop?.tone);
    if (slideMotions) continue;
    if (!sample || !node.matches('.lg-surface, .cover-glass')) {
      surface.target = RESTING_LIGHT;
      continue;
    }
    const emitters = sample(node, box);
    surface.target = computeCornerLighting(box, emitters, ambient);
    if (surface.onRim) {
      const next = sampleRimLighting(box, emitters, ambient);
      const previous = surface.rim;
      if (!previous || next.some((value, i) => previous[i] !== value)) {
        surface.rim = next;
        surface.onRim(next);
      }
    }
  }
}

function paintLighting(now: number) {
  lightFrame = 0;
  let pending = false;
  if (lightStale || slideMotions) {
    if (now - lastSample >= SAMPLE_INTERVAL_MS) {
      lightStale = false;
      lastSample = now;
      resampleLighting();
    } else {
      pending = true;
    }
  }
  for (const [node, surface] of surfaces) {
    const backdrop = surface.backdrop;
    if (backdrop) {
      if (node.dataset.glassTone !== backdrop.tone) node.dataset.glassTone = backdrop.tone;
      node.toggleAttribute('data-glass-mixed', backdrop.mixed);
    }
    if (surface.current === surface.target || (slideMotions && surface.kind !== 'floating')) continue;
    if (surface.target === RESTING_LIGHT) {
      clearLighting(node);
      surface.current = RESTING_LIGHT;
      continue;
    }
    surface.current = easeLighting(surface.current, surface.target, LIGHT_EASE);
    writeLighting(node, surface.current);
    pending ||= surface.current !== surface.target;
  }
  if (pending || slideMotions) lightFrame = requestAnimationFrame(paintLighting);
}

function restoreLighting(records: MutationRecord[]) {
  let resample = false;
  for (const record of records) {
    const surface = record.target instanceof HTMLElement ? surfaces.get(record.target) : undefined;
    if (!surface || record.attributeName !== 'style') {
      resample = true;
      continue;
    }
    const node = record.target as HTMLElement;
    if (surface.current !== RESTING_LIGHT && !node.style.getPropertyValue('--lg-tl')) writeLighting(node, surface.current);
  }
  if (resample) requestLighting(true);
}

function assembleField() {
  const refresh = () => requestLighting(true);
  const listen = { capture: true, passive: true } as const;
  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const surface = surfaces.get(entry.target as HTMLElement);
      if (surface) surface.visible = entry.isIntersecting;
    }
    refresh();
  });
  const sizes = new ResizeObserver(refresh);
  const mutations = new MutationObserver(restoreLighting);
  mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: LIGHT_TRIGGERS });
  const queries = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)']
    .map((query) => window.matchMedia(query));
  const events = ['scroll', 'transitionend', 'animationend'] as const;
  for (const name of events) window.addEventListener(name, refresh, listen);
  document.addEventListener('load', refresh, listen);
  window.addEventListener('resize', refresh, { passive: true });
  for (const query of queries) query.addEventListener('change', refresh);
  return {
    observe(node: HTMLElement) {
      visibility.observe(node);
      sizes.observe(node);
    },
    unobserve(node: HTMLElement) {
      visibility.unobserve(node);
      sizes.unobserve(node);
    },
    dismantle() {
      visibility.disconnect();
      sizes.disconnect();
      mutations.disconnect();
      for (const name of events) window.removeEventListener(name, refresh, listen);
      document.removeEventListener('load', refresh, listen);
      window.removeEventListener('resize', refresh);
      for (const query of queries) query.removeEventListener('change', refresh);
      cancelAnimationFrame(lightFrame);
      lightFrame = 0;
    },
  };
}

let field: ReturnType<typeof assembleField> | undefined;

export function glassLighting(node: HTMLElement, kind: BackdropKind = 'surface', onRim?: LiquidGlassActionOptions['onRim']) {
  if (
    typeof window === 'undefined'
    || typeof IntersectionObserver === 'undefined'
    || typeof ResizeObserver === 'undefined'
    || typeof MutationObserver === 'undefined'
    || surfaces.has(node)
  ) {
    return () => {};
  }
  field ??= assembleField();
  const backdrop = sceneBackdrop(node);
  if (backdrop) node.dataset.glassTone = backdrop.tone;
  surfaces.set(node, { current: RESTING_LIGHT, target: RESTING_LIGHT, visible: true, kind, onRim, backdrop });
  field.observe(node);
  requestLighting(true);
  return () => {
    if (!surfaces.delete(node)) return;
    field?.unobserve(node);
    clearLighting(node);
    delete node.dataset.glassTone;
    delete node.dataset.glassMixed;
    if (surfaces.size) return;
    field?.dismantle();
    field = undefined;
  };
}

export function liquidGlass(node: HTMLElement, options: LiquidGlassActionOptions = {}) {
  let stopOptics: (() => void) | undefined;
  let stopLighting: (() => void) | undefined;

  function setup({ variant = 'pill', backdrop, disabled, optical, onRim, ...overrides }: LiquidGlassActionOptions) {
    if (disabled) return;
    node.classList.add('lg-surface', `lg-${variant}`);
    stopLighting = glassLighting(node, backdrop, onRim);
    if (optical === true && supportsBackdropUrl() && allowOptics()) {
      stopOptics = deferOptics(node, { ...PRESETS[variant], ...overrides });
    }
  }

  function teardown() {
    stopOptics?.();
    stopOptics = undefined;
    stopLighting?.();
    stopLighting = undefined;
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

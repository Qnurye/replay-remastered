import { prefersReducedMotion } from '../motion/reduced-motion';
import { createBackdropSampler, declaredTone, sceneTone, type BackdropKind, type GlassBackdrop } from './glass-backdrop';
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

type RimListener = (light: Uint8Array) => void;

export interface LiquidGlassActionOptions {
  variant?: LiquidGlassVariant;
  backdrop?: BackdropKind;
  disabled?: boolean;
  onRim?: RimListener;
}

interface LitSurface {
  kind: BackdropKind;
  current: CornerLighting;
  target: CornerLighting;
  backdrop: GlassBackdrop;
  visible: boolean;
  onRim?: RimListener;
  rim?: Uint8Array;
}

const SETTLE_MS = 140;
const LIGHT_EASE = 0.3;
const GLOWING = '.lg-surface, .cover-glass';
const PAINT_ONLY = new Set(['color', 'background-color', 'box-shadow']);
const LIGHT_KEYS = Object.keys(RESTING_LIGHT) as (keyof CornerLighting)[];
const LIGHT_VAR_NAMES = lightingVars(RESTING_LIGHT).map(([name]) => name);
const surfaces = new Map<HTMLElement, LitSurface>();
let field: ReturnType<typeof assembleField> | undefined;
let settleTimer: ReturnType<typeof setTimeout> | undefined;
let paintFrame = 0;
let motions = 0;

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

function showBackdrop(node: HTMLElement, { tone, mixed, shadowOpacity }: GlassBackdrop) {
  const override = tone && tone !== sceneTone(node) ? tone : undefined;
  if (node.dataset.glassTone !== override) {
    if (override) node.dataset.glassTone = override;
    else delete node.dataset.glassTone;
  }
  node.toggleAttribute('data-glass-mixed', mixed);
  const shadow = shadowOpacity?.toFixed(3) ?? '';
  if (node.style.getPropertyValue('--glass-shadow-opacity') !== shadow) {
    node.style.setProperty('--glass-shadow-opacity', shadow);
  }
}

function followScene() {
  for (const [node, surface] of surfaces) {
    if (surface.kind !== 'floating' || !surface.backdrop.tone) continue;
    surface.backdrop = { mixed: surface.backdrop.mixed };
    showBackdrop(node, surface.backdrop);
  }
}

function seedBackdrop(node: HTMLElement, kind: BackdropKind): GlassBackdrop {
  if (kind !== 'artwork') return { mixed: false };
  return { tone: declaredTone(node.parentElement?.querySelector('img')), mixed: true };
}

function requestSettle() {
  clearTimeout(settleTimer);
  settleTimer = motions || !surfaces.size || document.visibilityState === 'hidden' ? undefined : setTimeout(settle, SETTLE_MS);
}

function requestPaint() {
  if (!paintFrame && !motions && surfaces.size && document.visibilityState !== 'hidden') paintFrame = requestAnimationFrame(paint);
}

function pauseLighting() {
  clearTimeout(settleTimer);
  cancelAnimationFrame(paintFrame);
  settleTimer = undefined;
  paintFrame = 0;
}

function visibilityChanged() {
  if (document.visibilityState === 'hidden') pauseLighting();
  else requestSettle();
}

function settle() {
  settleTimer = undefined;
  if (document.visibilityState === 'hidden') return;
  const light = lightingAllowed() ? createEmitterSampler() : null;
  const backdrop = createBackdropSampler();
  for (const [node, surface] of surfaces) {
    if (!surface.visible || !node.isConnected) continue;
    const glows = !!surface.onRim || node.matches(GLOWING);
    if (surface.kind === 'surface' && !glows) continue;
    const box = node.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    if (surface.kind !== 'surface') surface.backdrop = backdrop(node, box, surface.kind);
    if (!glows || !light) {
      surface.target = RESTING_LIGHT;
      continue;
    }
    const ambient = ambientLuma(node);
    const emitters = light(node, box);
    const target = computeCornerLighting(box, emitters, ambient);
    if (LIGHT_KEYS.some((key) => target[key] !== surface.target[key])) surface.target = target;
    if (!surface.onRim) continue;
    const rim = sampleRimLighting(box, emitters, ambient);
    const previous = surface.rim;
    if (previous && rim.every((value, i) => previous[i] === value)) continue;
    surface.rim = rim;
    surface.onRim(rim);
  }
  for (const [node, surface] of surfaces) {
    if (surface.kind !== 'surface') showBackdrop(node, surface.backdrop);
  }
  requestPaint();
}

function paint() {
  paintFrame = 0;
  let pending = false;
  for (const [node, surface] of surfaces) {
    if (surface.current === surface.target) continue;
    surface.current = easeLighting(surface.current, surface.target, LIGHT_EASE);
    if (surface.current === RESTING_LIGHT) clearLighting(node);
    else writeLighting(node, surface.current);
    pending ||= surface.current !== surface.target;
  }
  if (pending) requestPaint();
}

function restoreLighting(records: MutationRecord[]) {
  for (const { target } of records) {
    const node = target as HTMLElement;
    const surface = surfaces.get(node);
    if (surface && surface.current !== RESTING_LIGHT && !node.style.getPropertyValue(LIGHT_VAR_NAMES[0])) {
      writeLighting(node, surface.current);
    }
  }
}

function sceneChanged(records: MutationRecord[]) {
  if (records.some((record) => record.attributeName === 'data-surface')) followScene();
  requestSettle();
}

function moved(event: Event) {
  const { propertyName, pseudoElement } = event as Partial<TransitionEvent>;
  if (pseudoElement || (propertyName && PAINT_ONLY.has(propertyName))) return;
  const source = event.target as Document | Element;
  if (source === document || ('closest' in source && source.closest('[data-surface]'))) requestSettle();
}

function assembleField() {
  const listen = { capture: true, passive: true } as const;
  const visibility = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const surface = surfaces.get(entry.target as HTMLElement);
      if (surface) surface.visible = entry.isIntersecting;
    }
    requestSettle();
  });
  const sizes = new ResizeObserver(requestSettle);
  const styles = new MutationObserver(restoreLighting);
  const scenes = new MutationObserver(sceneChanged);
  const queries = ['(prefers-reduced-motion: reduce)', '(prefers-reduced-transparency: reduce)', '(prefers-contrast: more)']
    .map((query) => window.matchMedia(query));
  const events = ['scroll', 'load', 'transitionend', 'animationend'] as const;
  for (const name of events) window.addEventListener(name, moved, listen);
  document.addEventListener('visibilitychange', visibilityChanged);
  window.addEventListener('resize', requestSettle, { passive: true });
  for (const query of queries) query.addEventListener('change', requestSettle);
  return {
    observe(node: HTMLElement) {
      visibility.observe(node);
      sizes.observe(node);
      styles.observe(node, { attributes: true, attributeFilter: ['style'] });
      const scene = node.closest('[data-surface]');
      if (scene) scenes.observe(scene, { attributes: true, attributeFilter: ['data-surface', 'style'] });
    },
    unobserve(node: HTMLElement) {
      visibility.unobserve(node);
      sizes.unobserve(node);
    },
    dismantle() {
      visibility.disconnect();
      sizes.disconnect();
      styles.disconnect();
      scenes.disconnect();
      for (const name of events) window.removeEventListener(name, moved, listen);
      document.removeEventListener('visibilitychange', visibilityChanged);
      window.removeEventListener('resize', requestSettle);
      for (const query of queries) query.removeEventListener('change', requestSettle);
      pauseLighting();
    },
  };
}

function register(node: HTMLElement, kind: BackdropKind, onRim?: RimListener) {
  if (
    typeof window === 'undefined'
    || typeof IntersectionObserver === 'undefined'
    || typeof ResizeObserver === 'undefined'
    || typeof MutationObserver === 'undefined'
    || surfaces.has(node)
  ) {
    return;
  }
  field ??= assembleField();
  const surface: LitSurface = {
    kind,
    onRim,
    current: RESTING_LIGHT,
    target: RESTING_LIGHT,
    backdrop: seedBackdrop(node, kind),
    visible: true,
  };
  surfaces.set(node, surface);
  if (kind === 'artwork') showBackdrop(node, surface.backdrop);
  field.observe(node);
  requestSettle();
  return {
    retune(nextKind: BackdropKind, nextRim?: RimListener) {
      if (surface.kind === nextKind && surface.onRim === nextRim) return;
      if (surface.onRim !== nextRim) {
        surface.onRim = nextRim;
        surface.rim = undefined;
      }
      if (surface.kind !== nextKind) {
        surface.kind = nextKind;
        surface.backdrop = seedBackdrop(node, nextKind);
        showBackdrop(node, surface.backdrop);
      }
      requestSettle();
    },
    release() {
      if (surfaces.get(node) !== surface) return;
      surfaces.delete(node);
      field?.unobserve(node);
      clearLighting(node);
      node.style.removeProperty('--glass-shadow-opacity');
      delete node.dataset.glassTone;
      node.removeAttribute('data-glass-mixed');
      if (surfaces.size) return;
      field?.dismantle();
      field = undefined;
    },
  };
}

export function prioritizeFloatingGlass() {
  let held = true;
  motions++;
  pauseLighting();
  followScene();
  return () => {
    if (!held) return;
    held = false;
    motions--;
    if (motions) return;
    requestSettle();
  };
}

export function glassLighting(node: HTMLElement, kind: BackdropKind = 'surface', onRim?: RimListener) {
  return register(node, kind, onRim)?.release ?? (() => {});
}

export function liquidGlass(node: HTMLElement, options: LiquidGlassActionOptions = {}) {
  let variant: LiquidGlassVariant | undefined;
  let lighting: ReturnType<typeof register>;

  function apply({ variant: wanted = 'pill', backdrop = 'surface', disabled, onRim }: LiquidGlassActionOptions) {
    const next = disabled ? undefined : wanted;
    if (next !== variant) {
      if (variant) node.classList.remove(`lg-${variant}`);
      if (next) node.classList.add('lg-surface', `lg-${next}`);
      else node.classList.remove('lg-surface');
      variant = next;
    }
    if (!next) {
      lighting?.release();
      lighting = undefined;
    } else if (lighting) {
      lighting.retune(backdrop, onRim);
    } else {
      lighting = register(node, backdrop, onRim);
    }
  }

  apply(options);

  return {
    update(next: LiquidGlassActionOptions = {}) {
      apply(next);
    },
    destroy() {
      apply({ disabled: true });
    },
  };
}

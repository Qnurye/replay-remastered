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
  onLanding?: (state: 'pending' | 'landed') => void;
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
const heroNodes = new Map<HTMLElement, HeroCoverOptions>();
let lastMountedNode: HTMLElement | null = null;
let outgoingNode: HTMLElement | null = null;
const activeClones = new Set<() => void>();
const drawDuration = 740;
const drawEasing = 'cubic-bezier(0.16, 1, 0.3, 1)';
const pulseListeners = new Set<PulseListener>();

export function registerRibbonTrack(node: HTMLElement) {
  ribbonElement = node;
  return () => {
    if (ribbonElement !== node) return;
    ribbonElement = null;
    cancelActiveClones();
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
  heroNodes.set(node, options);
  lastMountedNode = node;
  return {
    update(next: HeroCoverOptions) {
      heroNodes.set(node, next);
    },
    destroy() {
      heroNodes.delete(node);
      if (lastMountedNode === node) lastMountedNode = null;
      if (outgoingNode === node) outgoingNode = null;
    },
  };
}

function newestHero(exclude: HTMLElement | null) {
  function eligible(node: HTMLElement) {
    return node !== exclude && node.isConnected && !heroNodes.get(node)?.disabled && !node.closest('[inert]');
  }

  const node = lastMountedNode && eligible(lastMountedNode)
    ? lastMountedNode
    : [...heroNodes.keys()].reverse().find(eligible);
  if (!node) return null;
  const options = heroNodes.get(node);
  return options ? { node, options } : null;
}

export function captureOutgoingHero(): OutgoingHeroSnapshot | null {
  const hero = newestHero(null);
  outgoingNode = hero?.node ?? null;
  if (!hero) return null;
  const rect = hero.node.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const { key, artworkUrl, rank, total, hex } = hero.options;
  return { key, artworkUrl, rank, total, hex, rect };
}

function landingRect(node: HTMLElement) {
  const rect = node.getBoundingClientRect();
  const frame = node.closest('.slide-frame');
  if (!frame?.parentElement) return rect;
  const shift = frame.getBoundingClientRect().left - frame.parentElement.getBoundingClientRect().left;
  return new DOMRect(rect.left - shift, rect.top, rect.width, rect.height);
}

function ribbonOrigin({ rank, total, hex }: RibbonDropOptions, rect: DOMRect) {
  if (!ribbonElement || total <= 0 || !rect.width || !rect.height) return null;
  const track = ribbonElement.getBoundingClientRect();
  if (!track.width) return null;
  const index = Math.max(0, Math.min(total - 1, rank - 1));
  return {
    dx: track.left + ((index + 0.5) / total) * track.width - (rect.left + rect.width / 2),
    dy: track.top + track.height / 2 - (rect.top + rect.height / 2),
    pulse: () => emitRibbonPulse(index, total, hex),
  };
}

function cancelActiveClones() {
  for (const cancel of activeClones) cancel();
}

function floatingCover(rect: DOMRect, { artworkUrl, hex }: Pick<HeroCoverOptions, 'artworkUrl' | 'hex'>) {
  const clone = document.createElement('div');
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('data-ribbon-flight', '');
  Object.assign(clone.style, {
    position: 'fixed',
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    zIndex: '35',
    pointerEvents: 'none',
    overflow: 'hidden',
    borderRadius: '3px',
    willChange: 'transform, opacity',
    boxShadow: '0 22px 48px -18px rgba(0, 0, 0, 0.55)',
    background: hex ?? '#181614',
  });
  const image = document.createElement('img');
  image.alt = '';
  if (artworkUrl) image.src = artworkUrl;
  Object.assign(image.style, { width: '100%', height: '100%', objectFit: 'cover', display: 'block' });
  clone.append(image);
  document.body.append(clone);
  return clone;
}

function landingSignal(node: HTMLElement) {
  heroNodes.get(node)?.onLanding?.('pending');
  let settled = false;
  return () => {
    if (settled) return;
    settled = true;
    heroNodes.get(node)?.onLanding?.('landed');
  };
}

function animateCover(
  clone: HTMLElement,
  nodes: (HTMLElement | null)[],
  frames: Keyframe[],
  timing: KeyframeAnimationOptions,
  onFinish?: () => void,
  onRestore?: () => void,
) {
  const animation = clone.animate(frames, { fill: 'forwards', ...timing });
  const visibility = new Map<HTMLElement, string>();
  for (const node of nodes) {
    if (!node) continue;
    visibility.set(node, node.style.visibility);
    node.style.visibility = 'hidden';
  }

  function cleanup() {
    activeClones.delete(cancel);
    animation.onfinish = null;
    animation.oncancel = null;
    clone.remove();
    for (const [node, value] of visibility) node.style.visibility = value;
    onRestore?.();
  }

  function cancel() {
    cleanup();
    animation.cancel();
  }

  activeClones.add(cancel);
  animation.oncancel = cleanup;
  animation.onfinish = () => {
    cleanup();
    onFinish?.();
  };
}

function glideFrames(from: DOMRect, to: DOMRect): Keyframe[] {
  const dx = to.left - from.left + (to.width - from.width) / 2;
  const dy = to.top - from.top + (to.height - from.height) / 2;
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  const sxMid = 1 + (sx - 1) * 0.32;
  const syMid = 1 + (sy - 1) * 0.32;
  return [
    {
      offset: 0,
      transform: 'translate3d(0, 0, 0) scale(1, 1)',
    },
    {
      offset: 0.35,
      transform: `translate3d(${dx * 0.32}px, ${dy * 0.32 - 14}px, 0) scale(${sxMid * 1.07}, ${syMid * 1.07})`,
    },
    {
      offset: 1,
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
    },
  ];
}

function returnFrames(dx: number, dy: number): Keyframe[] {
  return [
    {
      offset: 0,
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity: 1,
    },
    {
      offset: 0.2,
      transform: 'translate3d(0, -10px, 0) scale(1.03)',
      opacity: 1,
    },
    {
      offset: 1,
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.04, 0.03)`,
      opacity: 0,
    },
  ];
}

function drawFrames(dx: number, dy: number): Keyframe[] {
  return [
    {
      offset: 0,
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.04, 0.025) rotate(0deg)`,
      opacity: 0.95,
    },
    {
      offset: 0.26,
      transform: `translate3d(${dx * 0.65}px, ${dy * 0.72}px, 0) scale(0.36, 0.36) rotate(-2.5deg)`,
      opacity: 1,
    },
    {
      offset: 0.72,
      transform: `translate3d(${dx * 0.06}px, ${dy * 0.08}px, 0) scale(1.02, 1.02) rotate(0.4deg)`,
      opacity: 1,
    },
    {
      offset: 1,
      transform: 'translate3d(0, 0, 0) scale(1, 1) rotate(0deg)',
      opacity: 1,
    },
  ];
}

export function runCoverTransition(outgoing: OutgoingHeroSnapshot | null): void {
  cancelActiveClones();
  if (typeof document === 'undefined' || prefersReducedMotion() || typeof document.body.animate !== 'function') return;

  const incoming = newestHero(outgoingNode);
  const target = incoming && landingRect(incoming.node);
  if (outgoing && incoming && target?.width && target.height && outgoing.key === incoming.options.key) {
    animateCover(
      floatingCover(outgoing.rect, outgoing),
      [outgoingNode, incoming.node],
      glideFrames(outgoing.rect, target),
      { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      undefined,
      landingSignal(incoming.node),
    );
    return;
  }

  if (outgoing) {
    const origin = ribbonOrigin(outgoing, outgoing.rect);
    if (origin) {
      animateCover(
        floatingCover(outgoing.rect, outgoing),
        [outgoingNode],
        returnFrames(origin.dx, origin.dy),
        { duration: 460, easing: 'cubic-bezier(0.32, 0, 0.2, 1)' },
        origin.pulse,
      );
    }
  }

  if (!incoming || !target) return;
  const { node, options } = incoming;
  const origin = ribbonOrigin(options, target);
  if (!origin) return;

  const visibility = node.style.visibility;
  node.style.visibility = 'hidden';
  const landed = landingSignal(node);
  const timer = setTimeout(() => {
    release();
    const current = heroNodes.get(node);
    if (!node.isConnected || !current || current.disabled || current.key !== options.key || prefersReducedMotion()) {
      landed();
      return;
    }
    origin.pulse();
    animateCover(
      floatingCover(target, options),
      [node],
      drawFrames(origin.dx, origin.dy),
      { duration: drawDuration, easing: drawEasing },
      undefined,
      landed,
    );
  }, outgoing ? 120 : 60);

  function release() {
    clearTimeout(timer);
    activeClones.delete(cancelDraw);
    node.style.visibility = visibility;
  }

  function cancelDraw() {
    release();
    landed();
  }

  activeClones.add(cancelDraw);
}

export interface RibbonCloneDropOptions extends RibbonDropOptions {
  artworkUrl: string;
  clipPath?: string;
}

export function triggerRibbonCloneDrop(node: HTMLElement, options: RibbonCloneDropOptions) {
  if (options.disabled || typeof document === 'undefined' || prefersReducedMotion() || typeof document.body.animate !== 'function') {
    return () => {};
  }
  const target = landingRect(node);
  const origin = ribbonOrigin(options, target);
  if (!origin) return () => {};

  const visibility = node.style.visibility;
  node.style.visibility = 'hidden';
  let cancelAnimation: (() => void) | null = null;

  const timer = setTimeout(() => {
    activeClones.delete(cancelAll);
    if (!node.isConnected || prefersReducedMotion()) {
      node.style.visibility = visibility;
      return;
    }
    const freshTarget = landingRect(node);
    const freshOrigin = ribbonOrigin(options, freshTarget);
    if (!freshOrigin) {
      node.style.visibility = visibility;
      return;
    }
    freshOrigin.pulse();
    node.style.visibility = visibility;
    const clone = floatingCover(freshTarget, options);
    if (options.clipPath) clone.style.clipPath = options.clipPath;
    animateCover(
      clone,
      [node],
      drawFrames(freshOrigin.dx, freshOrigin.dy),
      { duration: drawDuration, easing: drawEasing },
    );
    cancelAnimation = () => {
      clone.remove();
      node.style.visibility = visibility;
    };
  }, options.delay ?? 0);

  function cancelAll() {
    clearTimeout(timer);
    activeClones.delete(cancelAll);
    if (cancelAnimation) cancelAnimation();
    else node.style.visibility = visibility;
  }

  activeClones.add(cancelAll);
  return cancelAll;
}

export function triggerRibbonDrop(node: HTMLElement, options: RibbonDropOptions) {
  if (options.disabled || prefersReducedMotion() || typeof node.animate !== 'function') return;
  const origin = ribbonOrigin(options, landingRect(node));
  if (!origin) return;
  origin.pulse();
  node.animate(drawFrames(origin.dx, origin.dy), {
    duration: drawDuration,
    delay: options.delay ?? 0,
    easing: drawEasing,
    fill: 'backwards',
  });
}

export function dropFromRibbon(node: HTMLElement, options: RibbonDropOptions) {
  let active = options;
  const frame = requestAnimationFrame(() => {
    if (!heroNodes.has(node)) triggerRibbonDrop(node, active);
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

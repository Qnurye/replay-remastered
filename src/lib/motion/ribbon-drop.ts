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
  node: HTMLElement;
  key: string;
  artworkUrl: string;
  rank: number;
  total: number;
  hex?: string;
  rect: DOMRect;
  opacity: number;
}

type PulseListener = (event: RibbonPulseEvent) => void;
type Artwork = Pick<HeroCoverOptions, 'artworkUrl' | 'hex'>;

interface Sighting {
  rect: DOMRect;
  opacity: number;
}

interface Flight {
  clone: HTMLElement | null;
  homing: boolean;
  stop: () => void;
}

let ribbonElement: HTMLElement | null = null;
const heroNodes = new Map<HTMLElement, HeroCoverOptions>();
let lastMountedNode: HTMLElement | null = null;
const flights = new Set<Flight>();
const holders = new Map<HTMLElement, Flight>();
const concealed = new Map<HTMLElement, string>();
const drawDuration = 740;
const drawEasing = 'cubic-bezier(0.16, 1, 0.3, 1)';
const pulseListeners = new Set<PulseListener>();

export function registerRibbonTrack(node: HTMLElement) {
  ribbonElement = node;
  return () => {
    if (ribbonElement !== node) return;
    ribbonElement = null;
    settleFlights();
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
      holders.delete(node);
      concealed.delete(node);
      if (lastMountedNode === node) lastMountedNode = null;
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

function opacityOf(element: Element | null | undefined) {
  return element ? Number(getComputedStyle(element).opacity) : 1;
}

export function captureOutgoingHero(): OutgoingHeroSnapshot | null {
  const hero = newestHero(null);
  if (!hero) return null;
  const rect = hero.node.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const { key, artworkUrl, rank, total, hex } = hero.options;
  return { node: hero.node, key, artworkUrl, rank, total, hex, rect, opacity: opacityOf(hero.node.closest('.slide-frame')) };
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

function canAnimate() {
  return typeof document !== 'undefined' && !prefersReducedMotion() && typeof document.body.animate === 'function';
}

function conceal(node: HTMLElement, flight: Flight) {
  if (!concealed.has(node)) concealed.set(node, node.style.visibility);
  node.style.visibility = 'hidden';
  holders.set(node, flight);
}

function reveal(node: HTMLElement) {
  holders.delete(node);
  const visibility = concealed.get(node);
  if (visibility === undefined) return;
  concealed.delete(node);
  node.style.visibility = visibility;
}

function revealHeld(flight: Flight) {
  for (const [node, holder] of holders) if (holder === flight) reveal(node);
}

function keepHidden(flight: Flight) {
  for (const [node, holder] of holders) if (holder === flight) holders.delete(node);
}

function settleFlights() {
  for (const flight of [...flights]) flight.stop();
  for (const node of [...concealed.keys()]) reveal(node);
}

function seen(clone: HTMLElement): Sighting {
  return { rect: clone.getBoundingClientRect(), opacity: opacityOf(clone) };
}

export function carryCoverWithFrame() {
  if (!holders.size) return;
  const hero = newestHero(null);
  if (!hero) return;
  const { node } = hero;
  const flight = holders.get(node);
  if (!flight || flight.homing) return;
  const from = flight.clone && seen(flight.clone);
  const to = node.getBoundingClientRect();
  flight.stop();
  reveal(node);
  if (!to.width || !to.height || !canAnimate()) return;
  if (!from) {
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: drawEasing });
    return;
  }
  const dx = from.rect.left - to.left + (from.rect.width - to.width) / 2;
  const dy = from.rect.top - to.top + (from.rect.height - to.height) / 2;
  node.animate([
    {
      translate: `${dx}px ${dy}px`,
      scale: `${from.rect.width / to.width} ${from.rect.height / to.height}`,
      opacity: from.opacity,
    },
    { translate: '0px 0px', scale: '1 1', opacity: 1 },
  ], { duration: 220, easing: drawEasing });
}

function sighting(node: HTMLElement, resting: Sighting): Sighting | null {
  const holder = holders.get(node);
  if (holder) return holder.clone ? seen(holder.clone) : null;
  return concealed.has(node) ? null : resting;
}

function floatingCover(rect: DOMRect, { artworkUrl, hex }: Artwork) {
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

function launch(
  rect: DOMRect,
  artwork: Artwork,
  held: HTMLElement[],
  frames: Keyframe[],
  timing: KeyframeAnimationOptions,
  { homing = false, onFinish, onEnd }: { homing?: boolean; onFinish?: () => void; onEnd?: () => void } = {},
) {
  const clone = floatingCover(rect, artwork);
  const animation = clone.animate(frames, { fill: 'forwards', ...timing });
  const flight: Flight = { clone, homing, stop };
  flights.add(flight);
  for (const node of held) conceal(node, flight);

  function end(release: (flight: Flight) => void) {
    flights.delete(flight);
    animation.onfinish = null;
    animation.oncancel = null;
    clone.remove();
    release(flight);
    onEnd?.();
  }

  function stop() {
    end(keepHidden);
    animation.cancel();
  }

  animation.oncancel = () => end(revealHeld);
  animation.onfinish = () => {
    end(revealHeld);
    onFinish?.();
  };
}

function glideFrames({ rect: from, opacity }: Sighting, to: DOMRect): Keyframe[] {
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
      opacity,
    },
    {
      offset: 0.35,
      transform: `translate3d(${dx * 0.32}px, ${dy * 0.32 - 14}px, 0) scale(${sxMid * 1.07}, ${syMid * 1.07})`,
      opacity: 1,
    },
    {
      offset: 1,
      transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
      opacity: 1,
    },
  ];
}

function returnFrames(dx: number, dy: number, opacity: number): Keyframe[] {
  return [
    {
      offset: 0,
      transform: 'translate3d(0, 0, 0) scale(1)',
      opacity,
    },
    {
      offset: 0.2,
      transform: 'translate3d(0, -10px, 0) scale(1.03)',
      opacity,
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

function sendHome(node: HTMLElement, cover: OutgoingHeroSnapshot, from: Sighting) {
  const origin = ribbonOrigin(cover, from.rect);
  if (!origin) return;
  launch(
    from.rect,
    cover,
    [node],
    returnFrames(origin.dx, origin.dy, from.opacity),
    { duration: 460, easing: 'cubic-bezier(0.32, 0, 0.2, 1)' },
    { homing: true, onFinish: origin.pulse },
  );
}

function drawIn(node: HTMLElement, options: HeroCoverOptions, target: DOMRect, delay: number) {
  const origin = ribbonOrigin(options, target);
  if (!origin) return;
  const landed = landingSignal(node);
  const flight: Flight = { clone: null, homing: false, stop };
  flights.add(flight);
  conceal(node, flight);
  const timer = setTimeout(() => {
    flights.delete(flight);
    const current = heroNodes.get(node);
    if (!node.isConnected || !current || current.disabled || current.key !== options.key || prefersReducedMotion()) {
      revealHeld(flight);
      landed();
      return;
    }
    origin.pulse();
    launch(target, options, [node], drawFrames(origin.dx, origin.dy), { duration: drawDuration, easing: drawEasing }, { onEnd: landed });
  }, delay);

  function stop() {
    clearTimeout(timer);
    flights.delete(flight);
    keepHidden(flight);
    landed();
  }
}

export function runCoverTransition(outgoing: OutgoingHeroSnapshot | null): void {
  if (!canAnimate()) {
    settleFlights();
    return;
  }

  const incoming = newestHero(outgoing?.node ?? null);
  const landing = incoming && landingRect(incoming.node);
  const target = landing?.width && landing.height ? landing : null;
  const departing = outgoing && sighting(outgoing.node, outgoing);
  const matched = Boolean(departing && target && outgoing?.key === incoming?.options.key);
  const inFlight = incoming && target && !matched ? holders.get(incoming.node) : undefined;
  const arriving = matched ? departing : inFlight?.clone ? seen(inFlight.clone) : null;
  const superseded = new Set([inFlight, outgoing && holders.get(outgoing.node)]);

  for (const flight of [...flights]) {
    if (!flight.homing || superseded.has(flight)) flight.stop();
  }

  if (incoming && target && arriving) {
    launch(
      arriving.rect,
      incoming.options,
      matched && outgoing ? [outgoing.node, incoming.node] : [incoming.node],
      glideFrames(arriving, target),
      { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      { onEnd: landingSignal(incoming.node) },
    );
  }
  if (outgoing && departing && !matched) sendHome(outgoing.node, outgoing, departing);
  if (incoming && target && !arriving) drawIn(incoming.node, incoming.options, target, departing ? 120 : 60);
  if (incoming && !holders.has(incoming.node)) reveal(incoming.node);
}

export interface RibbonCloneDropOptions extends RibbonDropOptions {
  artworkUrl: string;
  clipPath?: string;
}

export function triggerRibbonCloneDrop(node: HTMLElement, options: RibbonCloneDropOptions) {
  if (options.disabled || !canAnimate()) return () => {};
  const origin = ribbonOrigin(options, landingRect(node));
  if (!origin) return () => {};

  const visibility = node.style.visibility;
  node.style.visibility = 'hidden';
  const flight: Flight = { clone: null, homing: false, stop };
  flights.add(flight);
  let clone: HTMLElement | null = null;
  let animation: Animation | null = null;
  let done = false;

  const timer = setTimeout(() => {
    if (!node.isConnected || prefersReducedMotion()) return stop();
    const freshTarget = landingRect(node);
    const freshOrigin = ribbonOrigin(options, freshTarget);
    if (!freshOrigin) return stop();
    freshOrigin.pulse();
    clone = floatingCover(freshTarget, options);
    if (options.clipPath) clone.style.clipPath = options.clipPath;
    animation = clone.animate(drawFrames(freshOrigin.dx, freshOrigin.dy), {
      duration: drawDuration,
      easing: drawEasing,
      fill: 'forwards',
    });
    animation.onfinish = stop;
    animation.oncancel = stop;
  }, options.delay ?? 0);

  function stop() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    flights.delete(flight);
    if (animation) {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
    }
    clone?.remove();
    node.style.visibility = visibility;
  }

  return stop;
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

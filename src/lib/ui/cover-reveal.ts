import { RAIL_CELL_RADIUS } from '../cover-geometry';
import { createSpringLoop } from '../motion/spring-rig';
import { FRAME_SETTLED } from '../motion/stage-flight';
import { observeReducedMotion } from '../motion/reduced-motion';
import { createSpring, retargetSpring, stepSpring } from '../motion/spring';
import { artworkThumb } from '../api/apple-artwork';
import {
  cellCorners,
  fitsFan,
  layoutReveal,
  layoutWave,
  locate,
  mergePoses,
  revealRise,
  smoothstep,
  spansOf,
  waveSlots,
  revealCells,
  type RevealBox,
  type RevealDirection,
  type RevealFrame,
  type RevealMode,
  type RevealPose,
} from './cover-reveal-layout';

export interface RevealItem {
  hex: string;
  end?: number;
  artwork?: string | null;
}

export interface CoverRevealOptions {
  items: RevealItem[];
  cells?: string;
  track?: string;
  direction?: RevealDirection;
  mode?: RevealMode | 'auto';
  anchor?: 'start' | 'center' | 'end';
  size?: number;
  reach?: number;
  lift?: number;
  hoverMargin?: number;
  cellRadius?: number;
  open?: boolean;
  hot?: number | null;
  marked?: number | null;
  onSelect?: (index: number) => void;
  onDismiss?: () => void;
  onEngage?: (engaged: boolean) => void;
  disabled?: boolean;
}

export interface RevealGhost {
  ratio: number;
  strength: number;
}

type Spring = ReturnType<typeof createSpring>;

interface Tile {
  root: HTMLDivElement;
  art: HTMLDivElement;
  swatch: HTMLDivElement;
  image: HTMLImageElement | null;
  source: string;
  shown: boolean;
  emphasis: Spring;
}

const OPEN_TUNING = { dampingRatio: 0.76, response: 0.36 };
const CLOSE_TUNING = { dampingRatio: 1, response: 0.3 };
const CATCH_TUNING = { dampingRatio: 1, response: 0.16 };
const EMPHASIS_TUNING = { dampingRatio: 0.68, response: 0.28 };
const GROW_IN_TUNING = { dampingRatio: 0.68, response: 0.32 };
const GROW_OUT_TUNING = { dampingRatio: 0.86, response: 0.38 };
const THREAD_TUNING = { dampingRatio: 1, response: 0.32 };
const LEAVE_GRACE_MS = 90;
const GAP = 6;
const MARGIN = 10;
const HOT_LIFT = 0.08;
const PRESS_SINK = -0.06;
const HOVER_SLOP = 10;
const SELECTABLE_WEIGHT = 0.5;
const EXTENT_WEIGHT = 0.25;
const EXTENT_PRESENCE = 0.3;
const ANCHORS = { start: 0, center: 0.5, end: 1 } as const;

interface GhostControl {
  haunt: (ghost: RevealGhost | null) => void;
  extent: () => RevealBox | null;
  tile: (index: number) => DOMRect | undefined;
}

const ghosts = new WeakMap<HTMLElement, GhostControl>();

export function ghostReveal(node: HTMLElement, ghost: RevealGhost | null) {
  ghosts.get(node)?.haunt(ghost);
}

export function revealExtent(node: HTMLElement): RevealBox | null {
  return ghosts.get(node)?.extent() ?? null;
}

export function revealTileRect(node: HTMLElement, index: number) {
  return ghosts.get(node)?.tile(index);
}

const toBox = (rect: DOMRect): RevealBox => ({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom });

function sameItems(a: RevealItem[], b: RevealItem[]) {
  return a === b || (a.length === b.length && a.every((item, index) => item.end === b[index].end && item.hex === b[index].hex && item.artwork === b[index].artwork));
}

function settle(spring: Spring, value: number) {
  spring.value = value;
  spring.target = value;
  spring.velocity = 0;
  spring.active = false;
}

function createLayer() {
  const layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '30',
    pointerEvents: 'none',
    contain: 'strict',
  });
  document.body.append(layer);
  return layer;
}

export function coverReveal(node: HTMLElement, initial: CoverRevealOptions) {
  let options = initial;
  let layer: HTMLDivElement | null = null;
  let tiles = new Map<number, Tile>();
  let poses: RevealPose[] = [];
  let geometry: RevealFrame | null = null;
  let reduced = false;
  const { wake: schedule, stop } = createSpringLoop(frame);
  let hovering = false;
  let pressId: number | null = null;
  let pointerRatio: number | null = null;
  let tracking = false;
  let hoveredTile: number | null = null;
  let pressedTile: number | null = null;
  let insideReveal = false;
  let accent = '';
  let engaged = false;
  let ghost: RevealGhost | null = null;
  let leaveTimer: ReturnType<typeof setTimeout> | null = null;
  const open = createSpring(0);
  const focus = createSpring(0.5);
  const engage = createSpring(0);

  const controlled = () => options.open !== undefined;
  const size = () => options.size ?? 46;
  const direction = () => options.direction ?? 'up';

  const stopReduced = observeReducedMotion((value) => (reduced = value));

  function track() {
    return (options.track ? node.querySelector<HTMLElement>(options.track) : null) ?? node;
  }

  function measure(): RevealFrame | null {
    const rect = track().getBoundingClientRect();
    if (!rect.width || !options.items.length) return null;
    const strip = toBox(rect);
    const measured = options.cells ? Array.from(node.querySelectorAll(options.cells), (cell) => toBox(cell.getBoundingClientRect())) : [];
    const cells = measured.length === options.items.length ? measured : revealCells(strip, options.items.length, options.items.map(item => item.end));
    const holder = node.closest('[data-reveal-bounds]')?.getBoundingClientRect();
    const bounds = {
      left: Math.max(0, holder?.left ?? 0),
      right: Math.min(window.innerWidth, holder?.right ?? window.innerWidth),
    };
    return { strip, cells, bounds };
  }

  function refreshGeometry() {
    geometry = measure();
    if (ghost || open.value > 0 || open.target > 0) schedule();
  }

  function setOpen(next: boolean) {
    const target = next && !options.disabled ? 1 : 0;
    cancelLeave();
    if (target === 0) tracking = false;
    if (target === 1 && open.target !== 1) {
      refreshGeometry();
      accent = getComputedStyle(node).getPropertyValue('--accent').trim();
    }
    if (reduced) {
      settle(open, target);
      settle(engage, target);
    } else {
      if (open.target !== target) retargetSpring(open, target, target ? OPEN_TUNING : CLOSE_TUNING);
      const grow = options.hoverMargin ? THREAD_TUNING : target ? GROW_IN_TUNING : GROW_OUT_TUNING;
      if (engage.target !== target) retargetSpring(engage, target, grow);
    }
    if (engaged !== (target === 1)) {
      engaged = target === 1;
      options.onEngage?.(engaged);
    }
    syncGlobalListeners();
    schedule();
  }

  function cancelLeave() {
    if (leaveTimer === null) return;
    clearTimeout(leaveTimer);
    leaveTimer = null;
  }

  function leaveSoon() {
    cancelLeave();
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      if (!hovering && pressId === null) setOpen(false);
    }, options.hoverMargin ? 150 : LEAVE_GRACE_MS);
  }

  function haunt(next: RevealGhost | null) {
    if (controlled()) return;
    const previous = ghost;
    ghost = next && next.strength > 0 && !options.disabled && !reduced ? next : null;
    if (!previous && ghost && geometry) {
      const slots = waveSlots(geometry, { size: size(), gap: GAP, margin: MARGIN });
      for (const index of slots) tileFor(index, geometry.cells[index]);
    }
    if (ghost || previous) render(0);
  }

  function extent(): RevealBox | null {
    const shown = poses.filter((pose) => pose.weight >= EXTENT_WEIGHT && pose.presence >= EXTENT_PRESENCE);
    if (!shown.length) return null;
    return {
      left: Math.min(...shown.map((pose) => pose.x)),
      right: Math.max(...shown.map((pose) => pose.x + pose.width)),
      top: Math.min(...shown.map((pose) => pose.y)),
      bottom: Math.max(...shown.map((pose) => pose.y + pose.height)),
    };
  }

  function aim(clientX: number) {
    if (!tracking || !geometry) refreshGeometry();
    if (!geometry) return;
    const { left, right } = geometry.strip;
    const ratio = Math.min(1, Math.max(0, (clientX - left) / (right - left)));
    pointerRatio = ratio;
    if (!tracking && open.value > 0.05 && !reduced) {
      retargetSpring(focus, ratio, CATCH_TUNING);
    } else if (focus.active && !reduced) {
      focus.target = ratio;
    } else {
      settle(focus, ratio);
    }
    tracking = true;
    schedule();
  }

  function onEnter(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || controlled() || options.disabled) return;
    hovering = true;
    aim(event.clientX);
    setOpen(true);
  }

  function onLeave(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || controlled()) return;
    if (options.hoverMargin && event.relatedTarget && keepHover(event, event.relatedTarget)) return;
    hovering = false;
    if (pressId === null) leaveSoon();
  }

  function onMove(event: PointerEvent) {
    if (controlled() || options.disabled || options.hoverMargin) return;
    if (event.pointerType === 'mouse' && hovering && pressId === null) aim(event.clientX);
  }

  function onDown(event: PointerEvent) {
    if (controlled() || options.disabled) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pressId = event.pointerId;
    capture(event.pointerId);
    aim(event.clientX);
    setOpen(true);
    window.addEventListener('pointermove', onPressMove, true);
    window.addEventListener('pointerup', onPressEnd, true);
    window.addEventListener('pointercancel', onPressEnd, true);
  }

  function capture(pointerId: number) {
    try {
      node.setPointerCapture(pointerId);
    } catch {
      return;
    }
  }

  function onPressMove(event: PointerEvent) {
    if (event.pointerId === pressId) aim(event.clientX);
  }

  function endPress() {
    pressId = null;
    window.removeEventListener('pointermove', onPressMove, true);
    window.removeEventListener('pointerup', onPressEnd, true);
    window.removeEventListener('pointercancel', onPressEnd, true);
  }

  function dismiss() {
    hovering = false;
    endPress();
    setOpen(false);
  }

  function onPressEnd(event: PointerEvent) {
    if (event.pointerId !== pressId) return;
    endPress();
    if (event.pointerType === 'mouse' && event.type === 'pointerup') {
      const over = document.elementFromPoint(event.clientX, event.clientY);
      hovering = Boolean(over && (node.contains(over) || keepHover(event, over)));
      if (!hovering) leaveSoon();
      return;
    }
    setOpen(false);
  }

  function revealBox(frame: RevealFrame) {
    let left = frame.strip.left;
    let right = frame.strip.right;
    let top = frame.strip.top;
    let bottom = frame.strip.bottom;
    for (const pose of poses) {
      left = Math.min(left, pose.x);
      right = Math.max(right, pose.x + pose.width);
      top = Math.min(top, pose.y);
      bottom = Math.max(bottom, pose.y + pose.height);
    }
    return { left: left - HOVER_SLOP, right: right + HOVER_SLOP, top: top - HOVER_SLOP, bottom: bottom + HOVER_SLOP };
  }

  function keepHover(event: PointerEvent, target: EventTarget | null) {
    if (!options.hoverMargin || !geometry || !engaged) return false;
    if (target instanceof Element && target.closest('button, a, [role="button"]')) return false;
    const { left, right, top, bottom } = geometry.strip;
    const reach = size() + (options.lift ?? 10) + options.hoverMargin;
    return event.clientX >= left - options.hoverMargin && event.clientX <= right + options.hoverMargin
      && event.clientY >= top - HOVER_SLOP && event.clientY <= bottom + reach;
  }

  function releaseHover() {
    if (!hovering || pressId !== null) return;
    hovering = false;
    leaveSoon();
  }

  function onExit(event: PointerEvent) {
    if (!event.relatedTarget && event.pointerType === 'mouse') releaseHover();
  }

  function onGlobalMove(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    if (options.hoverMargin && !controlled()) {
      if (pressId !== null) return;
      if (!keepHover(event, event.target)) return releaseHover();
      hovering = true;
      cancelLeave();
      aim(event.clientX);
      return;
    }
    const frame = geometry;
    if (!frame) return;
    const box = revealBox(frame);
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (insideReveal && !inside) options.onDismiss?.();
    insideReveal = inside;
  }

  function onGlobalDown(event: PointerEvent) {
    const target = event.target;
    if (target instanceof Node && (node.contains(target) || layer?.contains(target))) return;
    if (controlled()) options.onDismiss?.();
    else dismiss();
  }

  let globalEvents: AbortController | undefined;

  function syncGlobalListeners() {
    const wanted = open.target === 1 && Boolean(controlled() ? options.onDismiss : options.hoverMargin);
    if (wanted === !!globalEvents) return;
    insideReveal = false;
    if (!wanted) {
      globalEvents?.abort();
      globalEvents = undefined;
      return;
    }
    globalEvents = new AbortController();
    const { signal } = globalEvents;
    window.addEventListener('pointermove', onGlobalMove, { capture: true, passive: true, signal });
    document.addEventListener('pointerdown', onGlobalDown, { capture: true, signal });
    if (!controlled()) {
      window.addEventListener('blur', dismiss, { signal });
      window.addEventListener('pointerout', onExit, { capture: true, signal });
    }
  }

  function onScroll(event: Event) {
    if (options.disabled || (!ghost && !open.value && !open.target)) return;
    if (event.target instanceof Element && !event.target.contains(node)) return;
    refreshGeometry();
  }

  function ensureLayer() {
    layer ??= createLayer();
    return layer;
  }

  function createTile(index: number, cell: RevealBox): Tile {
    const item = options.items[index];
    const root = document.createElement('div');
    Object.assign(root.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      boxSizing: 'border-box',
      width: `${size()}px`,
      height: `${size()}px`,
      transformOrigin: '0 0',
      willChange: 'transform, opacity',
      pointerEvents: 'none',
      cursor: 'pointer',
      opacity: '0',
    });
    const swatch = document.createElement('div');
    Object.assign(swatch.style, {
      position: 'absolute', inset: '0', background: item.hex, willChange: 'opacity',
      borderRadius: cellCorners(cell, options.cellRadius ?? RAIL_CELL_RADIUS),
    });
    const art = document.createElement('div');
    Object.assign(art.style, {
      position: 'absolute', inset: '0', opacity: '0', overflow: 'hidden', willChange: 'opacity',
      background: item.hex, borderRadius: 'var(--sleeve-radius)', boxShadow: '0 8px 18px -4px rgb(0 0 0 / 36%)',
    });
    const edge = document.createElement('div');
    Object.assign(edge.style, {
      position: 'absolute',
      inset: '0',
      borderRadius: 'inherit',
      boxShadow: 'inset 0 0 0 0.5px rgba(255, 255, 255, 0.2)',
      pointerEvents: 'none',
    });
    root.append(swatch, art);
    art.append(edge);
    const tile: Tile = { root, art, swatch, image: null, source: '', shown: false, emphasis: createSpring(0) };
    if (options.onSelect) {
      root.addEventListener('click', () => options.onSelect?.(index));
      root.addEventListener('pointerenter', (event) => {
        if (!controlled()) cancelLeave();
        if (event.pointerType === 'mouse') hoveredTile = index;
        schedule();
      });
      root.addEventListener('pointerleave', () => {
        if (!controlled() && !hovering) leaveSoon();
        if (hoveredTile === index) hoveredTile = null;
        if (pressedTile === index) pressedTile = null;
        schedule();
      });
      root.addEventListener('pointerdown', () => {
        pressedTile = index;
        schedule();
      });
      const release = () => {
        if (pressedTile === index) pressedTile = null;
        schedule();
      };
      root.addEventListener('pointerup', release);
      root.addEventListener('pointercancel', release);
    }
    ensureLayer().append(root);
    return tile;
  }

  function loadArt(tile: Tile, index: number) {
    const item = options.items[index];
    const pixels = Math.ceil((size() * Math.min(3, window.devicePixelRatio || 1)) / 20) * 20;
    const source = item.artwork ? artworkThumb(item.artwork, pixels) : '';
    if (source === tile.source) return;
    tile.source = source;
    tile.image?.remove();
    tile.image = null;
    if (!source) return;
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.decoding = 'async';
    Object.assign(image.style, {
      display: 'block',
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      isolation: 'isolate',
      opacity: '0',
      transition: reduced ? 'none' : 'opacity 220ms ease',
    });
    image.src = source;
    tile.image = image;
    tile.art.prepend(image);
    image
      .decode()
      .then(() => {
        if (tile.image === image) image.style.opacity = '1';
      })
      .catch(() => {
        if (tile.image === image) {
          image.remove();
          tile.image = null;
        }
      });
  }

  function tileFor(index: number, cell: RevealBox) {
    let tile = tiles.get(index);
    if (!tile) {
      tile = createTile(index, cell);
      tiles.set(index, tile);
    }
    if (!tile.shown) {
      tile.shown = true;
      loadArt(tile, index);
    }
    return tile;
  }

  function hide(tile: Tile) {
    if (!tile.shown) return;
    tile.shown = false;
    tile.root.style.opacity = '0';
    tile.root.style.pointerEvents = 'none';
  }

  function hotIndex(mode: RevealMode, frame: RevealFrame) {
    if (options.hot !== undefined && options.hot !== null) return options.hot;
    if (hoveredTile !== null) return hoveredTile;
    if (mode !== 'fan' || pointerRatio === null || !tracking) return null;
    const x = frame.strip.left + pointerRatio * (frame.strip.right - frame.strip.left);
    return locate(spansOf(frame.cells), x).index;
  }

  function paint(tile: Tile, pose: RevealPose, marked: boolean, selectable: boolean) {
    const { root, art, emphasis } = tile;
    const weight = pose.weight;
    const scale = 1 + emphasis.value;
    const x = pose.x - pose.width * (scale - 1) / 2;
    const y = pose.y - (direction() === 'up' ? pose.height * (scale - 1) : 0);
    root.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale * pose.width / size()}, ${scale * pose.height / size()})`;
    const opacity = direction() === 'down' ? smoothstep(0.28, 0.58, weight) : smoothstep(0, 0.12, weight);
    root.style.opacity = (opacity * smoothstep(0.15, 0.45, pose.presence)).toFixed(3);
    const artworkOpacity = direction() === 'down' ? 1 : smoothstep(0.28, 0.85, weight);
    art.style.opacity = artworkOpacity.toFixed(3);
    tile.swatch.style.opacity = (1 - artworkOpacity).toFixed(3);
    art.style.outline = marked && accent ? `2px solid ${accent}` : '';
    root.style.pointerEvents = selectable && weight >= SELECTABLE_WEIGHT ? 'auto' : 'none';
  }

  function render(dt: number) {
    const frame = geometry;
    if (!frame) {
      poses = [];
      for (const tile of tiles.values()) hide(tile);
      return false;
    }
    const settings = { size: size(), gap: GAP, margin: MARGIN };
    const requested = options.mode ?? 'auto';
    const mode: RevealMode =
      requested === 'auto' ? (fitsFan(options.items.length, settings, frame.bounds.right - frame.bounds.left) ? 'fan' : 'dock') : requested;
    const anchor = ANCHORS[options.anchor ?? 'center'];
    const ratio = mode === 'fan' || controlled() ? anchor : focus.value;
    const width = frame.strip.right - frame.strip.left;
    const shape = { direction: direction(), lift: options.lift ?? 10 };
    const dock = layoutReveal(frame, {
      ...settings,
      ...shape,
      open: Math.max(0, open.value),
      focus: frame.strip.left + ratio * width,
      mode,
      reach: options.reach ?? 4,
    });
    const wave = ghost
      ? layoutWave(frame, {
          ...settings,
          ...shape,
          crest: frame.strip.left + Math.min(1, Math.max(0, ghost.ratio)) * width,
          strength: Math.min(1, ghost.strength),
        })
      : [];
    poses = mergePoses(dock, wave);
    const hot = hotIndex(mode, frame);
    const selectable = Boolean(options.onSelect) && open.target === 1;
    const live = new Set<number>();
    let moving = false;
    for (const pose of poses) {
      const tile = tileFor(pose.index, frame.cells[pose.index]);
      const target = (pose.index === hot ? HOT_LIFT : 0) + (pose.index === pressedTile ? PRESS_SINK : 0);
      if (reduced) settle(tile.emphasis, target);
      else if (tile.emphasis.target !== target) retargetSpring(tile.emphasis, target, EMPHASIS_TUNING);
      stepSpring(tile.emphasis, dt);
      moving ||= tile.emphasis.active;
      paint(tile, pose, options.marked === pose.index, selectable);
      live.add(pose.index);
    }
    for (const [index, tile] of tiles) {
      if (!live.has(index)) {
        settle(tile.emphasis, 0);
        hide(tile);
      }
    }
    if (!engaged && !open.active && !open.value) return moving;
    node.style.setProperty('--reveal-open', Math.max(0, Math.min(1, open.value)).toFixed(4));
    node.style.setProperty('--reveal-rise', `${revealRise(frame.strip, poses, direction()).toFixed(2)}px`);
    return moving;
  }

  function frame(dt: number) {
    stepSpring(open, dt);
    stepSpring(engage, dt);
    if (focus.active) {
      stepSpring(focus, dt);
      if (!focus.active) settle(focus, focus.target);
    }
    node.style.setProperty('--reveal-engage', engage.value.toFixed(4));
    const moving = render(dt) || open.active || focus.active || engage.active;
    if (moving) return true;
    if (!engaged && open.value === 0 && engage.value === 0) {
      node.style.removeProperty('--reveal-open');
      node.style.removeProperty('--reveal-rise');
      node.style.removeProperty('--reveal-engage');
    }
    return false;
  }

  function resetTiles() {
    for (const tile of tiles.values()) tile.root.remove();
    tiles = new Map();
  }

  node.addEventListener('pointerenter', onEnter);
  node.addEventListener('pointerleave', onLeave);
  node.addEventListener('pointermove', onMove, { passive: true });
  node.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('scroll', onScroll, { capture: true, passive: true });
  window.addEventListener('resize', refreshGeometry, { passive: true });

  const observer = new ResizeObserver(refreshGeometry);
  observer.observe(node);
  const bounds = node.closest('[data-reveal-bounds]');
  if (bounds && bounds !== node) observer.observe(bounds);
  const slideFrame = node.closest('.slide-frame');
  slideFrame?.addEventListener(FRAME_SETTLED, refreshGeometry);
  refreshGeometry();
  ghosts.set(node, {
    haunt,
    extent,
    tile(index) {
      const tile = tiles.get(index);
      return tile?.shown ? tile.root.getBoundingClientRect() : undefined;
    },
  });
  if (controlled()) setOpen(Boolean(options.open));

  return {
    update(next: CoverRevealOptions) {
      const previous = options;
      options = next;
      if (!sameItems(next.items, previous.items) || next.size !== previous.size) resetTiles();
      if (next.disabled !== previous.disabled || next.items !== previous.items || next.track !== previous.track || next.cells !== previous.cells) refreshGeometry();
      if (next.disabled && !previous.disabled) {
        ghost = null;
        dismiss();
      } else if (controlled() && next.open !== previous.open) {
        setOpen(Boolean(next.open));
      } else {
        syncGlobalListeners();
        if (open.value > 0 || open.target > 0) schedule();
      }
    },
    destroy() {
      observer.disconnect();
      slideFrame?.removeEventListener(FRAME_SETTLED, refreshGeometry);
      stop();
      cancelLeave();
      endPress();
      stopReduced();
      ghosts.delete(node);
      globalEvents?.abort();
      node.removeEventListener('pointerenter', onEnter);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', refreshGeometry);
      node.style.removeProperty('--reveal-open');
      node.style.removeProperty('--reveal-rise');
      node.style.removeProperty('--reveal-engage');
      layer?.remove();
      layer = null;
      tiles = new Map();
    },
  };
}

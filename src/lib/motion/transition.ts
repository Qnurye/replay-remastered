export { observeReducedMotion, prefersReducedMotion, tiltCard, type TiltOptions } from './reduced-motion';

export interface ScrubHandlers {
  onProgress?: (progress: number) => void;
  onSwipe?: () => void;
  onCommit: (direction: -1 | 1, velocity: number) => void;
  onCancel?: (velocity: number) => void;
  onTapEdge?: (direction: -1 | 1) => void;
  canStep: (direction: -1 | 1) => boolean;
  isVerticallyScrollable?: () => boolean;
  isBlocked?: () => boolean;
}

export const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, label, summary, [data-interactive], [role="dialog"], dialog';

const SWIPE_BLOCKER_SELECTOR =
  'input, select, textarea, [data-gesture], [data-local-drag], [role="slider"], [role="dialog"], dialog';

const CLAIM_DISTANCE = 8;
const SCROLL_SLOP = 10;
const HORIZONTAL_BIAS = 1.2;
const MOMENTUM_BIAS = 1.85;
const MOMENTUM_MS = 140;
const SCRUB_SPAN = 0.68;
const COMMIT_DISTANCE = 48;
const PHONE_COMMIT_DISTANCE = 36;
const FLICK_DISTANCE = 18;
const FLICK_VELOCITY = 0.55;
const TAP_TOLERANCE = 10;
const EDGE_TAP_SHARE = 0.18;
const SYSTEM_EDGE = 16;
const VELOCITY_WINDOW_MS = 90;
const BLOCKED_RESISTANCE = 0.22;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isControlInside(candidate: Element | null, root: HTMLElement) {
  return Boolean(candidate && candidate !== root && root.contains(candidate));
}

function startsInsideSelector(event: Event, root: HTMLElement, selector: string) {
  if (event.defaultPrevented) return true;
  const origin = event.target instanceof Element ? event.target : null;
  if (isControlInside(origin?.closest(selector) ?? null, root)) return true;
  for (const target of event.composedPath()) {
    if (target === root) return false;
    if (target instanceof Element && target.matches(selector)) return true;
  }
  return false;
}

function startsInsideControl(event: Event, root: HTMLElement) {
  return startsInsideSelector(event, root, INTERACTIVE_SELECTOR);
}

function startsInsideSwipeBlocker(event: Event, root: HTMLElement) {
  if (!event.defaultPrevented && event.target instanceof Element && event.target.matches('[data-page-swipe]')) return false;
  return startsInsideSelector(event, root, SWIPE_BLOCKER_SELECTOR);
}

export function pageScrollsVertically() {
  return document.documentElement.scrollHeight > window.innerHeight + 2;
}

function startsInsideScroller(event: Event, root: HTMLElement) {
  for (const element of event.composedPath()) {
    if (element instanceof Element && element.scrollHeight > element.clientHeight + 1) {
      const { overflowY } = getComputedStyle(element);
      if (overflowY === 'auto' || overflowY === 'scroll') return true;
    }
    if (element === root) break;
  }
  return false;
}

interface GestureTrack {
  pointerId?: number;
  touchId?: number;
  scrollable: boolean;
  axis: 'x' | 'y' | null;
  startX: number;
  startY: number;
  width: number;
  samples: Array<{ t: number; dx: number }>;
}

export function attachStageGestures(node: HTMLElement, handlers: ScrubHandlers) {
  let current = handlers;
  let track: GestureTrack | null = null;
  let stageWidth = 0;
  const activePointers = new Set<number>();
  const sizes = typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(([entry]) => (stageWidth = entry.contentRect.width));
  sizes?.observe(node);

  const progressFor = (dx: number, width: number) => {
    const raw = clamp(dx / (SCRUB_SPAN * width), -1, 1);
    const direction: -1 | 1 = raw < 0 ? 1 : -1;
    return raw !== 0 && !current.canStep(direction) ? raw * BLOCKED_RESISTANCE : raw;
  };

  let lastScrollAt = -Infinity;
  const onScroll = (event: Event) => {
    if (event.target instanceof Element && !node.contains(event.target)) return;
    lastScrollAt = performance.now();
  };

  const release = ({ pointerId }: GestureTrack) => {
    if (pointerId !== undefined && node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
  };

  const abandon = () => {
    if (!track) return;
    const previous = track;
    track = null;
    release(previous);
    if (previous.axis === 'x') current.onCancel?.(0);
  };

  const releaseRates = ({ samples, width }: GestureTrack) => {
    const last = samples[samples.length - 1];
    const first = samples.find((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
    const elapsed = last.t - first.t;
    if (elapsed <= 0) return { pixels: 0, progress: 0 };
    return {
      pixels: (last.dx - first.dx) / elapsed,
      progress: ((progressFor(last.dx, width) - progressFor(first.dx, width)) * 1000) / elapsed,
    };
  };

  let suppressClickUntil = 0;

  const onClickCapture = (event: MouseEvent) => {
    if (event.detail !== 0 && performance.now() < suppressClickUntil) {
      suppressClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const start = (event: Event, point: PointerEvent | Touch, pointerId?: number, touchId?: number) => {
    suppressClickUntil = 0;
    if (current.isBlocked?.() || startsInsideSwipeBlocker(event, node)) return;
    if (point.clientX < SYSTEM_EDGE || point.clientX > window.innerWidth - SYSTEM_EDGE) return;
    track = {
      pointerId,
      touchId,
      startX: point.clientX,
      startY: point.clientY,
      width: stageWidth || node.getBoundingClientRect().width || window.innerWidth,
      scrollable: (current.isVerticallyScrollable ?? pageScrollsVertically)() || startsInsideScroller(event, node),
      axis: null,
      samples: [{ t: event.timeStamp, dx: 0 }],
    };
  };

  const move = (gesture: GestureTrack, point: PointerEvent | Touch, event: PointerEvent | TouchEvent) => {
    if (gesture.axis === 'y') return;
    const dx = point.clientX - gesture.startX;
    const dy = point.clientY - gesture.startY;
    if (!gesture.axis) {
      if (gesture.scrollable) {
        if (Math.hypot(dx, dy) < SCROLL_SLOP) return;
        const bias = performance.now() - lastScrollAt < MOMENTUM_MS ? MOMENTUM_BIAS : HORIZONTAL_BIAS;
        if (Math.abs(dx) <= Math.abs(dy) * bias) {
          gesture.axis = 'y';
          return;
        }
      } else if (Math.abs(dx) < CLAIM_DISTANCE) {
        return;
      }
      gesture.axis = 'x';
      if (gesture.pointerId !== undefined) node.setPointerCapture(gesture.pointerId);
    }
    gesture.samples.push({ t: event.timeStamp, dx });
    if (gesture.samples.length > 12) gesture.samples.shift();
    current.onProgress?.(progressFor(dx, gesture.width));
  };

  const finish = (finished: GestureTrack, point: PointerEvent | Touch, event: Event) => {
    track = null;
    release(finished);
    if (finished.axis === 'y') return;
    const dx = point.clientX - finished.startX;
    const dy = point.clientY - finished.startY;
    if (finished.axis === 'x') {
      suppressClickUntil = performance.now() + 260;
      finished.samples.push({ t: event.timeStamp, dx });
      const { pixels, progress } = releaseRates(finished);
      const direction: -1 | 1 = dx < 0 ? 1 : -1;
      const flicked = Math.abs(dx) >= FLICK_DISTANCE && Math.abs(pixels) > FLICK_VELOCITY && Math.sign(pixels) === Math.sign(dx);
      const threshold = finished.touchId === undefined ? COMMIT_DISTANCE : PHONE_COMMIT_DISTANCE;
      const swiped = Math.abs(dx) >= threshold || flicked;
      if (swiped) current.onSwipe?.();
      if (swiped && current.canStep(direction)) current.onCommit(direction, progress);
      else current.onCancel?.(progress);
      return;
    }

    if (Math.abs(dx) >= TAP_TOLERANCE || Math.abs(dy) >= TAP_TOLERANCE) return;
    if (startsInsideControl(event, node)) return;
    if (window.getSelection()?.toString()) return;
    const bounds = node.getBoundingClientRect();
    const share = (point.clientX - bounds.left) / bounds.width;
    const direction: -1 | 1 | null = share < EDGE_TAP_SHARE ? -1 : share > 1 - EDGE_TAP_SHARE ? 1 : null;
    if (direction !== null && current.canStep(direction)) current.onTapEdge?.(direction);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.isPrimary) activePointers.clear();
    activePointers.add(event.pointerId);
    if (activePointers.size > 1 || !event.isPrimary) return abandon();
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    abandon();
    start(event, event, event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (track && track.pointerId === event.pointerId && track.touchId === undefined) move(track, event, event);
  };

  const onPointerUp = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    if (!track || track.pointerId !== event.pointerId) return;
    if (track.touchId === undefined) finish(track, event, event);
    else track.pointerId = undefined;
  };

  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) return abandon();
    const touch = event.touches[0];
    if (track && track.pointerId !== undefined) {
      if (startsInsideSwipeBlocker(event, node)) return abandon();
      track.touchId = touch.identifier;
    } else {
      start(event, touch, undefined, touch.identifier);
    }
  };

  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length !== 1) return abandon();
    const touch = event.touches[0];
    if (track && track.touchId === touch.identifier) move(track, touch, event);
  };

  const onTouchEnd = (event: TouchEvent) => {
    if (!track || track.touchId === undefined) return;
    const touch = event.changedTouches[0];
    if (touch?.identifier === track.touchId) finish(track, touch, event);
  };

  const onPointerCancel = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    abandon();
  };

  const onLostCapture = (event: PointerEvent) => {
    if (event.target === node && track?.axis === 'x' && event.pointerId === track.pointerId) abandon();
  };

  const onBlur = () => {
    activePointers.clear();
    abandon();
  };

  node.addEventListener('click', onClickCapture, true);
  node.addEventListener('touchstart', onTouchStart, { passive: true });
  node.addEventListener('touchmove', onTouchMove, { passive: true });
  node.addEventListener('touchend', onTouchEnd, { passive: true });
  node.addEventListener('touchcancel', abandon, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  node.addEventListener('pointerdown', onPointerDown);
  node.addEventListener('pointermove', onPointerMove);
  node.addEventListener('pointerup', onPointerUp);
  node.addEventListener('pointercancel', onPointerCancel);
  node.addEventListener('lostpointercapture', onLostCapture);
  window.addEventListener('blur', onBlur);

  return {
    update(next: ScrubHandlers) {
      current = next;
    },
    destroy() {
      abandon();
      sizes?.disconnect();
      node.removeEventListener('click', onClickCapture, true);
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', abandon);
      window.removeEventListener('scroll', onScroll, true);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerCancel);
      node.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('blur', onBlur);
    },
  };
}

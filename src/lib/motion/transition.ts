export { observeReducedMotion, prefersReducedMotion, tiltCard, type TiltOptions } from './reduced-motion';

export interface ScrubHandlers {
  onProgress?: (progress: number) => void;
  onCommit: (direction: -1 | 1) => void;
  onCancel?: () => void;
  onTapEdge?: (direction: -1 | 1) => void;
  canStep: (direction: -1 | 1) => boolean;
  isBlocked?: () => boolean;
}

export const INTERACTIVE_SELECTOR =
  'a, button, input, select, textarea, label, summary, [data-interactive], [role="dialog"], dialog';

const SWIPE_BLOCKER_SELECTOR =
  'input, select, textarea, [data-interactive], [role="slider"], [role="dialog"], dialog';

const CLAIM_DISTANCE = 8;
const HORIZONTAL_BIAS = 1.2;
const SCRUB_SPAN = 0.68;
const COMMIT_DISTANCE = 48;
const FLICK_DISTANCE = 18;
const FLICK_VELOCITY = 0.55;
const TAP_TOLERANCE = 10;
const EDGE_TAP_SHARE = 0.18;
const SYSTEM_EDGE = 16;
const VELOCITY_WINDOW_MS = 90;
const BLOCKED_RESISTANCE = 0.22;

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isControlInside(candidate: Element | null, root: HTMLElement) {
  return Boolean(candidate && candidate !== root && root.contains(candidate));
}

function startsInsideSelector(event: PointerEvent, root: HTMLElement, selector: string) {
  if (event.defaultPrevented) return true;
  const origin = event.target instanceof Element ? event.target : null;
  if (isControlInside(origin?.closest(selector) ?? null, root)) return true;
  for (const target of event.composedPath()) {
    if (target === root) return false;
    if (target instanceof Element && target.matches(selector)) return true;
  }
  return false;
}

function startsInsideControl(event: PointerEvent, root: HTMLElement) {
  return startsInsideSelector(event, root, INTERACTIVE_SELECTOR);
}

function startsInsideSwipeBlocker(event: PointerEvent, root: HTMLElement) {
  return startsInsideSelector(event, root, SWIPE_BLOCKER_SELECTOR);
}

interface GestureTrack {
  pointerId: number;
  startX: number;
  startY: number;
  width: number;
  claimed: boolean;
  samples: Array<{ t: number; dx: number }>;
}

export function attachStageGestures(node: HTMLElement, handlers: ScrubHandlers) {
  let current = handlers;
  let track: GestureTrack | null = null;
  const activePointers = new Set<number>();

  const progressFor = (dx: number, width: number) => {
    const raw = clamp(dx / (SCRUB_SPAN * width), -1, 1);
    const direction: -1 | 1 = raw < 0 ? 1 : -1;
    return raw !== 0 && !current.canStep(direction) ? raw * BLOCKED_RESISTANCE : raw;
  };

  const abandon = () => {
    if (!track) return;
    const wasClaimed = track.claimed;
    if (node.hasPointerCapture(track.pointerId)) node.releasePointerCapture(track.pointerId);
    track = null;
    if (wasClaimed) {
      current.onProgress?.(0);
      current.onCancel?.();
    }
  };

  const releaseVelocity = (samples: GestureTrack['samples']) => {
    const last = samples[samples.length - 1];
    const first = samples.find((sample) => last.t - sample.t <= VELOCITY_WINDOW_MS) ?? last;
    const elapsed = last.t - first.t;
    return elapsed > 0 ? (last.dx - first.dx) / elapsed : 0;
  };

  let suppressClickUntil = 0;

  const onClickCapture = (event: MouseEvent) => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (startsInsideSwipeBlocker(event, node)) {
      abandon();
      return;
    }
    if (event.isPrimary) activePointers.clear();
    activePointers.add(event.pointerId);
    if (activePointers.size > 1) {
      abandon();
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (current.isBlocked?.()) return;
    if (event.clientX < SYSTEM_EDGE || event.clientX > window.innerWidth - SYSTEM_EDGE) return;
    track = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: node.getBoundingClientRect().width || window.innerWidth,
      claimed: false,
      samples: [{ t: event.timeStamp, dx: 0 }],
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!track || event.pointerId !== track.pointerId) return;
    const dx = event.clientX - track.startX;
    const dy = event.clientY - track.startY;
    if (!track.claimed) {
      if (Math.hypot(dx, dy) < CLAIM_DISTANCE) return;
      if (Math.abs(dx) <= HORIZONTAL_BIAS * Math.abs(dy)) {
        track = null;
        return;
      }
      track.claimed = true;
      node.setPointerCapture(event.pointerId);
    }
    track.samples.push({ t: event.timeStamp, dx });
    if (track.samples.length > 12) track.samples.shift();
    current.onProgress?.(progressFor(dx, track.width));
  };

  const onPointerUp = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    if (!track || event.pointerId !== track.pointerId) return;
    const finished = track;
    const dx = event.clientX - finished.startX;
    const dy = event.clientY - finished.startY;
    track = null;
    if (node.hasPointerCapture(event.pointerId)) node.releasePointerCapture(event.pointerId);

    if (finished.claimed) {
      suppressClickUntil = performance.now() + 260;
      finished.samples.push({ t: event.timeStamp, dx });
      const velocity = releaseVelocity(finished.samples);
      const direction: -1 | 1 = dx < 0 ? 1 : -1;
      const flicked = Math.abs(dx) >= FLICK_DISTANCE && Math.abs(velocity) > FLICK_VELOCITY && Math.sign(velocity) === Math.sign(dx);
      if ((Math.abs(dx) >= COMMIT_DISTANCE || flicked) && current.canStep(direction)) {
        current.onCommit(direction);
      } else {
        current.onProgress?.(0);
        current.onCancel?.();
      }
      return;
    }

    if (Math.abs(dx) >= TAP_TOLERANCE || Math.abs(dy) >= TAP_TOLERANCE) return;
    if (startsInsideControl(event, node)) return;
    if (window.getSelection()?.toString()) return;
    const bounds = node.getBoundingClientRect();
    const share = (event.clientX - bounds.left) / bounds.width;
    const direction: -1 | 1 | null = share < EDGE_TAP_SHARE ? -1 : share > 1 - EDGE_TAP_SHARE ? 1 : null;
    if (direction !== null && current.canStep(direction)) current.onTapEdge?.(direction);
  };

  const onPointerCancel = (event: PointerEvent) => {
    activePointers.delete(event.pointerId);
    abandon();
  };

  const onLostCapture = (event: PointerEvent) => {
    if (event.target === node && track?.claimed && event.pointerId === track.pointerId) abandon();
  };

  const onBlur = () => {
    activePointers.clear();
    abandon();
  };

  node.addEventListener('click', onClickCapture, true);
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
      node.removeEventListener('click', onClickCapture, true);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('pointercancel', onPointerCancel);
      node.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('blur', onBlur);
    },
  };
}

export function dialogFocus(node: HTMLElement) {
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const focusables = () =>
    Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((element) => !element.closest('[inert]'));

  queueMicrotask(() => (focusables()[0] ?? node).focus({ preventScroll: true }));

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const items = focusables();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  node.addEventListener('keydown', onKeydown);
  return () => {
    node.removeEventListener('keydown', onKeydown);
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
}

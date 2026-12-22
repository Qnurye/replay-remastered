import { prefersReducedMotion } from './reduced-motion';

export type ScrollControllerMode = 'trackpad' | 'trackball' | 'dial';

export interface ScrollControllerSample {
  x: number;
  y: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  index: number;
  pressed: boolean;
  coasting: boolean;
  cancelled: boolean;
  timestamp: number;
}

export interface ScrollControllerOptions {
  mode: ScrollControllerMode;
  axis?: 'x' | 'y' | 'both';
  itemCount?: number;
  itemExtent?: number;
  initialIndex?: number;
  rubberBand?: boolean;
  snap?: boolean;
  dprScale?: boolean;
  onSample?: (sample: ScrollControllerSample) => void;
  onSettle?: (sample: ScrollControllerSample) => void;
  onTap?: (clientX: number, clientY: number) => void;
}

export interface ScrollControllerHandle {
  scrollToIndex: (index: number, smooth?: boolean) => void;
  scrollToOffset: (x: number, y?: number, smooth?: boolean) => void;
  getSample: () => ScrollControllerSample;
  update: (next: Partial<ScrollControllerOptions>) => void;
  destroy: () => void;
}

export interface HighRatePollerHandle {
  start: () => void;
  stop: () => void;
  isRunning: () => boolean;
}

export function isProMotionCapable(): boolean {
  return typeof window !== 'undefined' && !prefersReducedMotion()
    && window.navigator?.maxTouchPoints > 0
    && /iPhone|iPad|Macintosh/.test(window.navigator.userAgent)
    && !window.matchMedia?.('(update: slow)').matches;
}

let activeCount = 0;
let shutdown: number | undefined;
let stopBoost: (() => void) | undefined;

function startBoost() {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.001;pointer-events:none;overflow:hidden;z-index:-1';
  const track = document.createElement('div');
  track.className = 'ios-promotion-booster';
  box.append(track);
  document.body.append(box);

  let frame: number;
  function heartbeat() {
    frame = window.requestAnimationFrame(heartbeat);
  }
  let top = 0;
  function oscillate() {
    top = top ? 0 : 64;
    box.scrollTo?.({ top, behavior: 'smooth' });
  }
  let timer: number;
  function pause() {
    window.cancelAnimationFrame(frame);
    window.clearInterval(timer);
  }
  function sync() {
    pause();
    if (document.hidden) return;
    heartbeat();
    oscillate();
    timer = window.setInterval(oscillate, 250);
  }
  sync();
  document.addEventListener('visibilitychange', sync);
  return () => {
    document.removeEventListener('visibilitychange', sync);
    pause();
    box.remove();
  };
}

export function acquireProMotionBoost(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined' ||
      !document.body || !window.requestAnimationFrame || document.hidden || !isProMotionCapable()) return () => {};

  if (activeCount++ === 0) {
    window.clearTimeout(shutdown);
    stopBoost ??= startBoost();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--activeCount === 0) {
      shutdown = window.setTimeout(() => {
        stopBoost?.();
        stopBoost = undefined;
        shutdown = undefined;
      }, 1000);
    }
  };
}

export function createHighRatePoller(onTick: (now: number) => void, targetHz = 120): HighRatePollerHandle {
  const interval = Number.isFinite(targetHz) && targetHz > 0 ? 1000 / targetHz : 1000 / 120;
  const minimum = Math.max(1, interval - Math.min(1, interval / 4));
  let running = false;
  let channel: MessageChannel | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let frame: number | undefined;
  let phase = 0;
  let last = 0;

  function sync(timestamp: number) {
    phase = timestamp;
    frame = window.requestAnimationFrame(sync);
  }

  function schedule() {
    const next = phase + (Math.round((last - phase) / interval) + 1) * interval;
    const delay = Math.max(last + minimum, next) - performance.now();
    timer = setTimeout(dispatch, Math.max(1, Math.round(delay)));
  }

  function dispatch() {
    if (channel) channel.port2.postMessage(null);
    else tick();
  }

  function tick() {
    if (!running) return;
    const now = performance.now();
    const remaining = last + minimum - now;
    if (remaining > 0) {
      timer = setTimeout(dispatch, Math.ceil(remaining));
      return;
    }
    last = now;
    schedule();
    onTick(now);
  }

  return {
    start() {
      if (running) return;
      running = true;
      last = phase = performance.now();
      if (typeof MessageChannel !== 'undefined') {
        channel = new MessageChannel();
        channel.port1.onmessage = tick;
      }
      if (typeof window !== 'undefined' && window.requestAnimationFrame) {
        frame = window.requestAnimationFrame(sync);
      }
      schedule();
    },
    stop() {
      if (!running) return;
      running = false;
      clearTimeout(timer);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      frame = undefined;
      if (channel) {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
        channel = undefined;
      }
    },
    isRunning: () => running,
  };
}

type Point = { x: number; y: number; timestamp: number };

const REST_MS = 140;
const ARRIVAL_PX = 1;

export function attachScrollController(
  node: HTMLElement,
  options: ScrollControllerOptions,
): ScrollControllerHandle {
  const browser = typeof window !== 'undefined' && typeof document !== 'undefined' && !!node;
  let overlay: HTMLDivElement | undefined;
  let scroller: HTMLDivElement | undefined;
  let dpr = 1;
  let destroyed = false;
  let release: (() => void) | undefined;
  let changedAt = 0;
  let wheelTimer: number | undefined;
  let destination: { x: number; y: number } | undefined;

  function finishWheel() {
    if (wheelTimer === undefined) return;
    window.clearTimeout(wheelTimer);
    wheelTimer = undefined;
    if (scroller) scroller.style.scrollSnapType = snapType();
  }
  let gesture: { id: number; touch: boolean; x: number; y: number; startX: number; startY: number; startIndex: number; dragged: boolean } | undefined;
  const history: Point[] = [];
  const poller = createHighRatePoller(read);
  const vertical = () => options.axis === 'y';
  const horizontalOnly = () => options.axis === 'x' || (options.mode === 'dial' && options.axis !== 'y');
  const extent = () => Math.max(0.001, options.itemExtent ?? 1);
  const count = () => Math.max(1, Math.floor(options.itemCount ?? 1));
  const origin = () => options.mode === 'trackball' ? 100000 : 0;
  const snaps = () => options.mode === 'dial' && options.snap !== false;
  const snapType = () => snaps() && (gesture?.touch || !gesture?.dragged) && wheelTimer === undefined
    ? vertical() ? 'y mandatory' : 'x mandatory'
    : 'none';

  function position(index: number) {
    const offset = (options.mode === 'dial' ? Math.max(0, Math.min(count() - 1, index)) : index) * extent();
    return vertical() ? { x: 0, y: offset } : { x: offset, y: 0 };
  }

  function resolve(x: number, y: number) {
    if (options.mode !== 'dial') return { x, y };
    const offset = (vertical() ? y : x) / extent();
    return position(snaps() ? Math.round(offset) : offset);
  }

  function arrived(x: number, y: number) {
    const target = destination ?? (snaps() ? resolve(x, y) : undefined);
    return !target || Math.hypot(x - target.x, y - target.y) <= ARRIVAL_PX;
  }

  const initial = position(options.initialIndex ?? 0);
  let current: ScrollControllerSample = {
    ...initial, dx: 0, dy: 0, vx: 0, vy: 0,
    index: (vertical() ? initial.y : initial.x) / extent(),
    pressed: false, coasting: false, cancelled: false, timestamp: 0,
  };

  function sample(x: number, y: number, timestamp: number, phase: 'moving' | 'settled' | 'cancelled' = 'moving') {
    const dx = x - current.x;
    const dy = y - current.y;
    if (dx || dy) changedAt = timestamp;
    if (phase !== 'moving') history.length = 0;
    while (history.length && (history.length >= 8 || timestamp - history[0].timestamp > 90)) history.shift();
    history.push({ x, y, timestamp });
    const first = history[0];
    const elapsed = timestamp - first.timestamp;
    current = {
      x, y, dx, dy, timestamp,
      vx: elapsed > 0 ? (x - first.x) / elapsed : 0,
      vy: elapsed > 0 ? (y - first.y) / elapsed : 0,
      index: (vertical() ? y : x) / extent(),
      pressed: !!gesture,
      coasting: !gesture && phase === 'moving' && !!scroller,
      cancelled: phase === 'cancelled',
    };
    options.onSample?.(current);
  }

  function idle() {
    finishWheel();
    poller.stop();
    release?.();
    release = undefined;
  }

  function activate() {
    changedAt = performance.now();
    release ??= acquireProMotionBoost();
    if (scroller) poller.start();
  }

  function read(now: number) {
    if (!scroller || destroyed) return;
    const x = vertical() ? 0 : scroller.scrollLeft / dpr - origin();
    const y = horizontalOnly() ? 0 : scroller.scrollTop / dpr - origin();
    const resting = !gesture && x === current.x && y === current.y && now - changedAt >= REST_MS;
    const settled = resting && arrived(x, y);
    if (resting && !settled && destination) {
      changedAt = now;
      write(destination.x, destination.y, true);
    }
    if (settled) {
      destination = undefined;
      idle();
    }
    sample(x, y, now, settled ? 'settled' : 'moving');
    if (settled && !destroyed) options.onSettle?.(current);
  }

  function write(x: number, y: number, smooth: boolean) {
    if (!scroller) return;
    const left = vertical() ? 0 : (origin() + x) * dpr;
    const top = horizontalOnly() ? 0 : (origin() + y) * dpr;
    if (smooth && !prefersReducedMotion() && scroller.scrollTo) {
      scroller.scrollTo({ left, top, behavior: 'smooth' });
    } else {
      scroller.scrollLeft = left;
      scroller.scrollTop = top;
    }
  }

  function scrollToOffset(x: number, y = 0, smooth = true) {
    if (destroyed) return;
    if (scroller) {
      destination = resolve(x, y);
      activate();
      write(x, y, smooth);
      read(performance.now());
    } else {
      sample(x, y, performance.now(), gesture ? 'moving' : 'settled');
      if (!gesture && !destroyed) options.onSettle?.(current);
    }
  }

  function scrollToIndex(index: number, smooth = true) {
    const { x, y } = position(index);
    scrollToOffset(x, y, smooth);
  }

  function begin(id: number, touch: boolean, x: number, y: number) {
    if (gesture || destroyed) return;
    finishWheel();
    gesture = { id, touch, x, y, startX: x, startY: y, startIndex: current.index, dragged: false };
    destination = undefined;
    history.length = 0;
    activate();
    if (scroller) read(changedAt);
    else sample(current.x, current.y, changedAt);
  }

  function move(x: number, y: number) {
    if (!gesture) return;
    if (scroller && !gesture.touch && !gesture.dragged && Math.hypot(x - gesture.startX, y - gesture.startY) < 6) return;
    const dx = vertical() ? 0 : x - gesture.x;
    const dy = horizontalOnly() ? 0 : y - gesture.y;
    gesture.x = x;
    gesture.y = y;
    gesture.dragged ||= Math.hypot(x - gesture.startX, y - gesture.startY) >= 6;
    if (!scroller) {
      sample(current.x + dx, current.y + dy, performance.now());
    } else if (!gesture.touch && gesture.dragged) {
      scroller.style.scrollSnapType = 'none';
      write(current.x - dx, current.y - dy, false);
      read(performance.now());
    }
  }

  function end(x: number, y: number, cancelled: boolean) {
    if (!gesture) return;
    if (!cancelled && (x !== gesture.x || y !== gesture.y)) move(x, y);
    if (!gesture) return;
    const tap = !cancelled && !gesture.dragged;
    const mouseDrag = !gesture.touch && gesture.dragged;
    const { startIndex } = gesture;
    gesture = undefined;
    changedAt = performance.now();
    if (scroller) {
      scroller.style.scrollSnapType = snapType();
      if (cancelled && options.mode === 'dial') scrollToIndex(snaps() ? Math.round(startIndex) : startIndex, false);
      else if (mouseDrag && snapType() !== 'none') scrollToIndex(Math.round(current.index));
      else read(changedAt);
    } else {
      idle();
      sample(current.x, current.y, changedAt, cancelled ? 'cancelled' : 'moving');
      if (!destroyed) options.onSettle?.(current);
    }
    if (tap && !destroyed) options.onTap?.(x, y);
  }

  function touch(event: TouchEvent) {
    for (const point of Array.from(event.changedTouches)) {
      if (event.type === 'touchstart') begin(point.identifier, true, point.clientX, point.clientY);
      else if (gesture?.touch && gesture.id === point.identifier) {
        if (event.type === 'touchmove') move(point.clientX, point.clientY);
        else end(point.clientX, point.clientY, event.type === 'touchcancel');
      }
    }
  }

  function pointer(event: MouseEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return;
    const id = 'pointerId' in event ? Number(event.pointerId) : 0;
    if (event.type.endsWith('down')) {
      if (event.button === 0) begin(id, false, event.clientX, event.clientY);
    } else if (gesture && !gesture.touch && gesture.id === id) {
      if (event.type.endsWith('move')) move(event.clientX, event.clientY);
      else end(event.clientX, event.clientY, event.type === 'pointercancel');
    }
  }

  function wheel(event: WheelEvent) {
    if (!scroller || event.ctrlKey) return;
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2
      ? vertical() ? node.clientHeight : node.clientWidth : 1;
    const dx = horizontalOnly() ? event.deltaX || event.deltaY : event.deltaX;
    const dy = vertical() ? event.deltaY || event.deltaX : event.deltaY;
    if (options.mode === 'dial' && options.snap !== false) {
      window.clearTimeout(wheelTimer);
      scroller.style.scrollSnapType = 'none';
      wheelTimer = window.setTimeout(() => {
        const index = Math.round(current.index);
        finishWheel();
        if (!gesture) scrollToIndex(index);
      }, 80);
    }
    scrollToOffset(current.x + dx * unit, current.y + dy * unit, false);
  }

  function onScroll() {
    if (!poller.isRunning() && scroller) {
      const x = vertical() ? 0 : scroller.scrollLeft / dpr - origin();
      const y = horizontalOnly() ? 0 : scroller.scrollTop / dpr - origin();
      if (x !== current.x || y !== current.y) activate();
    }
  }

  function layout() {
    if (!scroller) return;
    dpr = options.dprScale === false ? 1 : Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    scroller.setAttribute('data-axis', horizontalOnly() ? 'x' : 'y');
    Object.assign(scroller.style, {
      position: 'absolute', inset: '0', width: `calc(100% * ${dpr})`, height: `calc(100% * ${dpr})`,
      transform: `scale(${1 / dpr})`, transformOrigin: '0 0',
      overflowX: vertical() ? 'hidden' : 'auto', overflowY: horizontalOnly() ? 'hidden' : 'auto',
      overscrollBehavior: options.rubberBand === false ? 'none' : 'contain',
      scrollSnapType: snapType(),
    });
    const runway = document.createElement('div');
    const range = (origin() * 2 || (count() - 1) * extent()) * dpr;
    runway.style.position = 'relative';
    runway.style.width = vertical() ? '100%' : `calc(100% + ${range}px)`;
    runway.style.height = horizontalOnly() ? '100%' : `calc(100% + ${range}px)`;
    if (options.mode === 'dial' && options.snap !== false) {
      for (let index = 0; index < count(); index++) {
        const stop = document.createElement('div');
        stop.style.cssText = 'position:absolute;width:1px;height:1px;scroll-snap-align:start';
        stop.style[vertical() ? 'top' : 'left'] = `${index * extent() * dpr}px`;
        runway.append(stop);
      }
    }
    scroller.replaceChildren(runway);
    destination = undefined;
    write(current.x, current.y, false);
  }

  const originalPosition = browser ? node.style.position : '';
  const originalAction = browser ? node.style.touchAction : '';
  const needsPosition = browser && window.getComputedStyle(node).position === 'static';

  function unmount() {
    finishWheel();
    scroller?.removeEventListener('scroll', onScroll);
    scroller?.removeEventListener('wheel', wheel);
    overlay?.remove();
    overlay = scroller = undefined;
    if (needsPosition) node.style.position = originalPosition;
    node.style.touchAction = originalAction;
  }

  function mount() {
    if (options.mode === 'trackpad') {
      node.style.touchAction = 'none';
      return;
    }
    if (needsPosition) node.style.position = 'relative';
    overlay = document.createElement('div');
    overlay.style.cssText = 'position:absolute;inset:0;overflow:clip;user-select:none';
    overlay.setAttribute('aria-hidden', 'true');
    scroller = document.createElement('div');
    scroller.className = 'ios-scroll-ctrl';
    overlay.append(scroller);
    node.append(overlay);
    layout();
    scroller.addEventListener('scroll', onScroll, { passive: true });
    scroller.addEventListener('wheel', wheel, { passive: false });
  }

  function cancel() {
    if (gesture) end(gesture.x, gesture.y, true);
  }

  function visibility() {
    if (document.hidden) cancel();
  }

  const touchEvents = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const;
  const pointers = browser && 'PointerEvent' in window;
  const down = pointers ? 'pointerdown' : 'mousedown';
  const moves = pointers ? ['pointermove', 'pointerup', 'pointercancel'] as const : ['mousemove', 'mouseup'] as const;

  if (browser) {
    mount();
    for (const name of touchEvents) node.addEventListener(name, touch, { passive: true });
    node.addEventListener(down, pointer);
    for (const name of moves) window.addEventListener(name, pointer);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', visibility);
  }

  return {
    scrollToIndex,
    scrollToOffset,
    getSample: () => current,
    update(next) {
      if (destroyed) return;
      const previous = options;
      options = { ...options, ...next };
      if (!browser) return;
      if (previous.mode !== options.mode) {
        unmount();
        mount();
        if (!scroller) poller.stop();
      } else if (previous.itemCount !== options.itemCount || previous.itemExtent !== options.itemExtent ||
          previous.axis !== options.axis || previous.dprScale !== options.dprScale ||
          previous.snap !== options.snap || previous.rubberBand !== options.rubberBand) {
        layout();
      } else return;
      if (scroller) {
        activate();
        read(changedAt);
      } else if (!gesture) idle();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      gesture = undefined;
      idle();
      if (!browser) return;
      unmount();
      for (const name of touchEvents) node.removeEventListener(name, touch);
      node.removeEventListener(down, pointer);
      for (const name of moves) window.removeEventListener(name, pointer);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}

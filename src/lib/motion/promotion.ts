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
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function';
}

export function acquireProMotionBoost(): () => void {
  return () => {};
}

export function createHighRatePoller(_onTick: (now: number) => void, _targetHz = 120): HighRatePollerHandle {
  let running = false;
  return {
    start() {
      running = true;
    },
    stop() {
      running = false;
    },
    isRunning() {
      return running;
    },
  };
}

export function attachScrollController(
  _node: HTMLElement,
  options: ScrollControllerOptions,
): ScrollControllerHandle {
  let current: ScrollControllerSample = {
    x: 0,
    y: 0,
    dx: 0,
    dy: 0,
    vx: 0,
    vy: 0,
    index: options.initialIndex ?? 0,
    pressed: false,
    coasting: false,
    timestamp: 0,
  };
  return {
    scrollToIndex(index: number) {
      current = { ...current, index };
      options.onSample?.(current);
      options.onSettle?.(current);
    },
    scrollToOffset(x: number, y = 0) {
      current = { ...current, x, y };
      options.onSample?.(current);
    },
    getSample() {
      return current;
    },
    update() {},
    destroy() {},
  };
}

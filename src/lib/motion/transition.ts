export interface TiltOptions {
  maxDeg?: number;
  disabled?: boolean;
}

export interface ScrubHandlers {
  onProgress?: (progress: number) => void;
  onCommit: (direction: -1 | 1) => void;
  onTapEdge?: (direction: -1 | 1) => void;
  canStep: (direction: -1 | 1) => boolean;
  isBlocked?: () => boolean;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function observeReducedMotion(callback: (reduced: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    callback(false);
    return () => {};
  }
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  callback(media.matches);
  const listener = (event: MediaQueryListEvent) => callback(event.matches);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

export function tiltCard(_node: HTMLElement, _options: TiltOptions = {}) {
  return {
    update(_next: TiltOptions) {},
    destroy() {},
  };
}

export function attachStageGestures(_node: HTMLElement, _handlers: ScrubHandlers) {
  return {
    update(_next: ScrubHandlers) {},
    destroy() {},
  };
}

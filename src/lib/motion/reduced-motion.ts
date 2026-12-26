import { lightweightReport } from '../report-recovery';

export interface TiltOptions {
  maxDeg?: number;
  disabled?: boolean;
}

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)';

function hasMatchMedia() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function prefersReducedMotion(): boolean {
  return lightweightReport() || (hasMatchMedia() && window.matchMedia(REDUCED_MOTION_QUERY).matches);
}

export function observeReducedMotion(callback: (reduced: boolean) => void): () => void {
  if (lightweightReport() || !hasMatchMedia()) {
    callback(lightweightReport());
    return () => {};
  }
  const media = window.matchMedia(REDUCED_MOTION_QUERY);
  callback(media.matches);
  const listener = (event: MediaQueryListEvent) => callback(event.matches);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

export function tiltCard(node: HTMLElement, options: TiltOptions = {}) {
  let settings = options;
  let reduced = prefersReducedMotion();
  let frame = 0;
  const finePointer = hasMatchMedia() ? window.matchMedia(FINE_POINTER_QUERY) : null;

  const enabled = () => !settings.disabled && !reduced && Boolean(finePointer?.matches);

  const reset = () => {
    cancelAnimationFrame(frame);
    node.style.removeProperty('transform');
    node.style.setProperty('--tilt-gx', '50%');
    node.style.setProperty('--tilt-gy', '50%');
    node.style.setProperty('--tilt-sx', '0px');
    node.style.setProperty('--tilt-sy', '0px');
  };

  const onMove = (event: PointerEvent) => {
    if (!enabled() || event.pointerType !== 'mouse') return;
    const bounds = node.getBoundingClientRect();
    const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    const maxDeg = settings.maxDeg ?? 4;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      node.style.transform = `perspective(900px) rotateX(${((0.5 - y) * 2 * maxDeg).toFixed(2)}deg) rotateY(${((x - 0.5) * 2 * maxDeg).toFixed(2)}deg)`;
      node.style.setProperty('--tilt-gx', `${(x * 100).toFixed(1)}%`);
      node.style.setProperty('--tilt-gy', `${(y * 100).toFixed(1)}%`);
      node.style.setProperty('--tilt-sx', `${((0.5 - x) * 2 * maxDeg * 1.5).toFixed(1)}px`);
      node.style.setProperty('--tilt-sy', `${((0.5 - y) * 2 * maxDeg * 1.5).toFixed(1)}px`);
    });
  };

  const stopObserving = observeReducedMotion((value) => {
    reduced = value;
    if (value) reset();
  });
  const onPointerChange = () => {
    if (!enabled()) reset();
  };

  reset();
  node.addEventListener('pointermove', onMove);
  node.addEventListener('pointerleave', reset);
  finePointer?.addEventListener('change', onPointerChange);

  return {
    update(next: TiltOptions) {
      settings = next;
      if (!enabled()) reset();
    },
    destroy() {
      reset();
      stopObserving();
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerleave', reset);
      finePointer?.removeEventListener('change', onPointerChange);
    },
  };
}

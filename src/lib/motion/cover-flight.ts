import { createSpring, retargetSpring, stepSpring } from '../ui/rida-physics';
import { acquireProMotionBoost } from './promotion';
import type { SpringTuning } from './spring-rig';

export interface FlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CoverFlightOptions {
  src: string;
  from: FlightRect;
  to: () => FlightRect | null;
  fromRadius: number;
  toRadius: number;
  tuning?: SpringTuning;
  vanish?: boolean;
  onLand?: () => void;
}

export interface CoverFlight {
  element: HTMLElement;
  rect: () => FlightRect;
  cancel: () => void;
}

const DEFAULT_TUNING: SpringTuning = { dampingRatio: 0.9, response: 0.52 };
const MAX_STEP_SECONDS = 1 / 30;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function rectOf(element: Element): FlightRect {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

export function isOnScreen(rect: FlightRect) {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.y + rect.height > 0 &&
    rect.y < window.innerHeight &&
    rect.x + rect.width > 0 &&
    rect.x < window.innerWidth
  );
}

export function flyCover(options: CoverFlightOptions): CoverFlight {
  const shell = document.createElement('div');
  const image = document.createElement('img');
  shell.setAttribute('aria-hidden', 'true');
  Object.assign(shell.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '40',
    overflow: 'hidden',
    pointerEvents: 'none',
    willChange: 'transform, width, height, opacity',
    boxShadow: '0 18px 40px -12px rgba(0, 0, 0, 0.6)',
    background: '#100f0e',
  });
  Object.assign(image.style, { display: 'block', width: '100%', height: '100%', objectFit: 'cover' });
  image.src = options.src;
  image.alt = '';
  image.decoding = 'sync';
  shell.append(image);
  document.body.append(shell);

  const spring = createSpring(0);
  retargetSpring(spring, 1, options.tuning ?? DEFAULT_TUNING);
  let current = options.from;
  let last = performance.now();
  let frame = 0;
  let done = false;
  const release = acquireProMotionBoost();

  const paint = (progress: number) => {
    const target = options.to() ?? current;
    current = {
      x: mix(options.from.x, target.x, progress),
      y: mix(options.from.y, target.y, progress),
      width: Math.max(0, mix(options.from.width, target.width, progress)),
      height: Math.max(0, mix(options.from.height, target.height, progress)),
    };
    shell.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
    shell.style.width = `${current.width}px`;
    shell.style.height = `${current.height}px`;
    shell.style.borderRadius = `${mix(options.fromRadius, options.toRadius, Math.min(1, Math.max(0, progress)))}px`;
    if (options.vanish) shell.style.opacity = String(Math.max(0, 1 - progress * progress));
  };

  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    release();
    shell.remove();
  };

  const tick = (now: number) => {
    stepSpring(spring, Math.min(MAX_STEP_SECONDS, Math.max(0, (now - last) / 1000)));
    last = now;
    paint(spring.value);
    if (spring.active) {
      frame = requestAnimationFrame(tick);
      return;
    }
    options.onLand?.();
    finish();
  };

  paint(0);
  frame = requestAnimationFrame(tick);

  return {
    element: shell,
    rect: () => current,
    cancel: finish,
  };
}

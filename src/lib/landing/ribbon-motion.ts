import type { RibbonLayout } from './ribbon-messages';

export interface RibbonCenter {
  x: number;
  y: number;
  stretch: number;
}

interface Sample {
  time: number;
  flow: number;
}

interface Grip {
  pointer: number;
  angle: number | undefined;
  samples: Sample[];
}

const CRUISE_SPEED = 0.085;
const SAMPLE_WINDOW_MS = 90;
const MAX_FLING_SPEED = 4.5;
const MAX_DRAG_SPEED = 14;
const MAX_DRAG_STEP = 0.24;
const SETTLE_SECONDS = 0.52;
const CENTER_RADIUS = 0.16;

function limit(value: number, maximum: number) {
  return Math.max(-maximum, Math.min(maximum, value));
}

function wrap(angle: number) {
  return angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
}

export function angleAround(x: number, y: number, center: RibbonCenter) {
  const dx = (x - center.x) / center.stretch;
  const dy = y - center.y;
  if (Math.hypot(dx, dy) < CENTER_RADIUS) return;
  return Math.atan2(dy, dx);
}

export function projectPointer(
  point: { x: number; y: number } | undefined,
  bounds: Pick<RibbonLayout, 'left' | 'top' | 'width' | 'height'> | undefined,
  center: RibbonCenter,
) {
  if (!point || !bounds?.width || !bounds.height) return { x: 0, y: 0, angle: undefined };
  const x = (point.x - bounds.left) / bounds.width * 2 - 1;
  const y = (point.y - bounds.top) / bounds.height * 2 - 1;
  return { x: limit(x, 1), y: limit(y, 1), angle: angleAround(x * bounds.width / bounds.height, -y, center) };
}

export function createRibbonMotion() {
  let flow = 0;
  let cruise = 0;
  let velocity = 0;
  let grip: Grip | undefined;

  return {
    get flow() {
      return flow;
    },
    get held() {
      return Boolean(grip);
    },
    get coasting() {
      return !grip && velocity !== cruise;
    },
    get cruising() {
      return !grip && velocity === cruise && cruise !== 0;
    },
    setCruising(enabled: boolean) {
      const target = enabled ? CRUISE_SPEED : 0;
      if (velocity === cruise) velocity = target;
      cruise = target;
    },
    stop() {
      grip = undefined;
      velocity = cruise;
    },
    coast(seconds: number) {
      if (grip || seconds <= 0) return;
      const dt = Math.min(seconds, 0.08);
      const decay = Math.exp(-dt / SETTLE_SECONDS);
      const excess = velocity - cruise;
      flow += cruise * dt + excess * SETTLE_SECONDS * (1 - decay);
      velocity = cruise + excess * decay;
      if (Math.abs(velocity - cruise) < 0.004) velocity = cruise;
    },
    grab(pointer: number, angle: number | undefined, time: number) {
      if (!grip) grip = { pointer, angle, samples: [{ time, flow }] };
    },
    rebase(angle: number | undefined) {
      if (!grip || grip.angle === angle) return;
      grip.angle = angle;
      grip.samples = [grip.samples.at(-1)!];
    },
    drag(pointer: number, angle: number | undefined, time: number, flowPerRadian: number) {
      if (!grip || grip.pointer !== pointer) return;
      const previous = grip.samples.at(-1)!;
      if (time < previous.time) return;
      const delta = angle === undefined || grip.angle === undefined ? undefined : wrap(angle - grip.angle);
      if (delta === undefined || Math.abs(delta) > Math.PI / 2) {
        grip.angle = angle;
        grip.samples = [{ time, flow }];
        return;
      }
      if (time === previous.time) return;
      const step = Math.min(MAX_DRAG_STEP, MAX_DRAG_SPEED * (time - previous.time) / 1000);
      flow += limit(delta * flowPerRadian, step);
      grip.angle = angle;
      grip.samples.push({ time, flow });
      while (grip.samples.length > 1 && time - grip.samples[0].time > SAMPLE_WINDOW_MS) grip.samples.shift();
    },
    release(pointer: number, time: number) {
      if (!grip || grip.pointer !== pointer) return;
      const first = grip.samples[0];
      const age = time - grip.samples.at(-1)!.time;
      const elapsed = (time - first.time) / 1000;
      const fling = age >= 0 && age <= SAMPLE_WINDOW_MS && elapsed > 0.008 ? (flow - first.flow) / elapsed : 0;
      velocity = limit(fling, MAX_FLING_SPEED);
      grip = undefined;
    },
  };
}

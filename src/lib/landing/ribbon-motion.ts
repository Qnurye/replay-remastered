export interface RibbonCenter {
  x: number;
  y: number;
  stretch: number;
}

interface Sample {
  time: number;
  flow: number;
}

type Grip =
  | { kind: 'free' }
  | { kind: 'held'; pointer: number; angle: number; samples: Sample[] };

const SAMPLE_WINDOW_MS = 90;
const MAX_VELOCITY = 7;
const SETTLE_SECONDS = 0.52;

function wrap(angle: number) {
  return angle - Math.PI * 2 * Math.round(angle / (Math.PI * 2));
}

export function angleAround(x: number, y: number, center: RibbonCenter) {
  return Math.atan2(y - center.y, (x - center.x) / center.stretch);
}

export function createRibbonMotion() {
  let flow = 0;
  let velocity = 0;
  let grip: Grip = { kind: 'free' };

  return {
    get flow() {
      return flow;
    },
    get held() {
      return grip.kind === 'held';
    },
    get coasting() {
      return grip.kind === 'free' && velocity !== 0;
    },
    stop() {
      grip = { kind: 'free' };
      velocity = 0;
    },
    coast(dt: number) {
      if (grip.kind === 'held') return;
      const decay = Math.exp(-dt / SETTLE_SECONDS);
      flow += velocity * SETTLE_SECONDS * (1 - decay);
      velocity *= decay;
      if (Math.abs(velocity) < 0.004) velocity = 0;
    },
    grab(pointer: number, angle: number, time: number) {
      grip = { kind: 'held', pointer, angle, samples: [{ time, flow }] };
    },
    drag(pointer: number, angle: number, time: number, flowPerRadian: number) {
      if (grip.kind !== 'held' || grip.pointer !== pointer) return;
      flow += wrap(angle - grip.angle) * flowPerRadian;
      grip.angle = angle;
      grip.samples.push({ time, flow });
      while (grip.samples.length > 2 && time - grip.samples[0].time > SAMPLE_WINDOW_MS) grip.samples.shift();
    },
    release(pointer: number, time: number) {
      if (grip.kind !== 'held' || grip.pointer !== pointer) return;
      const first = grip.samples[0];
      const elapsed = (time - first.time) / 1000;
      const fling = elapsed > 0.008 ? (flow - first.flow) / elapsed : 0;
      velocity = time - grip.samples[grip.samples.length - 1].time > SAMPLE_WINDOW_MS
        ? 0
        : Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, fling));
      grip = { kind: 'free' };
    },
  };
}

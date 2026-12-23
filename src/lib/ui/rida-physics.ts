type Tuning = { dampingRatio: number; response: number };
const tap = { dampingRatio: 0.85, response: 0.42 };
const follow = { dampingRatio: 0.75, response: 0.3 };
const grow = { dampingRatio: 0.62, response: 0.33 };
const bloom = { dampingRatio: 1, response: 0.25 };
const unit = (value: number) => Math.min(1, Math.max(0, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function createSpring(value: number) {
  return { value, target: value, velocity: 0, active: false, tuning: tap };
}

type Spring = ReturnType<typeof createSpring>;

export function retargetSpring(s: Spring, target: number, tuning: Tuning) {
  s.target = target;
  s.tuning = tuning;
  s.active = s.value !== target || s.velocity !== 0;
}

export function stepSpring(s: Spring, dt: number, displacement = 0.0001, speed = 0.001) {
  if (!s.active || dt <= 0) return;
  const { response, dampingRatio: z } = s.tuning;
  const omega = 2 * Math.PI / response;
  const decay = z * omega;
  const x = s.value - s.target;
  const v = s.velocity;
  const b = v + decay * x;
  let offset: number;
  if (z > 1) {
    const delta = omega * Math.sqrt(z * z - 1);
    const slow = (x + b / delta) * 0.5 * Math.exp((delta - decay) * dt);
    const fast = (x - b / delta) * 0.5 * Math.exp((-delta - decay) * dt);
    offset = slow + fast;
    s.velocity = delta * (slow - fast) - decay * offset;
  } else {
    const frequency = omega * Math.sqrt(1 - z * z);
    const sine = frequency ? Math.sin(frequency * dt) / frequency : dt;
    const cosine = Math.cos(frequency * dt);
    const envelope = Math.exp(-decay * dt);
    offset = envelope * (x * cosine + b * sine);
    s.velocity = envelope * (b * cosine - x * frequency * frequency * sine) - decay * offset;
  }
  s.active = Math.abs(offset) >= displacement || Math.abs(s.velocity) >= speed;
  s.value = s.active ? s.target + offset : s.target;
  if (!s.active) s.velocity = 0;
}

type Phase = 'resting' | 'rising' | 'waiting' | 'peaked' | 'falling';

export function createLift() {
  return { phase: 'resting' as Phase, value: createSpring(0) };
}

type Lift = ReturnType<typeof createLift>;

export function setLift(lift: Lift, pressed: boolean) {
  if (!pressed && (lift.phase === 'rising' || lift.phase === 'waiting') && lift.value.value < 0.972) {
    lift.phase = 'waiting';
    return;
  }
  lift.phase = pressed ? 'rising' : 'falling';
  retargetSpring(lift.value, Number(pressed), bloom);
}

export function stepLift(lift: Lift, dt: number) {
  stepSpring(lift.value, dt, 0.025, 1);
  if (lift.value.value >= 0.972) {
    if (lift.phase === 'waiting') setLift(lift, false);
    else if (lift.phase === 'rising') lift.phase = 'peaked';
  }
  if (lift.phase === 'falling' && !lift.value.active) lift.phase = 'resting';
}

const neutral = { x: 1, y: 1, drift: 0 };

export function createFlex(position: number) {
  return {
    position, velocity: 0, acceleration: 0, samples: 0,
    scaleX: createSpring(1), scaleY: createSpring(1), drift: createSpring(0),
    goal: neutral, queued: [] as (typeof neutral & { age: number })[],
  };
}

export function stepFlex(f: ReturnType<typeof createFlex>, dt: number, shown: number,
  width: number, height: number, lift: number) {
  if (dt <= 0) return;
  const factor = 1 - 0.7 ** (60 * dt);
  const change = factor * (shown - f.position);
  f.position += change;
  const speed = Math.abs(f.velocity);
  if (f.samples++ === 0) {
    f.velocity = change / dt;
    f.acceleration = (Math.abs(f.velocity) - speed) * 60;
  } else {
    f.velocity = mix(f.velocity, change / dt, factor);
    f.acceleration = mix(f.acceleration, (Math.abs(f.velocity) - speed) / dt, factor);
  }
  const widest = mix(1.125757575757576, 1.15, lift);
  const narrowest = mix(0.8227272727272728, 0.75, lift);
  const tuning = {
    dampingRatio: mix(0.7351515151515151, 0.9, lift),
    response: mix(0.47284848484848485, 0.5, lift),
  };
  const band = (widest - narrowest) / 3;
  function soften(value: number) {
    const bound = Math.min(widest, Math.max(narrowest, value));
    return bound + band * Math.tanh(0.55 * (value - bound) / band);
  }
  const acceleration = f.acceleration / (mix(41.807, 46.296, lift) * height);
  const x = soften(1 + (widest - 1) * acceleration);
  const y = soften(1 - (1 - narrowest) * acceleration);
  for (const sample of f.queued) sample.age += dt;
  while (f.queued.length && f.queued[0].age >= 0.75 / 60) f.goal = f.queued.shift()!;
  f.queued.push({ x, y, drift: -Math.sign(f.velocity) * (x - 1) * width / 2, age: 0 });
  function drive(s: Spring, goal: number, rest: number, scale = 1) {
    retargetSpring(s, goal, tuning);
    stepSpring(s, dt);
    return Math.abs(s.value - rest) < 0.001 * scale && Math.abs(s.velocity) < 0.01 * scale &&
      Math.abs(goal - rest) < 0.001 * scale;
  }
  const settledX = drive(f.scaleX, f.goal.x, 1);
  const settledY = drive(f.scaleY, f.goal.y, 1);
  const settledDrift = drive(f.drift, f.goal.drift, 0, width / 2);
  if (settledX && settledY && settledDrift &&
    f.queued.every(g => Math.abs(g.x - 1) < 0.001 && Math.abs(g.y - 1) < 0.001)) {
    f.scaleX = createSpring(1);
    f.scaleY = createSpring(1);
    f.drift = createSpring(0);
    f.queued.length = 0;
    f.goal = neutral;
  }
}

export function rubberBand(distance: number) {
  return Math.sign(distance) * (1 - 1 / (Math.abs(distance) * 0.12 / 5 + 1)) * 5;
}

export function stretchBar(width: number, height: number, growth: number, x: number, y: number) {
  return {
    x: width / 2 + x / 2, y: height / 2 + y / 2,
    width: (width * (1 + growth * 0.047) + Math.abs(x)) / (1 + Math.abs(y) / height * 0.08),
    height: (height * (1 + growth * 0.073) + Math.abs(y)) / (1 + Math.abs(x) / width * 0.08),
  };
}

function departure(t: number) {
  if (t >= 1) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 24; i++) {
    const s = (low + high) / 2;
    if (s * s * (1.74 - 0.74 * s) < t) low = s;
    else high = s;
  }
  return low * low * (3 - 2 * low);
}

export const SEGMENT_INSET = 3;

export function segmentWidth(width: number, count: number) {
  return (width - 2 * SEGMENT_INSET) / count;
}

export function segmentCenter(width: number, count: number, index: number) {
  return SEGMENT_INSET + (index + 0.5) * segmentWidth(width, count);
}

export function createDockSimulation(width: number, height: number, count: number, index: number, handle = false) {
  const padding = handle ? 0 : SEGMENT_INSET;
  const extent = handle ? width / count : segmentWidth(width, count);
  const start = padding + extent / 2;
  const x = start + index * extent;
  return {
    width, height, count, start, extent, handle, faceHeight: height - 2 * padding,
    x: createSpring(x), lift: createLift(), pressed: false, touchX: x,
    flex: createFlex(x), travel: 0, velocity: 0,
    bar: { grow: createSpring(0), pull: { x: createSpring(0), y: createSpring(0) },
      light: createSpring(0), wait: createSpring(0), lingering: false },
    presence: { pill: 1, lens: 0, following: false, elapsed: 2, from: 0 },
  };
}

type Dock = ReturnType<typeof createDockSimulation>;

export function fitDockSimulation(
  dock: Dock | null, width: number, height: number, count: number, index: number, handle = false,
) {
  if (dock && dock.handle === handle) {
    if (!handle && dock.pressed) return dock;
    if (dock.width === width && dock.height === height && dock.count === count) return dock;
  }
  return createDockSimulation(width, height, count, index, handle);
}

export function targetDock(d: Dock, index: number, tracking = false) {
  retargetSpring(d.x, d.start + index * d.extent, tracking ? follow : tap);
}

export function pressDock(d: Dock, index: number) {
  d.pressed = true;
  d.presence.following = true;
  setLift(d.lift, true);
  targetDock(d, index);
  Object.assign(d.flex, { position: d.handle ? d.travel : d.x.target, velocity: 0, acceleration: 0, samples: 0 });
  retargetSpring(d.bar.grow, 1, grow);
  d.bar.lingering = false;
  retargetSpring(d.bar.light, 1, { dampingRatio: 0.8, response: 0.18 });
}

export function pullDock(d: Dock, x: number, y: number) {
  d.touchX = Math.max(0, Math.min(d.width, x));
  retargetSpring(d.bar.pull.x, rubberBand(x - d.touchX), follow);
  retargetSpring(d.bar.pull.y, rubberBand(y - Math.min(d.height, Math.max(0, y))), follow);
}

export function releaseDock(d: Dock, index: number, dragged = false) {
  d.pressed = false;
  setLift(d.lift, false);
  targetDock(d, index, dragged);
  retargetSpring(d.bar.grow, 0, grow);
  retargetSpring(d.bar.pull.x, 0, grow);
  retargetSpring(d.bar.pull.y, 0, grow);
  d.bar.lingering = d.bar.light.value >= 1;
  d.bar.wait = createSpring(0);
  if (d.bar.lingering) retargetSpring(d.bar.wait, 1, d.bar.light.tuning);
}

function stepPresence(p: Dock['presence'], dt: number, lift: number, falling: boolean, size: number) {
  if (p.following && falling && lift <= 0.5) {
    p.following = false;
    p.elapsed = 0;
    p.from = p.lens;
  }
  if (p.following) {
    p.pill = Math.min(p.pill, Math.max(0, 1 - lift / 0.5));
    p.lens = Math.min(1, p.lens + 24 * dt);
  } else if (p.lens > 0 || p.pill < 1) {
    p.pill = departure(p.elapsed / 0.15);
    p.lens = p.elapsed >= 0.15 && (size <= 0.01 || p.elapsed >= 1.2)
      ? 0 : Math.max(size, p.from * (1 - p.pill));
    p.elapsed += dt;
  }
}

export function isPassiveSelection(dock: Dock) {
  return !dock.handle && !dock.pressed && dock.lift.phase === 'resting';
}

export function advanceDockSimulation(dock: Dock, elapsed: number) {
  const seconds = Math.max(0.001, Math.min(elapsed, isPassiveSelection(dock) ? 0.5 : 0.05));
  const steps = Math.ceil(seconds * 120);
  const dt = seconds / steps;
  let frame = stepDockSimulation(dock, dt);
  for (let i = 1; i < steps; i++) frame = stepDockSimulation(dock, dt);
  return frame;
}

export function stepDockSimulation(d: Dock, dt: number) {
  const { bar, width, height, flex, presence, handle, extent, faceHeight } = d;
  stepLift(d.lift, dt);
  const lift = unit(d.lift.value.value);
  const growth = 1 + lift * 0.18;
  const { light, wait, pull } = bar;
  for (const spring of [d.x, bar.grow, pull.x, pull.y, light, wait]) stepSpring(spring, dt);
  if (!d.pressed && light.target === 1 && (bar.lingering ? wait.value >= 1 : light.value >= 1)) {
    retargetSpring(light, 0, { dampingRatio: 1, response: 0.44 });
    wait.active = false;
  }
  const shown = stretchBar(width, height, bar.grow.value, pull.x.value, pull.y.value);
  const ease = unit(Math.max(shown.width - width * 1.047, shown.height - height * 1.073) / 2);
  const sx = handle ? 1 : mix(1, shown.width / (width * 1.047), ease);
  const sy = handle ? 1 : mix(1, shown.height / (height * 1.073), ease);
  const center = (drift: number) => shown.x + (d.x.value - width / 2 + drift) * (1 + bar.grow.value * 0.047) * sx;
  d.travel += d.velocity * dt;
  stepFlex(flex, dt, handle ? d.travel : center(flex.drift.value), extent * growth, faceHeight, lift);
  const scaleX = growth * flex.scaleX.value;
  const scaleY = growth * flex.scaleY.value;
  stepPresence(presence, dt, lift, d.lift.phase === 'falling', unit((Math.max(scaleX, scaleY) - 1) / 0.18));
  const offset = d.x.value - width / 2 + flex.drift.value;
  return {
    bar: shown, light: light.value, touchX: d.touchX, lift,
    pill: { x: shown.x + offset * shown.width / width, y: shown.y,
      width: extent * scaleX * shown.width / width, height: faceHeight * scaleY * shown.height / height },
    lens: { x: handle ? shown.x + flex.drift.value : center(flex.drift.value), y: shown.y,
      width: extent * scaleX * sx, height: faceHeight * scaleY * sy },
    aspect: scaleX * sx / (scaleY * sy), pillAlpha: presence.pill, lensAlpha: handle ? 1 : presence.lens,
    moving: [d.x, bar.grow, pull.x, pull.y, light, wait, d.lift.value].some(s => s.active) ||
      flex.queued.length > 0 || (presence.following ? presence.lens < 1 : presence.lens > 0 || presence.pill < 1),
  };
}

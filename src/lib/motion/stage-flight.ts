import { createSpring, retargetSpring, stepSpring } from './spring';
import { prefersReducedMotion } from './reduced-motion';
import type { SpringTuning } from './spring-rig';

export interface FramePose {
  x: number;
  opacity: number;
}

export interface FlightPlan {
  xs: number[];
  opacities: number[];
  duration: number;
}

export interface FlightOptions {
  from?: FramePose;
  velocity?: FramePose;
  tuning?: SpringTuning;
  onSettle?: () => void;
}

interface Flight {
  plan: FlightPlan;
  animation: Animation;
}

export const RESTING_POSE: FramePose = { x: 0, opacity: 1 };
const STILL: FramePose = { x: 0, opacity: 0 };
const TURN_TUNING: SpringTuning = { dampingRatio: 1, response: 0.26 };
export const FRAME_SETTLED = 'framesettle';

const SAMPLE_MS = 1000 / 60;
const MAX_SAMPLES = 120;
const X_REST = 0.02;
const X_SPEED = 0.6;
const OPACITY_REST = 0.002;
const OPACITY_SPEED = 0.06;

const flights = new WeakMap<HTMLElement, Flight>();
const held = new WeakMap<HTMLElement, FramePose>();
const exits = new WeakMap<HTMLElement, { top: number; scroll: number }>();

export function pinExitingFrames(
  frames: Iterable<HTMLElement>,
  leaving: HTMLElement | undefined,
  returning: HTMLElement | undefined,
  scroll: number,
) {
  if (leaving) {
    exits.set(leaving, { top: leaving.offsetTop - scroll, scroll });
    leaving.style.height = `${leaving.offsetHeight}px`;
  }
  const destination = returning ? exits.get(returning)?.scroll ?? 0 : 0;
  if (returning) {
    exits.delete(returning);
    returning.style.removeProperty('top');
    returning.style.removeProperty('height');
  }
  for (const frame of frames) {
    const exit = exits.get(frame);
    if (exit) frame.style.top = `${exit.top + destination}px`;
  }
  return destination;
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

function trajectory(from: number, to: number, velocity: number, tuning: SpringTuning, rest: number, speed: number) {
  const spring = createSpring(from);
  spring.velocity = velocity;
  retargetSpring(spring, to, tuning);
  const values = [from];
  while (spring.active && values.length < MAX_SAMPLES) {
    stepSpring(spring, SAMPLE_MS / 1000, rest, speed);
    values.push(spring.value);
  }
  if (values[values.length - 1] !== to) values.push(to);
  return values;
}

export function planFlight(from: FramePose, to: FramePose, velocity: FramePose = STILL, tuning: SpringTuning = TURN_TUNING): FlightPlan {
  const xs = trajectory(from.x, to.x, velocity.x, tuning, X_REST, X_SPEED);
  const opacities = trajectory(from.opacity, to.opacity, velocity.opacity, tuning, OPACITY_REST, OPACITY_SPEED).map(unit);
  const count = Math.max(xs.length, opacities.length, 2);
  while (xs.length < count) xs.push(to.x);
  while (opacities.length < count) opacities.push(unit(to.opacity));
  return { xs, opacities, duration: (count - 1) * SAMPLE_MS };
}

function sample(values: number[], elapsed: number) {
  const position = Math.min(values.length - 1, Math.max(0, elapsed / SAMPLE_MS));
  const index = Math.min(values.length - 2, Math.floor(position));
  return values[index] + (values[index + 1] - values[index]) * (position - index);
}

function slope(values: number[], elapsed: number) {
  if (elapsed >= (values.length - 1) * SAMPLE_MS) return 0;
  const index = Math.min(values.length - 2, Math.max(0, Math.floor(elapsed / SAMPLE_MS)));
  return ((values[index + 1] - values[index]) * 1000) / SAMPLE_MS;
}

export function flightPose(plan: FlightPlan, elapsed: number): FramePose {
  return { x: sample(plan.xs, elapsed), opacity: sample(plan.opacities, elapsed) };
}

export function flightVelocity(plan: FlightPlan, elapsed: number): FramePose {
  return { x: slope(plan.xs, elapsed), opacity: slope(plan.opacities, elapsed) };
}

function poseTransform(x: number) {
  return `translate3d(${x.toFixed(3)}%, 0, 0)`;
}

export function flightKeyframes(plan: FlightPlan): Keyframe[] {
  return plan.xs.map((x, index) => ({ transform: poseTransform(x), opacity: plan.opacities[index].toFixed(4) }));
}

function elapsedOf({ animation }: Flight) {
  return Number(animation.currentTime) || 0;
}

export function framePose(node: HTMLElement): FramePose {
  const flight = flights.get(node);
  return flight ? flightPose(flight.plan, elapsedOf(flight)) : held.get(node) ?? RESTING_POSE;
}

export function frameVelocity(node: HTMLElement): FramePose {
  const flight = flights.get(node);
  return flight ? flightVelocity(flight.plan, elapsedOf(flight)) : STILL;
}

function inscribe(node: HTMLElement, pose: FramePose) {
  if (pose.x === 0 && pose.opacity === 1) {
    held.delete(node);
    node.style.removeProperty('transform');
    node.style.removeProperty('opacity');
    return;
  }
  held.set(node, pose);
  node.style.transform = poseTransform(pose.x);
  node.style.opacity = pose.opacity.toFixed(4);
}

function ground(node: HTMLElement) {
  const flight = flights.get(node);
  if (!flight) return;
  flights.delete(node);
  flight.animation.onfinish = null;
  flight.animation.cancel();
}

export function holdFrame(node: HTMLElement, pose: FramePose = framePose(node)) {
  inscribe(node, pose);
  ground(node);
  return pose;
}

export function flyFrame(node: HTMLElement, to: FramePose, options: FlightOptions = {}) {
  const from = options.from ?? framePose(node);
  const velocity = options.velocity ?? frameVelocity(node);
  const arrive = () => {
    inscribe(node, to);
    ground(node);
    node.dispatchEvent(new Event(FRAME_SETTLED));
    options.onSettle?.();
  };
  if (prefersReducedMotion() || typeof node.animate !== 'function') {
    arrive();
    return 0;
  }
  const plan = planFlight(from, to, velocity, options.tuning);
  const animation = node.animate(flightKeyframes(plan), { duration: plan.duration, easing: 'linear', fill: 'both' });
  const flight = { plan, animation };
  const previous = flights.get(node);
  flights.set(node, flight);
  if (previous) {
    previous.animation.onfinish = null;
    previous.animation.cancel();
  }
  held.delete(node);
  node.style.removeProperty('transform');
  node.style.removeProperty('opacity');
  animation.onfinish = () => {
    if (flights.get(node) === flight) arrive();
  };
  return plan.duration;
}

export function isFlying(node: HTMLElement) {
  return flights.has(node);
}

import { describe, expect, it, vi } from 'vitest';
import {
  flightKeyframes, flightPose, flightVelocity, flyFrame, framePose, frameVelocity, holdFrame, isFlying,
  pinExitingFrames, planFlight, RESTING_POSE,
} from '../stage-flight';

const entering = { x: 14, opacity: 0 };
const leaving = { x: -40, opacity: 0 };

function surface(offsetTop = 0) {
  const animations: Animation[] = [];
  const node = Object.assign(new EventTarget(), {
    offsetTop,
    offsetHeight: 457,
    style: { removeProperty: vi.fn() },
    animate: vi.fn(() => {
      const animation = { currentTime: 0, cancel: vi.fn() } as unknown as Animation;
      animations.push(animation);
      return animation;
    }),
  });
  return { node: node as unknown as HTMLElement, animations };
}

describe('overlapping slides', () => {
  it('keeps the scrolled list in place while its replacement starts at the top', () => {
    const { node } = surface();
    const scroll = pinExitingFrames([node], node, undefined, 102);
    expect(scroll).toBe(0);
    expect(node.style.top).toBe('-102px');
    expect(node.style.height).toBe('457px');
  });

  it('restores a reversed slide and keeps both other exits at their viewport positions', () => {
    const list = surface().node;
    const centered = surface(65).node;
    const latest = surface(12).node;
    pinExitingFrames([list], list, undefined, 102);
    pinExitingFrames([list, centered], centered, undefined, 0);
    expect(centered.style.top).toBe('65px');
    const scroll = pinExitingFrames([list, centered, latest], latest, list, 0);
    expect(scroll).toBe(102);
    expect(list.style.removeProperty).toHaveBeenCalledWith('top');
    expect(list.style.removeProperty).toHaveBeenCalledWith('height');
    expect(parseFloat(centered.style.top) - scroll).toBe(65);
    expect(parseFloat(latest.style.top) - scroll).toBe(12);
  });
});

describe('compositor flights', () => {
  it('samples the same piecewise linear motion as the keyframes, including both endpoints', () => {
    const plan = planFlight(entering, RESTING_POSE);
    expect(flightPose(plan, -1)).toEqual(entering);
    expect(flightPose(plan, plan.duration + 1)).toEqual(RESTING_POSE);
    expect(flightVelocity(plan, plan.duration)).toEqual({ x: 0, opacity: 0 });
    const keys = flightKeyframes(plan);
    expect(keys.every(key => Object.keys(key).join() === 'transform,opacity')).toBe(true);
    expect(flightPose(plan, 1000 / 120).x).toBeCloseTo((plan.xs[0] + plan.xs[1]) / 2);
  });

  it('retargets from the visible position and velocity without completing the cancelled exit', () => {
    const { node, animations } = surface();
    const retire = vi.fn();
    flyFrame(node, leaving, { onSettle: retire });
    animations[0].currentTime = 38;
    const pose = framePose(node);
    const velocity = frameVelocity(node);
    expect(velocity.x).toBeLessThan(0);
    flyFrame(node, RESTING_POSE);
    expect(animations[0].cancel).toHaveBeenCalledOnce();
    expect(animations[0].onfinish).toBeNull();
    expect(framePose(node)).toEqual(pose);
    animations[1].currentTime = 10;
    expect(framePose(node).x).toBeLessThan(pose.x);
    expect(retire).not.toHaveBeenCalled();
  });

  it('holds the exact sampled pose until a new settle finishes', () => {
    const { node, animations } = surface();
    flyFrame(node, RESTING_POSE, { from: entering });
    animations[0].currentTime = 80;
    const pose = framePose(node);
    holdFrame(node);
    expect(isFlying(node)).toBe(false);
    expect(framePose(node)).toEqual(pose);
    flyFrame(node, RESTING_POSE);
    animations[1].onfinish?.({} as AnimationPlaybackEvent);
    expect(framePose(node)).toEqual(RESTING_POSE);
    expect(isFlying(node)).toBe(false);
  });
});

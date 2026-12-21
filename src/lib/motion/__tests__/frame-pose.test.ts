import { afterEach, describe, expect, it, vi } from 'vitest';
import { blendPose, framePose, poseStyle, RESTING_POSE, seizeFrame } from '../transition';

function frame(transform: string, opacity: string, width = 400) {
  const animations = [{ cancel: vi.fn() }, { cancel: vi.fn() }];
  const node = { offsetWidth: width, style: { transform, opacity }, getAnimations: () => animations };
  vi.stubGlobal('getComputedStyle', (element: typeof node) => element.style);
  return { node: node as unknown as HTMLElement, animations };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('frame pose', () => {
  it.each([
    ['matrix(1, 0, 0, 1, 56, 0)', 14],
    ['matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -160, 0, 0, 1)', -40],
    ['none', 0],
  ])('reads %s as a share of the frame width', (transform, x) => {
    expect(framePose(frame(transform, '0.35').node)).toEqual({ x, opacity: 0.35 });
  });

  it('holds a frame where it is and stops whatever was moving it', () => {
    const { node, animations } = frame('matrix(1, 0, 0, 1, 20, 0)', '0.6');
    expect(seizeFrame(node)).toEqual({ x: 5, opacity: 0.6 });
    for (const animation of animations) expect(animation.cancel).toHaveBeenCalledOnce();
  });

  it('starts an interrupted frame from its live pose and ends at the target', () => {
    const live = { x: 9.8, opacity: 0.3 };
    const exit = { x: -40, opacity: 0 };
    expect(poseStyle(blendPose(exit, live, 1))).toBe('transform: translate3d(9.80%, 0, 0); opacity: 0.300');
    expect(poseStyle(blendPose(exit, live, 0))).toBe('transform: translate3d(-40.00%, 0, 0); opacity: 0.000');
    expect(poseStyle(blendPose(live, RESTING_POSE, 0.5))).toBe('transform: translate3d(4.90%, 0, 0); opacity: 0.650');
  });
});

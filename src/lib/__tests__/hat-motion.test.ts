import { expect, it } from 'vitest';
import { hatFlight, restingHat, treePose } from '../landing/hat-motion';

const branch = { left: 247, top: 7, width: 22, height: 18 };

it.each([
  { left: 15, top: 288, width: 55, height: 44 },
  { left: 382, top: 341, width: 80, height: 64 },
])('aligns the small hat with the tree and lands in the title slot at $width px', home => {
  const tree = treePose(home, branch);
  expect(home.width * tree.scale).toBeCloseTo(branch.width);
  expect(home.left + home.width / 2 + tree.x).toEqual(branch.left + branch.width / 2);
  expect(home.top + home.height / 2 + tree.y).toEqual(branch.top + branch.height / 2);
  const drop = hatFlight(tree, restingHat, true);
  const back = hatFlight(restingHat, tree, false);
  expect(drop.poses[0]).toEqual(tree);
  expect(drop.poses.at(-1)).toEqual(restingHat);
  expect(back.poses[0]).toEqual(drop.poses.at(-1));
  expect(back.poses.at(-1)).toEqual(drop.poses[0]);
  expect(back.duration).toBeLessThan(drop.duration);
});

it('returns directly from a dragged or interrupted position without leaving the two endpoints', () => {
  const held = { x: 150, y: 85, scale: 0.8, angle: -8 };
  const tree = { x: 245, y: -200, scale: 0.35, angle: 0 };
  const { poses } = hatFlight(held, tree, false);
  expect(poses[0]).toEqual(held);
  expect(poses.at(-1)).toEqual(tree);
  expect(poses.slice(1).every(({ x, y, scale }, i) =>
    x >= poses[i].x && y <= poses[i].y && scale <= poses[i].scale)).toBe(true);
});

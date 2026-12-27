import { expect, it } from 'vitest';
import { hatFlight, recoverHat, restingHat, treePose } from '../landing/hat-motion';

const branch = { left: 244, top: 14, width: 18, height: 14.45 };

it.each([
  { left: 15, top: 288, width: 55, height: 44 },
  { left: 382, top: 341, width: 80, height: 64 },
])('spins along an arc between the two measured hat positions at $width px', home => {
  const tree = treePose(home, branch);
  expect(home.width * tree.scale).toBeCloseTo(branch.width);
  expect(home.left + home.width / 2 + tree.x).toBeCloseTo(branch.left + branch.width / 2);
  expect(home.top + home.height / 2 + tree.y).toBeCloseTo(branch.top + branch.height / 2);
  const drop = hatFlight(tree, restingHat, true, home.width);
  const back = hatFlight(restingHat, tree, false, home.width);
  expect(back.duration).toBeLessThan(drop.duration);
  const descent = drop.keys.slice(1, -4);
  expect(descent.at(-1)!.offset * drop.duration).toBeLessThan(500);
  const speeds = descent.slice(1).map((key, i) => key.pose.y - descent[i].pose.y);
  expect(speeds.every((speed, i) => !i || speed > speeds[i - 1])).toBe(true);
  for (const [flight, from, to] of [[drop, tree, restingHat], [back, restingHat, tree]] as const) {
    expect(flight.keys[0].pose).toEqual(from);
    expect(flight.keys[0].offset).toBe(0);
    expect(flight.keys.at(-1)!.offset).toBe(1);
    expect(flight.keys.slice(1).every((key, i) => key.offset > flight.keys[i].offset)).toBe(true);
    const finish = flight.keys.at(-1)!.pose;
    expect(Math.abs(finish.angle)).toBe(360);
    expect({ ...finish, angle: 0 }).toEqual(to);
    const poses = flight.keys.map(k => k.pose);
    expect(poses.some(p => Math.abs(p.angle) > 150 && Math.abs(p.angle) < 210)).toBe(true);
    expect(poses.at(-4)!.stretch).toBeLessThan(1);
    expect(poses.at(-3)!.y).toBeLessThan(to.y);
  }
});

it('clears the masthead before crossing a short landscape screen in either direction', () => {
  const tree = { x: 218, y: -46, angle: 0, scale: 18 / 42 };
  const drop = hatFlight(tree, restingHat, true, 42);
  const back = hatFlight(restingHat, tree, false, 42);
  for (const { keys } of [drop, back]) {
    const underTitle = keys.filter(key => key.pose.x <= tree.x - 38);
    expect(underTitle.length).toBeGreaterThan(0);
    expect(underTitle.every(key => key.pose.y > tree.y + 30)).toBe(true);
  }
});

it('springs back from the exact pose of an interrupted drag with a small overshoot', () => {
  const held = { x: 185, y: 126, angle: -16, scale: 0.91, stretch: 1.03 };
  const { keys, duration } = recoverHat(held);
  expect(keys[0].pose).toEqual(held);
  expect(keys[1].pose.x).toBeLessThan(0);
  expect(keys[1].pose.y).toBeLessThan(0);
  expect(Math.hypot(keys[1].pose.x, keys[1].pose.y)).toBeCloseTo(7);
  expect(keys.at(-1)!.pose).toEqual(restingHat);
  expect(duration).toBeGreaterThan(200);
  expect(duration).toBeLessThan(450);
});

it('matches a flick direction and preserves the pose on a reversal', () => {
  const held = { x: 150, y: 85, scale: 0.8, angle: -8, stretch: 0.92 };
  const tree = { x: 245, y: -280, scale: 0.35, angle: 0 };
  const left = hatFlight(held, tree, false, 58, -1.8);
  const right = hatFlight(held, tree, false, 58, 1.8);
  expect(left.keys.at(-1)!.pose.angle).toBe(-720);
  expect(right.keys.at(-1)!.pose.angle).toBe(720);
  expect(left.keys[6].pose.x).toBeLessThan(right.keys[6].pose.x);
  expect(left.keys[0].pose).toEqual(held);
  const halfway = right.keys[Math.floor(right.keys.length / 2)].pose;
  expect(hatFlight(halfway, restingHat, true, 58).keys[0].pose).toEqual(halfway);
});

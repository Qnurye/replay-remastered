export interface HatPose {
  x: number;
  y: number;
  angle: number;
  scale: number;
}

type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

export const restingHat: HatPose = { x: 0, y: 0, angle: 0, scale: 1 };

export function treePose(home: Bounds, branch: Bounds): HatPose {
  return {
    x: branch.left - home.left + (branch.width - home.width) / 2,
    y: branch.top - home.top + (branch.height - home.height) / 2,
    scale: branch.width / home.width,
    angle: 0,
  };
}

export function hatTransform({ x, y, angle, scale }: HatPose) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg) scale(${scale})`;
}

export function hatFlight(from: HatPose, to: HatPose, falling: boolean) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const duration = Math.min(620, 210 + Math.sqrt(distance) * 18) * (falling ? 1 : 0.78);
  const tilt = Math.sign(dx) * Math.min(14, distance / 16);
  const steps = 32;
  const poses = Array.from({ length: steps + 1 }, (_, index) => {
    if (index === 0) return from;
    if (index === steps) return to;
    const t = index / steps;
    const smooth = t * t * (3 - 2 * t);
    const drop = t * (0.7 + t * (1.4 - 1.1 * t));
    const lift = t * (1.3 - 0.3 * t);
    return {
      x: from.x + dx * smooth,
      y: from.y + dy * (falling ? drop : lift),
      angle: from.angle * (1 - smooth) + to.angle * smooth + tilt * Math.sin(Math.PI * t),
      scale: from.scale + (to.scale - from.scale) * smooth,
    };
  });
  return { poses, duration };
}

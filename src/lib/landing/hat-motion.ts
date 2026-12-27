export interface HatPose {
  x: number;
  y: number;
  angle: number;
  scale: number;
  stretch?: number;
}

type Bounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type FlightKey = { pose: HatPose; offset: number; easing: string };

export const restingHat: HatPose = { x: 0, y: 0, angle: 0, scale: 1 };

export function treePose(home: Bounds, branch: Bounds): HatPose {
  return {
    x: branch.left - home.left + (branch.width - home.width) / 2,
    y: branch.top - home.top + (branch.height - home.height) / 2,
    scale: branch.width / home.width,
    angle: 0,
  };
}

export function hatTransform({ x, y, angle, scale, stretch = 1 }: HatPose) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg) scale(${scale}, ${scale * stretch})`;
}

function bezier(a: number, b: number, c: number, d: number, t: number) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}

export function recoverHat(from: HatPose) {
  const distance = Math.hypot(from.x, from.y);
  const rebound = Math.min(0.05, 7 / Math.max(1, distance));
  const keys: FlightKey[] = [
    { pose: from, offset: 0, easing: 'cubic-bezier(.24,.58,.3,1)' },
    {
      pose: { ...restingHat, x: -from.x * rebound, y: -from.y * rebound, angle: -from.angle * 0.08 },
      offset: 0.7,
      easing: 'cubic-bezier(.34,0,.26,1)',
    },
    { pose: restingHat, offset: 1, easing: 'linear' },
  ];
  return { keys, duration: Math.min(460, 165 + Math.sqrt(distance) * 12) };
}

export function hatFlight(from: HatPose, to: HatPose, falling: boolean, width: number, flick = 0) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const strength = Math.min(1, distance / 160);
  const direction = Math.sign(Math.abs(flick) > 0.4 ? flick : dx) || (falling ? -1 : 1);
  const turns = distance < 60 ? 0 : direction * (Math.abs(flick) > 1.4 && distance > 320 ? 2 : 1);
  const finish = { ...to, angle: to.angle + turns * 360 };
  const windup = strength * (falling ? 44 : 38) / (1 + Math.abs(flick));
  const airtime = Math.min(495, 104 + Math.sqrt(distance) * (falling ? 16 : 15)) + (Math.abs(turns) === 2 ? 65 : 0);
  const recovery = (falling ? 196 : 165) * strength;
  const duration = windup + airtime + recovery;
  const keys: FlightKey[] = [];
  const at = (time: number, pose: HatPose, easing = 'linear') => keys.push({ pose, offset: time / duration, easing });
  const release = {
    x: from.x,
    y: from.y + width * from.scale * 0.04 * strength,
    angle: from.angle - direction * strength * 12,
    scale: from.scale * (1 + 0.055 * strength),
    stretch: 1 - 0.18 * strength,
  };
  if (windup) at(0, from, 'cubic-bezier(.28,0,.63,1)');
  at(windup, release);

  const travelY = to.y - release.y;
  const height = Math.abs(travelY);
  const headerClearance = Math.max(0, Math.min(height * 1.1, (220 - height) / 3));
  const lift = Math.min(18, height * 0.085);
  const throwX = Math.max(-95, Math.min(95, flick * 54));
  const cx1 = falling ? from.x : from.x + dx * 0.36 + throwX;
  const cy1 = release.y + (falling ? travelY * 0.12 + headerClearance : travelY * 0.61 + headerClearance / 2);
  const cx2 = to.x + (falling ? -0.09 * dx : Math.sign(dx) * Math.min(38, Math.abs(dx) * 0.21));
  const cy2 = falling ? release.y + travelY * 0.45 + headerClearance * 0.4 : to.y - lift + headerClearance;
  const impact = direction * strength * (falling ? 11 : 15);
  const steps = Math.ceil(airtime / 15);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const arc = Math.sin(Math.PI * t);
    const spin = bezier(0, 0.14, 0.78, 1, t);
    const growth = falling ? bezier(0, 0.18, 1, 1, t) : bezier(0, 0.45, 1, 1, t);
    at(windup + t * airtime, {
      x: bezier(release.x, cx1, cx2, to.x, t),
      y: bezier(release.y, cy1, cy2, to.y, t),
      angle: release.angle + (finish.angle + impact - release.angle) * spin,
      scale: release.scale + (to.scale - release.scale) * growth,
      stretch: 1 + (release.stretch - 1) * (1 - t) ** 9 + 0.07 * arc * strength,
    });
  }

  const size = width * to.scale * strength;
  if (recovery) {
    const land = (t: number, dy: number, tilt: number, squash: number, easing: string) => {
      at(windup + airtime + t * recovery, {
        ...finish,
        y: to.y + dy * size,
        angle: finish.angle + impact * tilt,
        scale: to.scale * (1 + squash * 0.36 * strength),
        stretch: 1 - squash * strength,
      }, easing);
    };
    land(0.16, 0.043, 0.62, 0.2, 'cubic-bezier(.16,.66,.36,1)');
    land(0.5, -0.108, -0.52, -0.055, 'cubic-bezier(.48,0,.84,.46)');
    land(0.77, 0.009, 0.13, 0.05, 'cubic-bezier(.16,1,.3,1)');
    at(duration, finish);
  }
  return { keys, duration };
}

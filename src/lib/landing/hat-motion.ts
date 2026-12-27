export interface HatPose {
  x: number;
  y: number;
  angle: number;
}

export const restingHat: HatPose = { x: 0, y: 0, angle: 0 };

export function hatTransform({ x, y, angle }: HatPose, sx = 1, sy = sx) {
  return `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg) scale(${sx}, ${sy})`;
}

export function hatFlight(
  home: Pick<DOMRect, 'left' | 'bottom' | 'width' | 'height'>,
  viewportWidth: number,
  start: HatPose,
  flick: { x: number; y: number } | null,
) {
  const { width, height } = home;
  const center = home.left + width / 2;
  const inward = center < viewportWidth / 2 ? 1 : -1;
  const fly = !flick || Math.hypot(flick.x, flick.y) >= 0.65;
  const frames: { offset: number; transform: string }[] = [];
  const at = (ms: number, x: number, y: number, angle: number, sx = 1, sy = sx) => {
    frames.push({ offset: ms, transform: hatTransform({ x, y, angle }, sx, sy) });
  };
  let landing: number;

  if (fly) {
    const direction = flick && Math.abs(flick.x) > 0.3 ? Math.sign(flick.x) : inward;
    const ceiling = -home.bottom - width;
    const launchY = start.y + height * 0.08;
    const rise = Math.min(580, 300 + Math.max(0, start.y - ceiling) * 0.34);
    const distance = Math.min(viewportWidth * 0.36, width * 3.2 + Math.abs(flick?.x ?? 0) * 80);
    const returnX = inward * Math.min(width * 1.25, viewportWidth * 0.21);
    const descent = Math.min(1020, 520 + home.bottom * 0.95);
    const reentry = rise + 330;
    landing = reentry + descent;
    at(0, start.x, start.y, start.angle, flick ? 1.07 : 1);
    at(55, start.x, launchY, start.angle - 9 * direction, 1.1, 0.83);
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      const x = start.x + direction * distance * t;
      const y = launchY + (ceiling - launchY) * t * (1.72 - 0.72 * t);
      at(55 + (rise - 55) * t, x, y, start.angle + direction * (350 * t - 9), 1.08 - 0.18 * t);
    }
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const sway = Math.sin(t * 2 * Math.PI);
      const x = returnX * (1 - t + 0.46 * sway);
      const y = ceiling * (1 - Math.pow(t, 1.54));
      const angle = inward * (22 * Math.sin(2 * Math.PI * t - 0.65) + 7);
      at(reentry + descent * t, x, y, angle, 0.94 + 0.06 * t);
    }
  } else {
    const distance = Math.hypot(start.x, start.y);
    landing = Math.min(660, 260 + distance * 0.76);
    const arc = Math.min(145, height * 0.6 + distance * 0.2);
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = start.x * (1 - t * t * (3 - 2 * t));
      const y = start.y * (1 - t) - arc * 4 * t * (1 - t);
      at(landing * t, x, y, start.angle * (1 - t) - 12 * inward * Math.sin(Math.PI * t), 1.07 - t * 0.07);
    }
  }

  const bounce = fly ? 1 : 0.66;
  at(landing + 48, 0, 0.1 * height * bounce, 4 * inward, 1 + 0.13 * bounce, 1 - 0.2 * bounce);
  at(landing + 115, 0, -0.17 * height * bounce, -5 * inward, 0.98, 1.04);
  at(landing + 155, 0, -0.21 * height * bounce, -7 * inward);
  at(landing + 195, 0, -0.17 * height * bounce, -4 * inward);
  at(landing + 268, 0, 0.035 * height * bounce, 2 * inward, 1.05, 0.93);
  at(landing + 340, 0, -0.05 * height * bounce, -2 * inward);
  const duration = landing + 445;
  at(duration, 0, 0, 0);
  for (const frame of frames) frame.offset /= duration;
  return { frames, duration, landing, fly };
}

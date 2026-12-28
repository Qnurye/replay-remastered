const ARC = 0.5523;
const AXIS_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function yearShare(year: number, first: number, last: number) {
  return last > first ? clamp((year - first) / (last - first), 0, 1) : 0.5;
}

export function axisYears(first: number, last: number, width: number, spacing: number) {
  if (last <= first) return [first];
  const perYear = width / (last - first);
  const step = AXIS_STEPS.find(years => years * perYear >= spacing);
  if (!step) return [first, last];
  const years = [first];
  for (let year = Math.ceil(first / step) * step; year < last; year += step) {
    if ((year - first) * perYear >= spacing && (last - year) * perYear >= spacing) years.push(year);
  }
  return [...years, last];
}

export function handleSpan(center: number, handle: number, width: number, shoulder: number) {
  const size = Math.min(handle, width);
  const left = clamp(center - size / 2, 0, width - size);
  const right = left + size;
  return { left: left < shoulder ? 0 : left, right: width - right < shoulder ? width : right };
}

export interface Peninsula {
  width: number;
  height: number;
  shore: number;
  rise: number;
  left: number;
  right: number;
  radius: number;
  crown: number;
  flare: { x: number; y: number };
}

export function peninsulaPath({ width, height, shore, rise, left, right, radius, crown, flare }: Peninsula) {
  const top = shore - rise;
  const cap = Math.min(crown, rise / 2, (right - left) / 2);
  const bank = (room: number) => {
    const share = Math.min(1, Math.max(0, room) / (radius + flare.x));
    return { corner: radius * share, x: flare.x * share, y: Math.min(flare.y, rise - cap) * share };
  };
  const west = bank(left);
  const east = bank(width - right);
  const n = (value: number) => String(Math.round(value * 100) / 100);
  let x = 0;
  let y = height - radius;
  const parts = [`M${n(x)} ${n(y)}`];
  const line = (toX: number, toY: number) => {
    x = toX;
    y = toY;
    parts.push(`L${n(x)} ${n(y)}`);
  };
  const turn = (toX: number, toY: number, vertical: boolean) => {
    const dx = (toX - x) * ARC;
    const dy = (toY - y) * ARC;
    const near = vertical ? [x, y + dy] : [x + dx, y];
    const far = vertical ? [toX - dx, toY] : [toX, toY - dy];
    parts.push(`C${[...near, ...far, toX, toY].map(n).join(' ')}`);
    x = toX;
    y = toY;
  };
  line(0, shore + west.corner);
  turn(west.corner, shore, true);
  line(left - west.x, shore);
  turn(left, shore - west.y, false);
  line(left, top + cap);
  turn(left + cap, top, true);
  line(right - cap, top);
  turn(right, top + cap, false);
  line(right, shore - east.y);
  turn(right + east.x, shore, true);
  line(width - east.corner, shore);
  turn(width, shore + east.corner, false);
  line(width, height - radius);
  turn(width - radius, height, true);
  line(radius, height);
  turn(0, height - radius, false);
  return parts.join('') + 'Z';
}

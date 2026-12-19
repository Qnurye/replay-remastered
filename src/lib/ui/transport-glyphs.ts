export type Corner = readonly [x: number, y: number, radius: number];

type Shape = readonly Corner[];

const PLAY: readonly Shape[] = [
  [
    [6.2, 4, 2.4],
    [15.3, 8.71, 0],
    [15.3, 19.29, 0],
    [6.2, 24, 2.4],
  ],
  [
    [15, 8.55, 0],
    [23.8, 13.1, 2],
    [23.8, 14.9, 2],
    [15, 19.45, 0],
  ],
];

const PAUSE: readonly Shape[] = [
  [
    [6.6, 4, 1.7],
    [12.2, 4, 1.7],
    [12.2, 24, 1.7],
    [6.6, 24, 1.7],
  ],
  [
    [15.8, 4, 1.7],
    [21.4, 4, 1.7],
    [21.4, 24, 1.7],
    [15.8, 24, 1.7],
  ],
];

const SKIP_WIDTH = 14;
const SKIP_HALF_HEIGHT = 8;
const SKIP_BACK = 2;
const SKIP_MID_Y = 10;

export const PLAY_PAUSE_VIEWBOX = '0 0 28 28';
export const SKIP_VIEWBOX = '0 0 32 20';

const format = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
};

const point = (x: number, y: number) => `${format(x)} ${format(y)}`;

export function roundedPolygon(corners: Shape): string {
  const count = corners.length;
  let path = '';
  for (let index = 0; index < count; index += 1) {
    const [x, y, radius] = corners[index];
    const [px, py] = corners[(index + count - 1) % count];
    const [nx, ny] = corners[(index + 1) % count];
    const inbound = Math.hypot(px - x, py - y);
    const outbound = Math.hypot(nx - x, ny - y);
    const enter = inbound ? Math.min(radius, inbound / 2) / inbound : 0;
    const leave = outbound ? Math.min(radius, outbound / 2) / outbound : 0;
    path += `${index ? 'L' : 'M'}${point(x + (px - x) * enter, y + (py - y) * enter)}`;
    path += `Q${point(x, y)} ${point(x + (nx - x) * leave, y + (ny - y) * leave)}`;
  }
  return `${path}Z`;
}

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

function blend(from: Shape, to: Shape, amount: number): Shape {
  return from.map(([x, y, r], index) => {
    const [tx, ty, tr] = to[index];
    return [mix(x, tx, amount), mix(y, ty, amount), Math.max(0, mix(r, tr, amount))] as const;
  });
}

export function playPausePath(pause: number): string {
  return PLAY.map((shape, index) => roundedPolygon(blend(shape, PAUSE[index], pause))).join('');
}

function skipTriangle(back: number, scale: number): Shape {
  const width = SKIP_WIDTH * scale;
  const half = SKIP_HALF_HEIGHT * scale;
  const tip = 0.8 * scale;
  return [
    [back, SKIP_MID_Y - half, 1.8 * scale],
    [back + width, SKIP_MID_Y - tip, 1.6 * scale],
    [back + width, SKIP_MID_Y + tip, 1.6 * scale],
    [back, SKIP_MID_Y + half, 1.8 * scale],
  ];
}

export function skipPath(advance: number): string {
  const phase = advance - Math.floor(advance);
  const front = SKIP_BACK + SKIP_WIDTH * 2;
  const triangles = [
    skipTriangle(SKIP_BACK, phase),
    skipTriangle(SKIP_BACK + SKIP_WIDTH * phase, 1),
    skipTriangle(front - SKIP_WIDTH * (1 - phase), 1 - phase),
  ];
  return triangles
    .filter((shape) => shape[1][0] - shape[0][0] > 0.05)
    .map(roundedPolygon)
    .join('');
}

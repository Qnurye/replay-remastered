export interface StreamBand {
  path: string;
  label: { month: number; x: number; y: number; room: number };
}

const MONTHS = 12;

const monthX = (month: number, width: number) => month / (MONTHS - 1) * width;

function boundary(edges: readonly number[], width: number, height: number) {
  return edges.map((edge, month) => [monthX(month, width), height * (1 - edge)] as const);
}

function bump(points: ReadonlyArray<readonly [number, number]>) {
  let path = '';
  for (let index = 1; index < points.length; index++) {
    const [x0, y0] = points[index - 1];
    const [x1, y1] = points[index];
    const middle = ((x0 + x1) / 2).toFixed(2);
    path += ` C${middle} ${y0.toFixed(2)} ${middle} ${y1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  return path;
}

function labelPosition(lower: number[], upper: number[]) {
  let best = { month: 0, middle: 0, room: 0 };
  for (const span of [5, 3, 1]) {
    for (let start = 0; start <= MONTHS - span; start++) {
      const end = start + span;
      const floor = Math.max(...lower.slice(start, end));
      const ceiling = Math.min(...upper.slice(start, end));
      const room = ceiling - floor;
      if (room > best.room) best = { month: start + (span - 1) / 2, middle: (floor + ceiling) / 2, room };
    }
    if (best.room >= 0.06) break;
  }
  return best;
}

export function streamBands(layers: readonly (readonly number[])[], width: number, height: number): StreamBand[] {
  const floor = Array.from({ length: MONTHS }, (_, month) =>
    Math.max(0, 1 - layers.reduce((sum, share) => sum + (share[month] ?? 0), 0)) / 2);
  return layers.map(share => {
    const lower = [...floor];
    const upper = lower.map((edge, month) => edge + (share[month] ?? 0));
    for (let month = 0; month < MONTHS; month++) floor[month] = upper[month];
    const top = boundary(upper, width, height);
    const bottom = boundary(lower, width, height).reverse();
    const path = `M${top[0][0].toFixed(2)} ${top[0][1].toFixed(2)}${bump(top)} L${bottom[0][0].toFixed(2)} ${bottom[0][1].toFixed(2)}${bump(bottom)} Z`;
    const { month, middle, room } = labelPosition(lower, upper);
    return {
      path,
      label: {
        month,
        x: monthX(month, width),
        y: height * (1 - middle),
        room: room * height,
      },
    };
  });
}

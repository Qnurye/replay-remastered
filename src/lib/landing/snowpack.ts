export interface Snowbank {
  left: number;
  edge: number[];
  depth: Float32Array;
  limit: number;
  button: boolean;
  changed: boolean;
}

export function snowbank(left: number, edge: number[], limit: number, button = false): Snowbank {
  return { left, edge, depth: new Float32Array(edge.length), limit, button, changed: false };
}

function capacity(bank: Snowbank, index: number) {
  if (!bank.button) return bank.limit;
  const x = bank.left + index;
  const taper = Math.min(1, (index + 1) / 9, (bank.edge.length - index) / 9);
  const drift = 0.7 + 0.18 * Math.sin(x / 11) + 0.12 * Math.sin(x / 4) + 0.06 * Math.cos(x / 2.5);
  return bank.limit * taper * Math.min(1, drift);
}

export function deposit(bank: Snowbank, at: number, radius: number) {
  const { depth, limit } = bank;
  const spread = 2.5 + radius * 2.4;
  const start = Math.max(0, Math.ceil(at - spread));
  const end = Math.min(depth.length - 1, Math.floor(at + spread));
  for (let i = start; i <= end; i++) {
    const mound = Math.sqrt(Math.max(0, 1 - ((i - at) / spread) ** 2));
    const amount = (0.34 + radius * 0.55) * mound;
    depth[i] = Math.min(capacity(bank, i), depth[i] + amount);
  }
  bank.changed = true;
  if (bank.button || depth[at] < limit - 0.01) return false;
  for (let i = start; i <= end; i++) {
    depth[i] *= 0.14 + 0.86 * ((i - at) / spread) ** 2;
  }
  return true;
}

function melt(bank: Snowbank, dt: number) {
  const { depth, limit } = bank;
  const rate = bank.button ? 1.35 : 1.6;
  let remaining = false;
  for (let i = 0; i < depth.length; i++) {
    if (!depth[i]) continue;
    const exposure = 1 + 0.12 * Math.sin((bank.left + i) / 5);
    depth[i] = Math.max(0, depth[i] - dt * exposure * (depth[i] * rate + limit * 0.16));
    bank.changed = true;
    if (depth[i] > 0) remaining = true;
  }
  return remaining;
}

function newFlake(width: number, height: number, random: () => number) {
  const size = random() ** 1.6;
  const radius = (0.74 + size * 2.03) * Math.min(1.25, Math.max(1, width / 920));
  return {
    x: random() * width,
    y: -radius * 1.35,
    vx: 0,
    vy: Math.max(480, height) * (0.082 + size * 0.077 + random() * 0.018),
    radius,
    opacity: 0.48 + size * 0.44,
    phase: random() * 2 * Math.PI,
    settles: size > 0.08 && size < (width < 640 ? 0.72 : 0.86),
    clump: false,
  };
}

type Flake = ReturnType<typeof newFlake>;

const gravity = 360;

function dislodge(flake: Flake, bank: Snowbank, buttons: Snowbank[]) {
  flake.clump = true;
  flake.radius = Math.max(2.8, bank.limit * 0.8);
  flake.opacity = 0.98;
  flake.vy = 26;
  flake.vx = Math.sin(flake.phase) * 35;
  let distance = Infinity;
  for (const target of buttons) {
    const dy = target.edge[0] - flake.y;
    if (dy <= 0) continue;
    const inset = Math.min(20, target.edge.length / 4);
    const x = Math.max(target.left + inset, Math.min(flake.x, target.left + target.edge.length - inset));
    const dx = x - flake.x;
    const length = Math.hypot(dx, dy);
    if (length >= distance) continue;
    distance = length;
    const time = (Math.sqrt(flake.vy ** 2 + 2 * gravity * dy) - flake.vy) / gravity;
    flake.vx = Math.max(-115, Math.min(115, dx / time + Math.sin(flake.phase) * 14));
  }
}

export function snowField(width: number, height: number, banks: Snowbank[], random = Math.random) {
  const columns = Array.from({ length: width }, (): Snowbank[] => []);
  const buttons = banks.filter(bank => bank.button);
  for (const bank of banks) {
    for (let x = bank.left; x < bank.left + bank.edge.length; x++) columns[x]?.push(bank);
  }
  const limit = Math.max(1, Math.round(Math.min(320, Math.sqrt(width * height) * 0.25)));
  const interval = 7.5 * Math.min(1, height / 480) / limit;
  const flakes: Flake[] = [];
  let untilNext = 0;
  let time = 0;

  function advance(dt: number, snowing = true) {
    if (snowing) {
      untilNext -= dt;
      while (untilNext <= 0 && flakes.length < limit) {
        flakes.push(newFlake(width, height, random));
        untilNext += interval * (0.5 + random());
      }
      untilNext = Math.max(0, untilNext);
    } else {
      untilNext = 0;
    }
    time += dt;
    const wind = 10 * Math.sin(time * 0.71) + 5 * Math.cos(time * 0.29);
    for (let i = flakes.length - 1; i >= 0; i--) {
      const flake = flakes[i];
      const before = flake.y + flake.radius;
      if (flake.clump) {
        flake.vy += gravity * dt;
      } else {
        flake.vx = wind + Math.sin(time * 1.8 + flake.phase) * (8 + flake.radius * 5);
      }
      flake.y += flake.vy * dt;
      flake.x += flake.vx * dt;
      const margin = 3 * flake.radius;
      if (flake.y > height + margin || flake.x < -margin || flake.x > width + margin) {
        flakes.splice(i, 1);
        continue;
      }
      if (!flake.settles) continue;
      const x = Math.floor(flake.x);
      if (x < 0 || x >= width) continue;
      const bottom = flake.y + flake.radius;
      for (const bank of columns[x]) {
        if (flake.clump && !bank.button) continue;
        const at = x - bank.left;
        const surface = bank.edge[at] - bank.depth[at];
        if (bottom < surface || before > surface + 1) continue;
        if (deposit(bank, at, flake.radius)) dislodge(flake, bank, buttons);
        else flakes.splice(i, 1);
        break;
      }
    }
    if (snowing) return true;
    const highest = flakes.reduce((top, flake) => Math.min(top, flake.y - flake.radius), Infinity);
    let remaining = flakes.length > 0;
    for (const bank of banks) {
      if (highest > bank.edge[0] && melt(bank, dt)) remaining = true;
    }
    return remaining;
  }
  return { banks, flakes, advance, width, height };
}

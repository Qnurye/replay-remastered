export interface KnotShape {
  windings: number;
  undulations: number;
  radius: number;
  tube: number;
  lift: number;
  facing: number;
  stretch: number;
}

export interface RibbonPose {
  spin: number;
  pitch: number;
  yaw: number;
  roll: number;
  scale: number;
  x: number;
  y: number;
  z: number;
}

export const VERTEX_FLOATS = 9;

const SAMPLES = 1536;
const tau = Math.PI * 2;

type Vec3 = [number, number, number];

function knotPoint(shape: KnotShape, t: number, spin: number, out: Vec3) {
  const phi = shape.windings * t + spin;
  const psi = shape.undulations * t;
  const ring = shape.radius + shape.tube * Math.cos(psi);
  out[0] = ring * Math.cos(phi) * shape.stretch;
  out[1] = ring * Math.sin(phi);
  out[2] = shape.lift * Math.sin(psi);
}

function knotFrame(shape: KnotShape, t: number, spin: number, tangent: Vec3, face: Vec3) {
  const step = 1e-3;
  knotPoint(shape, t + step, spin, tangent);
  knotPoint(shape, t - step, spin, face);
  tangent[0] -= face[0];
  tangent[1] -= face[1];
  tangent[2] -= face[2];
  normalize(tangent);
  const phi = shape.windings * t + spin;
  const psi = shape.undulations * t;
  const cosPsi = Math.cos(psi);
  face[0] = (cosPsi * Math.cos(phi)) / (shape.tube * shape.stretch);
  face[1] = (cosPsi * Math.sin(phi)) / shape.tube;
  face[2] = Math.sin(psi) / shape.lift;
  normalize(face);
  face[2] += shape.facing;
  const along = dot(face, tangent);
  face[0] -= tangent[0] * along;
  face[1] -= tangent[1] * along;
  face[2] -= tangent[2] * along;
  normalize(face);
}

function dot(a: Vec3, b: Vec3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize(v: Vec3) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  v[0] /= length;
  v[1] /= length;
  v[2] /= length;
}

function rotation(pose: RibbonPose) {
  const [cx, sx] = [Math.cos(pose.pitch), Math.sin(pose.pitch)];
  const [cy, sy] = [Math.cos(pose.yaw), Math.sin(pose.yaw)];
  const [cz, sz] = [Math.cos(pose.roll), Math.sin(pose.roll)];
  return [
    cy * cz + sy * sx * sz, -cy * sz + sy * sx * cz, sy * cx,
    cx * sz, cx * cz, -sx,
    -sy * cz + cy * sx * sz, sy * sz + cy * sx * cz, cy * cx,
  ];
}

function rotate(m: number[], v: Vec3) {
  const [x, y, z] = v;
  v[0] = m[0] * x + m[1] * y + m[2] * z;
  v[1] = m[3] * x + m[4] * y + m[5] * z;
  v[2] = m[6] * x + m[7] * y + m[8] * z;
}

export function createRibbon(cells: number, subdivisions: number) {
  const params = new Float64Array(SAMPLES + 1);
  const lengths = new Float64Array(SAMPLES + 1);
  const vertices = new Float32Array(cells * (subdivisions + 1) * 2 * VERTEX_FLOATS);
  const point: Vec3 = [0, 0, 0];
  const previous: Vec3 = [0, 0, 0];
  const tangent: Vec3 = [0, 0, 0];
  const face: Vec3 = [0, 0, 0];
  const width: Vec3 = [0, 0, 0];

  const indices = new Uint16Array(cells * subdivisions * 6);
  for (let cell = 0, cursor = 0; cell < cells; cell++) {
    const base = cell * (subdivisions + 1) * 2;
    for (let row = 0; row < subdivisions; row++) {
      const top = base + row * 2;
      indices.set([top, top + 1, top + 2, top + 2, top + 1, top + 3], cursor);
      cursor += 6;
    }
  }

  function measure(shape: KnotShape, spin: number) {
    knotPoint(shape, 0, spin, previous);
    lengths[0] = 0;
    params[0] = 0;
    for (let i = 1; i <= SAMPLES; i++) {
      const t = (i / SAMPLES) * tau;
      knotPoint(shape, t, spin, point);
      lengths[i] = lengths[i - 1] + Math.hypot(point[0] - previous[0], point[1] - previous[1], point[2] - previous[2]);
      params[i] = t;
      previous[0] = point[0];
      previous[1] = point[1];
      previous[2] = point[2];
    }
    return lengths[SAMPLES];
  }

  function paramAt(distance: number, total: number) {
    const target = ((distance % total) + total) % total;
    let low = 0;
    let high = SAMPLES;
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (lengths[mid] <= target) low = mid;
      else high = mid;
    }
    const span = lengths[high] - lengths[low] || 1;
    return params[low] + ((target - lengths[low]) / span) * (params[high] - params[low]);
  }

  function build(shape: KnotShape, pose: RibbonPose, flow: number, gap: number) {
    const total = measure(shape, pose.spin);
    const pitch = total / cells;
    const half = (pitch * (1 - gap * 2)) / 2;
    const matrix = rotation(pose);
    let cursor = 0;
    for (let cell = 0; cell < cells; cell++) {
      for (let row = 0; row <= subdivisions; row++) {
        const u = row / subdivisions;
        const t = paramAt((cell + gap + (1 - gap * 2) * u) * pitch + flow, total);
        knotPoint(shape, t, pose.spin, point);
        knotFrame(shape, t, pose.spin, tangent, face);
        rotate(matrix, point);
        rotate(matrix, tangent);
        rotate(matrix, face);
        width[0] = face[1] * tangent[2] - face[2] * tangent[1];
        width[1] = face[2] * tangent[0] - face[0] * tangent[2];
        width[2] = face[0] * tangent[1] - face[1] * tangent[0];
        for (let side = 1; side >= -1; side -= 2) {
          vertices[cursor++] = pose.x + (point[0] + width[0] * half * side) * pose.scale;
          vertices[cursor++] = pose.y + (point[1] + width[1] * half * side) * pose.scale;
          vertices[cursor++] = pose.z + (point[2] + width[2] * half * side) * pose.scale;
          vertices[cursor++] = face[0];
          vertices[cursor++] = face[1];
          vertices[cursor++] = face[2];
          vertices[cursor++] = u;
          vertices[cursor++] = side === 1 ? 0 : 1;
          vertices[cursor++] = cell;
        }
      }
    }
    return { vertices, length: total * pose.scale, pitch: pitch * pose.scale };
  }

  return { indices, vertices, build };
}

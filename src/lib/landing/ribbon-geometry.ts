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
const SWEEP = 1 / 3;
const KNOT = { windings: 2, undulations: 3, radius: 1, tube: 0.28, lift: 0.49, facing: 1.5 };
const tau = Math.PI * 2;

type Vec3 = [number, number, number];

export function landingKnot(viewStretch: number, opening = 0): KnotShape {
  const fit = opening / (KNOT.radius - KNOT.tube);
  const stretch = Math.min(2, Math.max(0.5, viewStretch, fit));
  const lift = KNOT.lift * Math.sqrt(Math.min(1, stretch));
  return { ...KNOT, stretch, lift };
}

function sampleKnot(shape: KnotShape, t: number, spin: number, point: Vec3, tangent?: Vec3) {
  const phi = shape.windings * t + spin;
  const psi = shape.undulations * t;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosPsi = Math.cos(psi);
  const sinPsi = Math.sin(psi);
  const offset = shape.tube * SWEEP * sinPsi;
  const ring = shape.radius + shape.tube * cosPsi + offset * sinPsi;
  const wave = sinPsi * (1 + SWEEP * cosPsi);
  point[0] = (ring * cosPhi + offset * sinPhi) * shape.stretch;
  point[1] = ring * sinPhi - offset * cosPhi;
  point[2] = shape.lift * wave;

  if (tangent) {
    const radial = shape.windings * offset - shape.undulations * (shape.tube * sinPsi - 2 * offset * cosPsi);
    const angular = shape.windings * ring - shape.undulations * shape.tube * SWEEP * cosPsi;
    const slope = cosPsi + SWEEP * (cosPsi * cosPsi - sinPsi * sinPsi);
    tangent[0] = (radial * cosPhi - angular * sinPhi) * shape.stretch;
    tangent[1] = radial * sinPhi + angular * cosPhi;
    tangent[2] = shape.lift * shape.undulations * slope;
    normalize(tangent);
  }
}

function cross(a: Vec3, b: Vec3, out: Vec3) {
  out[0] = a[1] * b[2] - a[2] * b[1];
  out[1] = a[2] * b[0] - a[0] * b[2];
  out[2] = a[0] * b[1] - a[1] * b[0];
}

function bankRibbon(point: Vec3, tangent: Vec3, focus: Vec3, angle: number, width: Vec3, face: Vec3) {
  face[0] = focus[0] - point[0];
  face[1] = focus[1] - point[1];
  face[2] = focus[2] - point[2];
  cross(face, tangent, width);
  normalize(width);
  cross(tangent, width, face);

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  width[0] = width[0] * cos + face[0] * sin;
  width[1] = width[1] * cos + face[1] * sin;
  width[2] = width[2] * cos + face[2] * sin;
}

function normalize(v: Vec3) {
  const length = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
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

export function createRibbon(cells: number, subdivisions: number, layers = cells) {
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
    sampleKnot(shape, 0, spin, previous);
    lengths[0] = 0;
    params[0] = 0;
    for (let i = 1; i <= SAMPLES; i++) {
      const t = (i / SAMPLES) * tau;
      sampleKnot(shape, t, spin, point);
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

  function vertexDelta(to: number, from: number, out: Vec3) {
    out[0] = vertices[to] - vertices[from];
    out[1] = vertices[to + 1] - vertices[from + 1];
    out[2] = vertices[to + 2] - vertices[from + 2];
  }

  function writeEdgeNormals() {
    const stride = VERTEX_FLOATS * 2;
    for (let row = 0; row < vertices.length; row += stride) {
      const next = row + stride < vertices.length ? row + stride : 0;
      const prev = row > 0 ? row - stride : vertices.length - stride;
      vertexDelta(row, row + VERTEX_FLOATS, width);
      for (let offset = 0; offset < stride; offset += VERTEX_FLOATS) {
        vertexDelta(next + offset, prev + offset, tangent);
        cross(tangent, width, face);
        normalize(face);
        vertices[row + offset + 3] = face[0];
        vertices[row + offset + 4] = face[1];
        vertices[row + offset + 5] = face[2];
      }
    }
  }

  function build(shape: KnotShape, pose: RibbonPose, flow: number, gap: number) {
    const total = measure(shape, pose.spin);
    const pitch = total / cells;
    const half = (pitch * (1 - gap * 2)) / 2;
    const matrix = rotation(pose);
    const focusDistance = 2 * shape.radius - shape.tube;
    const focus: Vec3 = [0, 0, focusDistance];
    rotate(matrix, focus);
    focus[2] += shape.facing * focusDistance;
    const rise = shape.lift * shape.undulations * Math.min(1, shape.stretch);
    const bank = Math.atan2(rise, shape.radius * shape.windings);
    const phasePerUnit = (tau * shape.undulations) / total;
    let cursor = 0;
    for (let cell = 0; cell < cells; cell++) {
      const layer = cell % layers;
      const artwork = cell === cells - 1 && layer === 0 && layers > 1 ? 1 : layer;
      for (let row = 0; row <= subdivisions; row++) {
        const u = row / subdivisions;
        const distance = (cell + gap + (1 - gap * 2) * u) * pitch + flow;
        sampleKnot(shape, paramAt(distance, total), pose.spin, point, tangent);
        rotate(matrix, point);
        rotate(matrix, tangent);
        const twist = -bank * Math.sin(distance * phasePerUnit);
        bankRibbon(point, tangent, focus, twist, width, face);
        for (let side = 1; side >= -1; side -= 2) {
          vertices[cursor++] = pose.x + (point[0] + width[0] * half * side) * pose.scale;
          vertices[cursor++] = pose.y + (point[1] + width[1] * half * side) * pose.scale;
          vertices[cursor++] = pose.z + (point[2] + width[2] * half * side) * pose.scale;
          cursor += 3;
          vertices[cursor++] = u;
          vertices[cursor++] = side === 1 ? 0 : 1;
          vertices[cursor++] = artwork;
        }
      }
    }
    writeEdgeNormals();
    return { vertices, length: total * pose.scale, pitch: pitch * pose.scale };
  }

  return { indices, vertices, build };
}

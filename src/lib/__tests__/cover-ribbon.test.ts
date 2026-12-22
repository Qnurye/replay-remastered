import { expect, it } from 'vitest';
import { landingCovers } from '../landing/covers';
import { createRibbon, VERTEX_FLOATS, type KnotShape, type RibbonPose } from '../landing/ribbon-geometry';

const shape: KnotShape = { windings: 2, undulations: 3, radius: 1, tube: 0.28, lift: 0.7, facing: 1.5, stretch: 1.5 };
const pose: RibbonPose = { spin: 0.4, pitch: -0.25, yaw: 0.1, roll: -0.1, scale: 0.92, x: 0.2, y: -0.1, z: 0 };
const cells = 48;
const rows = 11;
const camera = 1 / Math.tan(17 * Math.PI / 180);

function vertex(vertices: Float32Array, cell: number, row: number, side: 0 | 1) {
  const offset = ((cell * rows + row) * 2 + side) * VERTEX_FLOATS;
  return [vertices[offset], vertices[offset + 1], vertices[offset + 2]];
}

function center(vertices: Float32Array, cell: number, row: number) {
  const [a, b] = [vertex(vertices, cell, row, 0), vertex(vertices, cell, row, 1)];
  return a.map((value, axis) => (value + b[axis]) / 2);
}

function distance(a: number[], b: number[]) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function project([x, y, z]: number[]) {
  const scale = camera / (camera - z);
  return [x * scale, y * scale];
}

function winding(a: number[], b: number[], c: number[]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

it('gives every landing cover its own place on the loop', () => {
  expect(landingCovers.length).toBeLessThanOrEqual(64);
  expect(new Set(landingCovers.map(cover => cover.art)).size).toBe(landingCovers.length);
  expect(landingCovers.every(cover => cover.art.includes('{w}x{h}') && /^#[0-9a-f]{6}$/.test(cover.tone))).toBe(true);
});

it('keeps covers square and evenly spaced while the ribbon flows', () => {
  const ribbon = createRibbon(cells, rows - 1);
  for (const flow of [0, 0.37, 5.2]) {
    const { vertices, pitch } = ribbon.build(shape, pose, flow, 0.035);
    for (let cell = 0; cell < cells; cell++) {
      const across = distance(vertex(vertices, cell, 0, 0), vertex(vertices, cell, 0, 1));
      let along = 0;
      for (let row = 1; row < rows; row++) along += distance(center(vertices, cell, row - 1), center(vertices, cell, row));
      expect(across).toBeCloseTo(pitch * 0.93, 3);
      expect(along / across).toBeGreaterThan(0.98);
      expect(along / across).toBeLessThan(1.02);
    }
  }
});

it.each([1.52, 1.9, 0.525])('keeps the ribbon open and front-facing at stretch %s', stretch => {
  const ribbon = createRibbon(cells, rows - 1);
  let minWidth = Infinity;
  let minWinding = Infinity;
  for (const [spin, pitch, yaw] of [[0, -0.25, 0.1], [1.5, -0.12, 0], [3, -0.38, 0.2]]) {
    const view = { ...pose, spin, pitch, yaw, x: 0, y: stretch < 1 ? 0.135 : 0.096 };
    const { vertices, pitch: spacing } = ribbon.build({ ...shape, stretch }, view, spin / 0.045, 0.035);
    for (let cell = 0; cell < cells; cell++) {
      for (let row = 0; row < rows - 1; row++) {
        const a = project(vertex(vertices, cell, row, 0));
        const b = project(vertex(vertices, cell, row, 1));
        const c = project(vertex(vertices, cell, row + 1, 0));
        const d = project(vertex(vertices, cell, row + 1, 1));
        minWinding = Math.min(minWinding, winding(a, b, c), winding(c, b, d));

        const start = center(vertices, cell, row);
        const [x, y] = project(start);
        const [nextX, nextY] = project(center(vertices, cell, row + 1));
        const dx = nextX - x;
        const dy = nextY - y;
        const thickness = (dx * (a[1] - b[1]) - dy * (a[0] - b[0])) / Math.hypot(dx, dy);
        const faceOn = spacing * 0.93 * camera / (camera - start[2]);
        minWidth = Math.min(minWidth, thickness / faceOn);
      }
    }
  }
  expect(minWidth).toBeGreaterThan(0.5);
  expect(minWinding).toBeGreaterThan(0);
});

it('banks in both directions without snapping between adjacent rows or across the join', () => {
  const ribbon = createRibbon(cells, rows - 1);
  const { vertices, pitch } = ribbon.build(shape, pose, 0.37, 0.035);
  const axes = Array.from({ length: cells * rows }, (_, i) => {
    const cell = Math.floor(i / rows);
    const a = vertex(vertices, cell, i % rows, 0);
    const b = vertex(vertices, cell, i % rows, 1);
    return a.map((value, axis) => (value - b[axis]) / (pitch * 0.93));
  });
  const depth = axes.map(axis => axis[2]);
  expect(Math.min(...depth)).toBeLessThan(-0.5);
  expect(Math.max(...depth)).toBeGreaterThan(0.5);
  for (const [i, axis] of axes.entries()) {
    expect(Math.hypot(...axis)).toBeCloseTo(1, 5);
    expect(distance(axis, axes[(i + 1) % axes.length])).toBeLessThan(0.1);
  }
});

it('lights both twisting edges according to their local slope', () => {
  const { vertices } = createRibbon(cells, rows - 1).build(shape, pose, 0, 0.035);
  const stride = 2 * VERTEX_FLOATS;
  let maxError = 0;
  for (let offset = 0; offset < vertices.length; offset += VERTEX_FLOATS) {
    const prev = (offset - stride + vertices.length) % vertices.length;
    const next = (offset + stride) % vertices.length;
    const edge = [0, 1, 2].map(axis => vertices[next + axis] - vertices[prev + axis]);
    const normal = vertices.subarray(offset + 3, offset + 6);
    const along = edge.reduce((sum, delta, axis) => sum + delta * normal[axis], 0);
    maxError = Math.max(maxError, Math.abs(along) / Math.hypot(...edge), Math.abs(Math.hypot(...normal) - 1));
  }
  expect(maxError).toBeLessThan(1e-5);
});

it('loops without a seam once the flow covers the whole ribbon', () => {
  const ribbon = createRibbon(cells, rows - 1);
  const { vertices, length } = ribbon.build(shape, pose, 0, 0.035);
  const start = vertices.slice();
  const lapped = ribbon.build(shape, pose, length / pose.scale, 0.035).vertices;
  for (let index = 0; index < start.length; index++) expect(lapped[index]).toBeCloseTo(start[index], 4);
});

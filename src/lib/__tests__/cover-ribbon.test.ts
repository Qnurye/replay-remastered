import { expect, it } from 'vitest';
import { landingCovers } from '../landing/covers';
import { RIBBON_CELLS } from '../landing/ribbon-artwork';
import { createRibbon, landingKnot, VERTEX_FLOATS, type RibbonPose } from '../landing/ribbon-geometry';

const shape = landingKnot(1.5);
const pose: RibbonPose = { spin: 0.4, pitch: -0.25, yaw: 0.1, roll: -0.1, scale: 0.92, x: 0.2, y: -0.1, z: 0 };
const cells = RIBBON_CELLS;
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
  expect(landingCovers).toHaveLength(cells);
  expect(new Set(landingCovers.map(cover => cover.art)).size).toBe(landingCovers.length);
  expect(landingCovers.every(cover => cover.art.includes('{w}x{h}') && /^#[0-9a-f]{6}$/.test(cover.tone))).toBe(true);
});

it.each([1, 2, 3, 7, 19, 47, 48])('fits %d unique textures without changing the shape or leaving gaps', layers => {
  const { vertices } = createRibbon(cells, rows - 1, layers).build(shape, pose, 0.37, 0.035);
  const original = createRibbon(cells, rows - 1).build(shape, pose, 0.37, 0.035).vertices;
  const stride = rows * 2 * VERTEX_FLOATS;
  const indices = Array.from({ length: cells }, (_, i) => vertices[i * stride + VERTEX_FLOATS - 1]);
  expect(new Set(indices)).toEqual(new Set(Array.from({ length: layers }, (_, i) => i)));
  if (layers > 1) expect(indices.every((id, i) => id !== indices[(i + 1) % cells])).toBe(true);
  expect(vertices.every((v, i) => (i + 1) % VERTEX_FLOATS === 0
    ? v === indices[Math.floor(i / stride)] : v === original[i])).toBe(true);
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

it('keeps the width perpendicular to the curved centerline through each bend', () => {
  const { vertices } = createRibbon(cells, rows - 1).build(shape, pose, 0.37, 0.035);
  let maxSkew = 0;
  for (let cell = 0; cell < cells; cell++) {
    for (let row = 1; row < rows - 1; row++) {
      const a = vertex(vertices, cell, row, 0);
      const b = vertex(vertices, cell, row, 1);
      const before = center(vertices, cell, row - 1);
      const after = center(vertices, cell, row + 1);
      const dot = a.reduce((sum, value, i) => sum + (value - b[i]) * (after[i] - before[i]), 0);
      maxSkew = Math.max(maxSkew, Math.abs(dot) / (distance(a, b) * distance(before, after)));
    }
  }
  expect(maxSkew).toBeLessThan(0.005);
});

it.each([0.4, 0.525, 1, 1.52, 1.9, 3.38])('keeps the ribbon open and front-facing at stretch %s', stretch => {
  const ribbon = createRibbon(cells, rows - 1);
  const knot = landingKnot(stretch);
  const views = [
    [0, -0.25, 0.1, -0.1],
    [1.5, -0.12, 0, -0.06],
    [3, -0.38, 0.2, -0.14],
    [1.1 * Math.PI, -0.38, 0.2, -0.14],
  ];
  for (const [spin, pitch, yaw, roll] of views) {
    let minWidth = Infinity;
    let minLength = Infinity;
    let minWinding = Infinity;
    let maxShear = 0;
    const view = { ...pose, spin, pitch, yaw, roll, x: 0, y: stretch < 1 ? 0.135 : 0.096 };
    const { vertices, pitch: spacing } = ribbon.build(knot, view, spin / 0.045, 0.035);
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
        const step = Math.hypot(dx, dy);
        const acrossX = a[0] - b[0];
        const acrossY = a[1] - b[1];
        const thickness = (dx * acrossY - dy * acrossX) / step;
        const shear = Math.abs(dx * acrossX + dy * acrossY) / (step * Math.hypot(acrossX, acrossY));
        const faceOn = spacing * 0.93 * camera / (camera - start[2]);
        minWidth = Math.min(minWidth, thickness / faceOn);
        minLength = Math.min(minLength, step * (rows - 1) / faceOn);
        maxShear = Math.max(maxShear, shear);
      }
    }
    const restingDesktop = spin === 0 && stretch > 1;
    expect(minWidth).toBeGreaterThan(restingDesktop ? 0.7 : 0.6);
    expect(minLength).toBeGreaterThan(restingDesktop ? 0.65 : 0.3);
    expect(maxShear).toBeLessThan(restingDesktop ? 0.5 : 0.7);
    expect(minWinding).toBeGreaterThan(0);
  }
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

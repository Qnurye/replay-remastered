import { expect, it } from 'vitest';
import { landingCovers } from '../landing/covers';
import { createRibbon, VERTEX_FLOATS, type KnotShape, type RibbonPose } from '../landing/ribbon-geometry';

const shape: KnotShape = { windings: 2, undulations: 3, radius: 1, tube: 0.28, lift: 0.7, facing: 1.5, stretch: 1.5 };
const pose: RibbonPose = { spin: 0.4, pitch: -0.25, yaw: 0.1, roll: -0.1, scale: 0.92, x: 0.2, y: -0.1, z: 0 };
const cells = 48;
const rows = 11;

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

it('loops without a seam once the flow covers the whole ribbon', () => {
  const ribbon = createRibbon(cells, rows - 1);
  const { vertices, length } = ribbon.build(shape, pose, 0, 0.035);
  const start = vertices.slice();
  const lapped = ribbon.build(shape, pose, length / pose.scale, 0.035).vertices;
  for (let index = 0; index < start.length; index++) expect(lapped[index]).toBeCloseTo(start[index], 4);
});

// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadObservedEdits } from '../../tools/mapgen/observed.ts';
import { applyObservedTerrain, changeAt, loadObservedTerrain } from '../../tools/mapgen/observedterrain.ts';

const dir = mkdtempSync(join(tmpdir(), 'observed-'));

test('observed-terrain.json: read, entries that are not whole left out', () => {
  const file = join(dir, 'observed-terrain.json');
  writeFileSync(
    file,
    JSON.stringify({
      changes: [
        { at: [100, 200], step: 5, w: 3, h: 2, cm: [10, 20, 30, 40, 50, 60] },
        { at: [0, 0], step: 5, w: 2, h: 2, cm: [1, 2, 3] },
        { at: [0], step: 5, w: 1, h: 1, cm: [1] },
      ],
    }),
  );
  const c = loadObservedTerrain(file);
  assert.equal(c.length, 1);
  assert.equal(c[0].w, 3);
  assert.ok(Math.abs(c[0].d[5] - 0.6) < 1e-6);
  assert.deepEqual(loadObservedTerrain(join(dir, 'none.json')), []);
});

test('a change at its points, between them, and nothing outside', () => {
  const c = { x: 100, z: 200, step: 5, w: 3, h: 2, d: Float32Array.from([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) };
  assert.ok(Math.abs(changeAt(c, 100, 200) - 0.1) < 1e-6);
  assert.ok(Math.abs(changeAt(c, 110, 205) - 0.6) < 1e-6);
  assert.ok(Math.abs(changeAt(c, 102.5, 200) - 0.15) < 1e-6);
  assert.equal(changeAt(c, 99, 200), 0);
  assert.equal(changeAt(c, 100, 206), 0);
});

test('added to the grid where it lies (overlapping changes add up)', () => {
  const g = { cell: 5, minX: 90, minZ: 190, w: 6, h: 6, data: new Float32Array(36).fill(200) };
  const c = { x: 100, z: 200, step: 5, w: 3, h: 2, d: Float32Array.from([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) };
  const moved = applyObservedTerrain(g, [c, c]);
  assert.equal(moved, 6);
  // point (100, 200) is column 2, row 2 of the grid
  assert.ok(Math.abs(g.data[2 * 6 + 2] - 200.2) < 1e-4);
  assert.ok(Math.abs(g.data[3 * 6 + 4] - 201.2) < 1e-4);
  assert.equal(g.data[0], 200);
  assert.equal(g.data[4 * 6 + 2], 200);
});

test('observed-buildings.json: removeAt read', () => {
  const file = join(dir, 'observed-buildings.json');
  writeFileSync(file, JSON.stringify({ buildings: [], remove: ['X'], removeAt: [{ at: [55, 54], note: 'p-1' }, { at: ['a', 1] }] }));
  const e = loadObservedEdits(file);
  assert.deepEqual(e.removeAt, [[55, 54]]);
  assert.ok(e.remove.has('X'));
});

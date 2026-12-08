// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Changes of the ground's heights that are known better than the terrain model says (a dug-out yard, a ramp, a
 * levelled place) – made in the world editor of the C++ game and exported from its patches
 * (`patchtool to-observed`, driving-simulator.cpp docs/BAKE.md).  The list is tools/mapgen/observed-terrain.json:
 *
 *   { "changes": [ { "at": [x, z], "step": 5, "w": 9, "h": 7, "cm": [ … w·h numbers, row by row … ] } ] }
 *
 * Each change is a rectangle of points: the first at (x, z) world metres, the others `step` metres apart, `w`
 * columns east and `h` rows south; `cm` how much each point is raised (lowered: below zero), in centimetres.  It is
 * added to the ground the build works out (after the roads have shaped it): at a point of the terrain grid inside the
 * rectangle by the change interpolated between its four points round it (the same triangles the game draws), outside
 * not at all.  Changes that overlap add up.  Facts only.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface TerrainChange {
  x: number;
  z: number;
  step: number;
  w: number;
  h: number;
  /** metres, row by row */
  d: Float32Array;
}

/** the grid the changes are added to (tools/mapgen/terrain.ts TerrainGrid) */
export interface HeightGrid {
  readonly cell: number;
  readonly minX: number;
  readonly minZ: number;
  readonly w: number;
  readonly h: number;
  readonly data: Float32Array;
}

const DEFAULT_FILE = (): string => fileURLToPath(new URL('./observed-terrain.json', import.meta.url));

/** The list read (from `file`, or the one next to this module); entries that are not whole are left out. */
export function loadObservedTerrain(file = DEFAULT_FILE()): TerrainChange[] {
  if (!existsSync(file)) return [];
  const j = JSON.parse(readFileSync(file, 'utf8')) as { changes?: Array<{ at?: number[]; step?: number; w?: number; h?: number; cm?: number[] }> };
  const out: TerrainChange[] = [];
  for (const c of j.changes ?? []) {
    if (!c || !Array.isArray(c.at) || c.at.length < 2 || !Number.isFinite(c.at[0]) || !Number.isFinite(c.at[1])) continue;
    const w = Math.floor(c.w ?? 0);
    const h = Math.floor(c.h ?? 0);
    const step = c.step ?? 0;
    if (!(w > 0 && h > 0 && step > 0) || !Array.isArray(c.cm) || c.cm.length !== w * h || !c.cm.every((v) => Number.isFinite(v))) continue;
    out.push({ x: c.at[0], z: c.at[1], step, w, h, d: Float32Array.from(c.cm, (v) => v / 100) });
  }
  return out;
}

/** The change of one rectangle at a place (metres; 0 outside it) – two triangles per cell, split from its second to its third corner. */
export function changeAt(c: TerrainChange, x: number, z: number): number {
  const fx = (x - c.x) / c.step;
  const fz = (z - c.z) / c.step;
  const eps = 1e-6;
  if (fx < -eps || fz < -eps || fx > c.w - 1 + eps || fz > c.h - 1 + eps) return 0;
  // (the cell the place lies in – on the last column or row: the cell before it; one column or row: no cell to interpolate across)
  const gx = Math.max(0, Math.min(c.w - 1, fx));
  const gz = Math.max(0, Math.min(c.h - 1, fz));
  const i = Math.max(0, Math.min(c.w - 2, Math.floor(gx)));
  const j = Math.max(0, Math.min(c.h - 2, Math.floor(gz)));
  const tx = c.w > 1 ? gx - i : 0;
  const tz = c.h > 1 ? gz - j : 0;
  const at = (ii: number, jj: number): number => c.d[Math.min(c.h - 1, jj) * c.w + Math.min(c.w - 1, ii)];
  const h00 = at(i, j);
  const h10 = at(i + 1, j);
  const h01 = at(i, j + 1);
  const h11 = at(i + 1, j + 1);
  return tx + tz <= 1 ? h00 + (h10 - h00) * tx + (h01 - h00) * tz : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
}

/** The changes added to the grid's points.  Returns how many points moved. */
export function applyObservedTerrain(g: HeightGrid, changes: readonly TerrainChange[]): number {
  let moved = 0;
  const touched = new Uint8Array(g.w * g.h);
  for (const c of changes) {
    const x1 = c.x + (c.w - 1) * c.step;
    const z1 = c.z + (c.h - 1) * c.step;
    const i0 = Math.max(0, Math.ceil((c.x - g.minX) / g.cell - 1e-9));
    const i1 = Math.min(g.w - 1, Math.floor((x1 - g.minX) / g.cell + 1e-9));
    const j0 = Math.max(0, Math.ceil((c.z - g.minZ) / g.cell - 1e-9));
    const j1 = Math.min(g.h - 1, Math.floor((z1 - g.minZ) / g.cell + 1e-9));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const d = changeAt(c, g.minX + i * g.cell, g.minZ + j * g.cell);
        if (d === 0) continue;
        g.data[j * g.w + i] += d;
        if (!touched[j * g.w + i]) {
          touched[j * g.w + i] = 1;
          moved++;
        }
      }
    }
  }
  return moved;
}

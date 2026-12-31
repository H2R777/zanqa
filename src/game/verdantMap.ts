/**
 * Verdant Ridge Battle Royale island (GLB) as a ClashArenaMap: generated
 * collision covers + POI spawns from verdantData.ts, plus a runtime terrain
 * height sampler rasterized from the GLB Terrain mesh (the same bake the
 * offline generator validated against the shipped heightmap).
 */
import type { ClashArenaMap, SpawnPoint } from './clashArena';
import type { CoverBox } from '../shared/clashCovers';
import {
  VERDANT_COVERS_RAW,
  VERDANT_HALF,
  VERDANT_RESERVOIR,
  VERDANT_SEA_LEVEL,
  VERDANT_SPAWN_DEFS,
} from './verdantData';

export { VERDANT_HALF };

/**
 * Rasterizes a world-space terrain triangle mesh into a bilinear height
 * sampler over [-half, half]^2 (grid row = Z, column = X). Cell height is the
 * max triangle height covering the cell center.
 */
export function buildHeightSampler(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  half: number,
  res = 512,
): (x: number, z: number) => number {
  const grid = new Float32Array(res * res).fill(-1e9);
  const cell = (2 * half) / res;
  const triCount = Math.floor(indices.length / 3);
  for (let t = 0; t < triCount; t++) {
    const ia = indices[t * 3] * 3;
    const ib = indices[t * 3 + 1] * 3;
    const ic = indices[t * 3 + 2] * 3;
    const x1 = positions[ia];
    const y1 = positions[ia + 1];
    const z1 = positions[ia + 2];
    const x2 = positions[ib];
    const y2 = positions[ib + 1];
    const z2 = positions[ib + 2];
    const x3 = positions[ic];
    const y3 = positions[ic + 1];
    const z3 = positions[ic + 2];
    let i0 = Math.floor((Math.min(x1, x2, x3) + half) / cell);
    let i1 = Math.floor((Math.max(x1, x2, x3) + half) / cell);
    let j0 = Math.floor((Math.min(z1, z2, z3) + half) / cell);
    let j1 = Math.floor((Math.max(z1, z2, z3) + half) / cell);
    if (i0 < 0) i0 = 0;
    if (j0 < 0) j0 = 0;
    if (i1 > res - 1) i1 = res - 1;
    if (j1 > res - 1) j1 = res - 1;
    const den = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
    if (Math.abs(den) < 1e-12) continue;
    for (let j = j0; j <= j1; j++) {
      const pz = -half + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const px = -half + (i + 0.5) * cell;
        const w1 = ((z2 - z3) * (px - x3) + (x3 - x2) * (pz - z3)) / den;
        const w2 = ((z3 - z1) * (px - x3) + (x1 - x3) * (pz - z3)) / den;
        const w3 = 1 - w1 - w2;
        if (w1 >= -0.001 && w2 >= -0.001 && w3 >= -0.001) {
          const h = w1 * y1 + w2 * y2 + w3 * y3;
          const k = j * res + i;
          if (h > grid[k]) grid[k] = h;
        }
      }
    }
  }
  // Safety fill for any uncovered cells (terrain should cover the full square).
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const k = j * res + i;
      if (grid[k] < -1e8) grid[k] = i > 0 ? grid[k - 1] : 0;
    }
  }
  return (x: number, z: number) => {
    const fx = (x + half) / cell - 0.5;
    const fz = (z + half) / cell - 0.5;
    let ix = Math.floor(fx);
    let iz = Math.floor(fz);
    if (ix < 0) ix = 0;
    if (iz < 0) iz = 0;
    if (ix > res - 2) ix = res - 2;
    if (iz > res - 2) iz = res - 2;
    let tx = fx - ix;
    let tz = fz - iz;
    if (tx < 0) tx = 0;
    if (tx > 1) tx = 1;
    if (tz < 0) tz = 0;
    if (tz > 1) tz = 1;
    const k = iz * res + ix;
    const v00 = grid[k];
    const v10 = grid[k + 1];
    const v01 = grid[k + res];
    const v11 = grid[k + res + 1];
    return (v00 * (1 - tx) + v10 * tx) * (1 - tz) + (v01 * (1 - tx) + v11 * tx) * tz;
  };
}

/** Water surface height: sea level 0, raised lake inside the reservoir rect. */
export function verdantWaterY(x: number, z: number): number {
  const r = VERDANT_RESERVOIR;
  return x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ ? r.level : VERDANT_SEA_LEVEL;
}

/**
 * A few POI centres sit inside foundation slabs (the player/body capsule
 * would be pushed out of the AABB on spawn). These nudges move the spawn to
 * the nearest verified-clear ground (checked against the generated covers
 * and the r16 heightfield) while staying at the POI edge.
 */
const VERDANT_SPAWN_OVERRIDES: Partial<
  Record<string, Pick<SpawnPoint, 'x' | 'y' | 'z' | 'yaw'>>
> = {
  'v-summit-citadel': { x: 160, y: 62, z: -248, yaw: -0.57 },
  'v-verdant-hollow': { x: 40, y: 20, z: 312, yaw: -3.01 },
  'v-cliffside-ruins': { x: -616, y: 48, z: -60, yaw: 1.47 },
};

export function createVerdantArenaMap(): ClashArenaMap {
  const covers: CoverBox[] = VERDANT_COVERS_RAW.map(([x, y, z, w, h, d, kindCode, id]) => ({
    id,
    kind: kindCode === 1 ? 'tree' : 'crate',
    x,
    y,
    z,
    w,
    h,
    d,
  }));
  const spawns: SpawnPoint[] = VERDANT_SPAWN_DEFS.map((s) => {
    const o = VERDANT_SPAWN_OVERRIDES[s.id];
    return {
      id: s.id,
      team: 'A' as const,
      x: o?.x ?? s.x,
      y: o?.y ?? s.y,
      z: o?.z ?? s.z,
      yaw: o?.yaw ?? s.yaw,
    };
  });
  // groundY is attached by the view after the GLB Terrain mesh is rasterized.
  return {
    halfW: VERDANT_HALF,
    halfD: VERDANT_HALF,
    wallHeight: 4.8,
    covers,
    spawns,
    waterY: verdantWaterY,
  };
}

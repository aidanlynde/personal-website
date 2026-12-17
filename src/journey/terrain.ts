// Terrain sampling and mesh building, ported from the prototype (journey-handoff/reference/prototype/web).
import * as THREE from 'three';
import type { HeightTile, TileName } from './data';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sm = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function sampleTile(t: HeightTile, x: number, z: number) {
  const fx = clamp((x - t.info.minX) / t.sx - 0.5, 0, t.w - 1);
  const fz = clamp((z - t.info.minZ) / t.sz - 0.5, 0, t.h - 1);
  const i = Math.min(t.w - 2, Math.floor(fx)), j = Math.min(t.h - 2, Math.floor(fz));
  const u = fx - i, v = fz - j, H = t.H, w = t.w;
  return lerp(lerp(H[j * w + i], H[j * w + i + 1], u), lerp(H[(j + 1) * w + i], H[(j + 1) * w + i + 1], u), v);
}

const inRect = (t: HeightTile, x: number, z: number, m = 0) =>
  x > t.info.minX + m && x < t.info.maxX - m && z > t.info.minZ + m && z < t.info.maxZ - m;

export type MeshInfo = { nx: number; nz: number; hh: Float32Array; dx: number; dz: number };

export type Tiles = { near: HeightTile; far: HeightTile; horn?: HeightTile; outer?: HeightTile };

export class Terrain {
  meshes: Partial<Record<TileName, MeshInfo>> = {};
  /** near and far arrive first; the horn tile (the peak at full resolution) is added when it has streamed in */
  constructor(public tiles: Tiles) {}

  heightAt(x: number, z: number) {
    const { near, horn, far } = this.tiles;
    if (inRect(near, x, z, 2)) return sampleTile(near, x, z);
    if (horn && inRect(horn, x, z, 4)) return sampleTile(horn, x, z);
    if (inRect(far, x, z)) return sampleTile(far, x, z);
    return 0;
  }

  /** Builds one tile's geometry: far drops 30 m under the detail tiles; detail tiles blend into far over 60 m. */
  geometry(n: TileName, nx: number, nz: number): THREE.BufferGeometry {
    const t = this.tiles[n]!, I = t.info;
    const pos = new Float32Array(nx * nz * 3), nrm = new Float32Array(nx * nz * 3), hh = new Float32Array(nx * nz);
    const { near, horn, far } = this.tiles;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = lerp(I.minX, I.maxX, i / (nx - 1)), z = lerp(I.minZ, I.maxZ, j / (nz - 1));
      let y = sampleTile(t, x, z);
      if (n === 'outer') {
        // hidden under the far tile, rising to meet its edge
        const ed = Math.min(x - far.info.minX, far.info.maxX - x, z - far.info.minZ, far.info.maxZ - z);
        if (ed > -t.sx) y = Math.min(y, sampleTile(far, x, z)) - 40 - 160 * sm(0, 1500, ed);
      } else if (n === 'far') {
        for (const o of [near, horn]) if (o && inRect(o, x, z, 2 * t.sx)) y -= 30;
      } else {
        const ed = Math.min(x - I.minX, I.maxX - x, z - I.minZ, I.maxZ - z);
        if (ed < 60) y = lerp(sampleTile(far, x, z), y, sm(0, 60, ed));
      }
      const k = j * nx + i;
      hh[k] = y;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
    }
    const dx = (I.maxX - I.minX) / (nx - 1), dz = (I.maxZ - I.minZ) / (nz - 1);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
      const gx = (hh[j * nx + i1] - hh[j * nx + i0]) / (dx * (i1 - i0));
      const gz = (hh[j1 * nx + i] - hh[j0 * nx + i]) / (dz * (j1 - j0));
      const l = Math.hypot(gx, 1, gz), k = (j * nx + i) * 3;
      nrm[k] = -gx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -gz / l;
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx[q++] = a; idx[q++] = a + nx; idx[q++] = a + 1;
      idx[q++] = a + 1; idx[q++] = a + nx; idx[q++] = a + nx + 1;
    }
    this.meshes[n] = { nx, nz, hh, dx, dz };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }

  meshHeight(n: TileName, x: number, z: number) {
    const t = this.tiles[n]!, m = this.meshes[n]!;
    const fx = clamp((x - t.info.minX) / m.dx, 0, m.nx - 1.001), fz = clamp((z - t.info.minZ) / m.dz, 0, m.nz - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, H = m.hh, w = m.nx;
    return u + v < 1
      ? H[j * w + i] + (H[j * w + i + 1] - H[j * w + i]) * u + (H[(j + 1) * w + i] - H[j * w + i]) * v
      : H[(j + 1) * w + i + 1] + (H[(j + 1) * w + i] - H[(j + 1) * w + i + 1]) * (1 - u) +
        (H[j * w + i + 1] - H[(j + 1) * w + i + 1]) * (1 - v);
  }

  /** Highest of the data and the rendered meshes, so the camera never dips into a triangle. */
  groundAt(x: number, z: number) {
    let g = this.heightAt(x, z);
    for (const n of ['near', 'horn'] as TileName[]) {
      const t = this.tiles[n];
      if (t && this.meshes[n] && inRect(t, x, z)) g = Math.max(g, this.meshHeight(n, x, z));
    }
    // the lake surface is the floor over the lake, and only there: the DEM holds a lake flat at its water level, so
    // terrain within a few metres of it is the lake; the slopes below the outlet are not (clamping the whole
    // near tile to the lake level held the camera hundreds of metres up, then dropped it at the tile's edge)
    return inRect(this.tiles.near, x, z) && g > -3 ? Math.max(g, 0) : g;
  }
}

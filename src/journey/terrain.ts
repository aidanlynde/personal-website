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

/** Explore mode's play-area heights (game/terrain/PlayTerrain), attached once they have streamed in. */
export interface PlayHeights {
  /** the rendered play surface at x, z (exact at full resolution), or NaN where there is no play terrain */
  heightAt(x: number, z: number): number;
  /** whether the play terrain is drawn over x, z, with `m` metres to spare on every side (the far tile sinks there) */
  covers(x: number, z: number, m: number): boolean;
}

/** the far tile sinks this far under the play terrain, well clear of anything a 4 m mesh can show */
const PLAY_SINK = 80;

export class Terrain {
  meshes: Partial<Record<TileName, MeshInfo>> = {};
  /** Explore mode's play terrain, once it has loaded (null: the tiles alone, exactly as the tour has always had them) */
  play: PlayHeights | null = null;
  /** near and far arrive first; the horn tile (the peak at full resolution) is added when it has streamed in */
  constructor(public tiles: Tiles) {}

  /** Priority: near > horn > play > far. */
  heightAt(x: number, z: number) {
    const { near, horn, far } = this.tiles;
    if (inRect(near, x, z, 2)) return sampleTile(near, x, z);
    if (horn && inRect(horn, x, z, 4)) return sampleTile(horn, x, z);
    if (this.play) {
      const h = this.play.heightAt(x, z);
      if (h === h) return h;
    }
    if (inRect(far, x, z)) return sampleTile(far, x, z);
    return 0;
  }

  /** The detail tile (near, horn) drawn at x, z: how far inside its edge (m) and its surface there (with the 60 m
   *  blend into the far tile at its edge, as geometry() builds it); null outside both. */
  detailAt(x: number, z: number): { ed: number; y: number } | null {
    for (const n of ['near', 'horn'] as const) {
      const t = this.tiles[n];
      if (!t || !inRect(t, x, z)) continue;
      const I = t.info, ed = Math.min(x - I.minX, I.maxX - x, z - I.minZ, I.maxZ - z);
      const y = sampleTile(t, x, z);
      return { ed, y: ed < 60 ? lerp(sampleTile(this.tiles.far, x, z), y, sm(0, 60, ed)) : y };
    }
    return null;
  }

  /** One vertex of a tile's mesh: far drops 30 m under the detail tiles (and further under the play terrain);
   *  detail tiles blend into far over 60 m. */
  private vertexY(n: TileName, x: number, z: number, play = this.play) {
    const t = this.tiles[n]!, I = t.info, { near, horn, far } = this.tiles;
    let y = sampleTile(t, x, z);
    if (n === 'outer') {
      // hidden under the far tile, rising to meet its edge
      const ed = Math.min(x - far.info.minX, far.info.maxX - x, z - far.info.minZ, far.info.maxZ - z);
      if (ed > -t.sx) y = Math.min(y, sampleTile(far, x, z)) - 40 - 160 * sm(0, 1500, ed);
    } else if (n === 'far') {
      for (const o of [near, horn]) if (o && inRect(o, x, z, 2 * t.sx)) y -= 30;
      if (play?.covers(x, z, 2 * t.sx)) y -= PLAY_SINK;
    } else {
      const ed = Math.min(x - I.minX, I.maxX - x, z - I.minZ, I.maxZ - z);
      if (ed < 60) y = lerp(sampleTile(far, x, z), y, sm(0, 60, ed));
    }
    return y;
  }

  /** Builds one tile's geometry (see vertexY). */
  *geometrySteps(n: TileName, nx: number, nz: number): Generator<void, THREE.BufferGeometry> {
    const t = this.tiles[n]!, I = t.info;
    const pos = new Float32Array(nx * nz * 3), nrm = new Float32Array(nx * nz * 3), hh = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      if (j % 16 === 0) yield;
      for (let i = 0; i < nx; i++) {
        const x = lerp(I.minX, I.maxX, i / (nx - 1)), z = lerp(I.minZ, I.maxZ, j / (nz - 1));
        const y = this.vertexY(n, x, z);
        const k = j * nx + i;
        hh[k] = y;
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      }
    }
    const dx = (I.maxX - I.minX) / (nx - 1), dz = (I.maxZ - I.minZ) / (nz - 1);
    for (let start = 0; start < nz; start += 32) {
      yield;
      this.normals(hh, nx, nz, dx, dz, nrm, 0, nx - 1, start, Math.min(nz - 1, start + 31));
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
    // All terrain meshes disable frustum culling. Avoid a second full CPU scan
    // when Three sorts opaque meshes by the centre of their bounding sphere.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((I.minX + I.maxX) / 2, 0, (I.minZ + I.maxZ) / 2),
      Math.hypot((I.maxX - I.minX) / 2, 5000, (I.maxZ - I.minZ) / 2));
    return g;
  }

  private normals(hh: Float32Array, nx: number, nz: number, dx: number, dz: number, nrm: Float32Array, ia: number, ib: number, ja: number, jb: number) {
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
      const gx = (hh[j * nx + i1] - hh[j * nx + i0]) / (dx * (i1 - i0));
      const gz = (hh[j1 * nx + i] - hh[j0 * nx + i]) / (dz * (j1 - j0));
      const l = Math.hypot(gx, 1, gz), k = (j * nx + i) * 3;
      nrm[k] = -gx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -gz / l;
    }
  }

  /** Re-fits the vertices of tile n's mesh (built by geometry()) inside a rect for a given play terrain (the far tile
   *  sinks under it, or comes back when it goes), without rebuilding the tile: step(ms) computes a few rows at a time
   *  until it returns true, then apply(g) writes them into the mesh in one go. */
  refitter(n: TileName, r: { minX: number; maxX: number; minZ: number; maxZ: number }, play: PlayHeights | null) {
    const t = this.tiles[n], m = this.meshes[n];
    if (!t || !m) return null;
    const I = t.info, { nx, nz, dx, dz } = m;
    const ia = clamp(Math.floor((r.minX - I.minX) / dx) - 1, 0, nx - 1), ib = clamp(Math.ceil((r.maxX - I.minX) / dx) + 1, 0, nx - 1);
    const ja = clamp(Math.floor((r.minZ - I.minZ) / dz) - 1, 0, nz - 1), jb = clamp(Math.ceil((r.maxZ - I.minZ) / dz) + 1, 0, nz - 1);
    const w = ib - ia + 1, ys = new Float32Array(Math.max(0, w * (jb - ja + 1)));
    let j = ja;
    const step = (ms: number) => {
      const t0 = performance.now();
      for (; j <= jb && performance.now() - t0 < ms; j++)
        for (let i = ia; i <= ib; i++) ys[(j - ja) * w + i - ia] = this.vertexY(n, lerp(I.minX, I.maxX, i / (nx - 1)), lerp(I.minZ, I.maxZ, j / (nz - 1)), play);
      return j > jb;
    };
    const apply = (g: THREE.BufferGeometry) => {
      step(Infinity);
      // the tile may have been rebuilt since (stage 2): write into whatever mesh it has now
      const mm = this.meshes[n]!;
      if (mm.nx !== nx || mm.nz !== nz) return;
      const pa = g.getAttribute('position') as THREE.BufferAttribute, na = g.getAttribute('normal') as THREE.BufferAttribute;
      const pos = pa.array as Float32Array, hh = mm.hh;
      for (let jj = ja; jj <= jb; jj++) for (let i = ia; i <= ib; i++) {
        const k = jj * nx + i, y = ys[(jj - ja) * w + i - ia];
        hh[k] = y; pos[k * 3 + 1] = y;
      }
      this.normals(hh, nx, nz, dx, dz, na.array as Float32Array, Math.max(0, ia - 1), Math.min(nx - 1, ib + 1), Math.max(0, ja - 1), Math.min(nz - 1, jb + 1));
      pa.needsUpdate = true; na.needsUpdate = true;
    };
    return { step, apply };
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

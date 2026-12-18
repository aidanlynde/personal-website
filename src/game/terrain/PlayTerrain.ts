// Explore mode's rideable ground: swissALTI3D 2 m (swisstopo open data) baked to 4 m height chunks over the play area
// (journey-tools/play_bake.mjs -> public/journey/play/, see journey-tools/PLAY_TERRAIN.md), streamed around the
// player in LOD rings:
//   LOD0  4 m meshes within ~700 m and LOD1 8 m to ~1.6 km, both from the chunk's own heights (~22 KB a chunk);
//   LOD2  16 m everywhere else in the area, from the coarse whole-area tile, one draw call per 2 km block.
// Every mesh hangs a skirt from its edges, so neighbours at different LODs never open a crack. Everything heavy is
// done a few milliseconds a frame; once the coarse tile is prepared and the chunk under the focus is in, it attaches
// in one frame: its meshes join the scene, the far tile sinks under the area, Terrain.heightAt uses these heights
// (near > horn > play > far), and the world re-seats footprints, ink lines and trees on them.
// The near (Stellisee) and horn (summit) tiles stay on top: under them the play surface sinks just out of sight, and
// around them it blends into the far tile's heights over 60 m, which is what their own edges blend into.
import * as THREE from 'three';
import type { World } from '../../journey/world';
import { sampleTile, sm, type PlayHeights } from '../../journey/terrain';

type R4 = { minX: number; maxX: number; minZ: number; maxZ: number };
type Index = {
  rect: R4; chunk: number; cell: number; cols: number; rows: number;
  packing: { offset: number; scale: number };
  heights: { n: number; apron: number }; mask: { n: number; step: number };
  exists: string[];
  coarse: { heights: string; w: number; h: number; step: number; mask: string; mw: number; mh: number; maskStep: number };
};

type Chunk = {
  cx: number; cz: number; x0: number; z0: number;
  /** distance from the focus to the chunk (m) and the LOD it should be drawn at (2: its coarse block draws it) */
  d: number; want: number;
  state: 'idle' | 'loading' | 'ready' | 'failed';
  /** heights with a one-sample apron (n x n), raw from the bake */
  H: Float32Array | null;
  mask: THREE.Texture | null; mat: THREE.ShaderMaterial | null;
  mesh: THREE.Mesh | null; lod: number;
};

type Block = { members: Chunk[]; base: number[]; shown: number; mesh: THREE.Mesh; index: THREE.BufferAttribute };

const BASE = '/journey/play/';
const LOD_R = [700, 1600];      // LOD0 within this many metres of the focus, LOD1 within the next ring
const HYST = 80;                // a chunk steps down only this far past its ring, so it never flickers on the line
const KEEP = 2400;              // chunk data is dropped beyond this
const SKIRT = [20, 30, 50];     // skirt depth per LOD: deeper than any mismatch between neighbouring LODs
const LOADS = 6;                // parallel fetches
const BUDGET = 3;               // milliseconds of mesh work per frame
const BAND = 60;                // the detail tiles' own edge blend
const BLOCK = 4;                // LOD2 blocks are 4 x 4 chunks

const tex = (bm: ImageBitmap) => {
  const t = new THREE.Texture(bm as unknown as HTMLImageElement);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
};

async function bitmap(url: string, signal: AbortSignal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  // exact bytes: these images are data, not pictures
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}

let scratch: OffscreenCanvas | HTMLCanvasElement | null = null;
function decode(bm: ImageBitmap, p: { offset: number; scale: number }) {
  const w = bm.width, h = bm.height;
  if (!scratch) scratch = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  if (scratch.width < w || scratch.height < h) { scratch.width = Math.max(w, scratch.width); scratch.height = Math.max(h, scratch.height); }
  const ctx = scratch.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(bm, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data, H = new Float32Array(w * h);
  for (let i = 0; i < H.length; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / p.scale - p.offset;
  return H;
}

/** vertex number of the i-th vertex along edge e (0: z min, 1: x max, 2: z max, 3: x min) of an m x m grid */
const edgeVertex = (m: number, e: number, i: number) => (e === 0 ? i : e === 1 ? i * m + m - 1 : e === 2 ? (m - 1) * m + i : i * m);
const gridIndexCount = (m: number) => (m - 1) * (m - 1) * 6 + 4 * (m - 1) * 12;

/** Triangles of an m x m grid (the world tiles' diagonal, so tri() below matches the mesh) and of its skirt (both
 *  windings: it is seen from whichever side the gap is on), vertex numbers offset by `base`; returns the next slot. */
function gridIndex(m: number, base: number, out: Uint16Array, at: number) {
  let q = at;
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) {
    const a = base + j * m + i;
    out[q++] = a; out[q++] = a + m; out[q++] = a + 1;
    out[q++] = a + 1; out[q++] = a + m; out[q++] = a + m + 1;
  }
  const sk = base + m * m;
  for (let e = 0; e < 4; e++) for (let i = 0; i < m - 1; i++) {
    const t0 = edgeVertex(m, e, i) + base, t1 = edgeVertex(m, e, i + 1) + base, b0 = sk + e * m + i, b1 = b0 + 1;
    out[q++] = t0; out[q++] = t1; out[q++] = b0; out[q++] = t1; out[q++] = b1; out[q++] = b0;
    out[q++] = t1; out[q++] = t0; out[q++] = b0; out[q++] = b1; out[q++] = t1; out[q++] = b0;
  }
  return q;
}

/** Triangle interpolation in a grid cell, matching gridIndex's diagonal. */
const tri = (h00: number, h10: number, h01: number, h11: number, u: number, v: number) =>
  u + v < 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);

/** Fills positions and normals of an m x m grid (vertices from v0) and its skirt. S is the surface on a grid with a
 *  one-node border (row stride sw, grid node (i, j) at s0 + (j * st + 1) * sw + i * st + 1); normals come from the
 *  neighbouring nodes of S, `cell` metres apart. meshY turns the surface into the mesh height (sinking under the
 *  detail tiles). */
function fillGrid(m: number, st: number, ox: number, oz: number, step: number, cell: number, S: Float32Array, sw: number, s0: number,
  meshY: (x: number, z: number, s: number) => number, skirt: number, pos: Float32Array, nrm: Float32Array, v0: number) {
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const f = s0 + (j * st + 1) * sw + i * st + 1, x = ox + i * step, z = oz + j * step, k = (v0 + j * m + i) * 3;
    pos[k] = x; pos[k + 1] = meshY(x, z, S[f]); pos[k + 2] = z;
    const gx = (S[f + 1] - S[f - 1]) / (2 * cell), gz = (S[f + sw] - S[f - sw]) / (2 * cell), l = Math.hypot(gx, 1, gz);
    nrm[k] = -gx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -gz / l;
  }
  const sk = v0 + m * m;
  for (let e = 0; e < 4; e++) for (let i = 0; i < m; i++) {
    const a = (v0 + edgeVertex(m, e, i)) * 3, b = (sk + e * m + i) * 3;
    pos[b] = pos[a]; pos[b + 1] = pos[a + 1] - skirt; pos[b + 2] = pos[a + 2];
    nrm[b] = nrm[a]; nrm[b + 1] = nrm[a + 1]; nrm[b + 2] = nrm[a + 2];
  }
}

export class PlayTerrain implements PlayHeights {
  /** the meshes (added to the scene on attach) */
  readonly object = new THREE.Group();
  private idx: Index | null = null;
  private chunks: (Chunk | null)[] = [];
  private coarse: Float32Array | null = null;
  /** the coarse surface (surf applied) with a one-node border: (w + 2) x (h + 2) */
  private coarseS: Float32Array | null = null;
  private coarseMask: THREE.Texture | null = null;
  private coarseMat: THREE.ShaderMaterial | null = null;
  private blocks: Block[] = [];
  private lodIndex: THREE.BufferAttribute[] = [];
  private inflight = 0;
  private attached = false;
  private failed = false;
  private disposed = false;
  /** the work before attaching, a few milliseconds a frame */
  private prep: Generator<void, void> | null = null;
  private prepDone = false;
  /** the detail tiles' rects (flat: minX, maxX, minZ, maxZ each) as the surface was built around them */
  private details: number[] = [];
  private ctrl = new AbortController();
  private scratchS = new Float32Array(0);
  /** chunks whose finer heights arrived after attaching: the world re-seats what stands on them */
  private reseat = new Set<Chunk>();
  private meshY = (x: number, z: number, s: number) => this.sink(x, z, s);

  constructor(private world: World) {
    this.object.name = 'play-terrain';
    this.load().catch((e) => { if (!this.disposed) { this.failed = true; console.warn('play terrain:', e); } });
  }

  private get terrain() { return this.world.terrain; }

  private async load() {
    const r = await fetch(BASE + 'index.json', { signal: this.ctrl.signal });
    if (!r.ok) throw new Error(`index.json: ${r.status}`);
    const idx: Index = await r.json();
    if (this.disposed) return;
    this.idx = idx;
    this.chunks = idx.exists.flatMap((row, cz) => [...row].map((f, cx): Chunk | null => f !== '1' ? null : {
      cx, cz, x0: idx.rect.minX + cx * idx.chunk, z0: idx.rect.minZ + cz * idx.chunk, d: Infinity, want: 2,
      state: 'idle', H: null, mask: null, mat: null, mesh: null, lod: -1,
    }));
    // chunks start loading on the next update(); the coarse tile comes in alongside them
    const c = idx.coarse;
    const [h, m] = await Promise.all([bitmap(BASE + c.heights, this.ctrl.signal), bitmap(BASE + c.mask, this.ctrl.signal)]);
    if (this.disposed) { h.close(); m.close(); return; }
    this.coarse = decode(h, idx.packing);
    h.close();
    this.coarseMask = tex(m);
    const ms = c.maskStep;
    this.coarseMat = this.world.terrainMaterial(this.coarseMask, new THREE.Vector4(idx.rect.minX - ms / 2, idx.rect.minZ - ms / 2, c.mw * ms, c.mh * ms));
    this.prep = this.prepare();
  }

  // ------------------------------------------------------------------ the ground (Terrain.play)

  private chunkAt(x: number, z: number) {
    const idx = this.idx!, r = idx.rect;
    if (!(x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ)) return null;
    const cx = Math.min(idx.cols - 1, Math.floor((x - r.minX) / idx.chunk)), cz = Math.min(idx.rows - 1, Math.floor((z - r.minZ) / idx.chunk));
    return this.chunks[cz * idx.cols + cx];
  }

  private syncDetails() {
    const t = this.terrain.tiles;
    this.details = [];
    for (const o of [t.near, t.horn]) if (o) this.details.push(o.info.minX, o.info.maxX, o.info.minZ, o.info.maxZ);
  }

  /** The play surface from a baked height: blended into the far tile's heights within 60 m around the detail tiles
   *  (their own edges meet the far tile there, so the surfaces meet). Inside a detail tile it is the raw height. */
  private surf(x: number, z: number, h: number) {
    const D = this.details;
    let d = Infinity;
    for (let k = 0; k < D.length; k += 4) {
      const dx = Math.max(D[k] - x, 0, x - D[k + 1]), dz = Math.max(D[k + 2] - z, 0, z - D[k + 3]);
      if (dx < BAND && dz < BAND) d = Math.min(d, Math.hypot(dx, dz));
    }
    return d >= BAND || d === 0 ? h : h + (sampleTile(this.terrain.tiles.far, x, z) - h) * (1 - sm(0, BAND, d));
  }

  /** Mesh height: the surface, or under a detail tile just under that tile's own surface, sinking further the deeper
   *  inside it is, so the two never fight and its edge never opens a slit. */
  private sink(x: number, z: number, s: number) {
    const D = this.details;
    for (let k = 0; k < D.length; k += 4) {
      if (x <= D[k] || x >= D[k + 1] || z <= D[k + 2] || z >= D[k + 3]) continue;
      const dt = this.terrain.detailAt(x, z);
      return dt ? dt.y - Math.min(40, 0.25 + 0.1 * dt.ed + 2 * Math.max(0, dt.ed - 10)) : s;
    }
    return s;
  }

  heightAt(x: number, z: number) {
    if (!this.attached) return NaN;
    const c = this.chunkAt(x, z);
    if (!c) return NaN;
    const idx = this.idx!;
    if (c.H) {
      const s = idx.cell, n = idx.heights.n, last = idx.chunk / s - 1, fx = (x - c.x0) / s, fz = (z - c.z0) / s;
      const i = Math.min(Math.floor(fx), last), j = Math.min(Math.floor(fz), last);
      const k = (j + 1) * n + i + 1, H = c.H, x0 = c.x0 + i * s, z0 = c.z0 + j * s;
      return tri(this.surf(x0, z0, H[k]), this.surf(x0 + s, z0, H[k + 1]), this.surf(x0, z0 + s, H[k + n]), this.surf(x0 + s, z0 + s, H[k + n + 1]), fx - i, fz - j);
    }
    const co = idx.coarse, s = co.step, r = idx.rect, w = co.w + 2, fx = (x - r.minX) / s, fz = (z - r.minZ) / s;
    const i = Math.min(Math.floor(fx), co.w - 2), j = Math.min(Math.floor(fz), co.h - 2), k = (j + 1) * w + i + 1, S = this.coarseS!;
    return tri(S[k], S[k + 1], S[k + w], S[k + w + 1], fx - i, fz - j);
  }

  covers(x: number, z: number, m: number) {
    if (!this.idx) return false;
    const r = this.idx.rect;
    if (!(x - m > r.minX && x + m < r.maxX && z - m > r.minZ && z + m < r.maxZ)) return false;
    return !!(this.chunkAt(x - m, z - m) && this.chunkAt(x + m, z - m) && this.chunkAt(x - m, z + m) && this.chunkAt(x + m, z + m));
  }

  /** Whether the ground at x, z is final: the play terrain is in and drawn at full detail there (or never will be). */
  settledAt(x: number, z: number) {
    if (this.failed || this.disposed) return true;
    if (!this.idx || !this.attached) return false;
    const c = this.chunkAt(x, z);
    return !c || c.state === 'failed' || (!!c.H && c.lod === 0);
  }

  // ------------------------------------------------------------------ streaming

  /** Each frame: stream and re-LOD around the focus (the player). */
  update(x: number, z: number) {
    const idx = this.idx;
    if (!idx || this.disposed) return;
    const t0 = performance.now();

    const S = idx.chunk, load: Chunk[] = [], build: Chunk[] = [];
    for (const c of this.chunks) {
      if (!c) continue;
      const dx = Math.max(c.x0 - x, 0, x - c.x0 - S), dz = Math.max(c.z0 - z, 0, z - c.z0 - S);
      c.d = Math.hypot(dx, dz);
      const cur = c.mesh ? c.lod : 2;
      c.want = c.d < LOD_R[0] + (cur === 0 ? HYST : 0) ? 0 : c.d < LOD_R[1] + (cur <= 1 ? HYST : 0) ? 1 : 2;
      if (c.want < 2) {
        if (c.state === 'idle') load.push(c);
        else if (c.state === 'ready' && c.lod !== c.want) build.push(c);
      } else if (c.mesh) this.dropMesh(c);
      if (c.d > KEEP && c.state === 'ready') this.evict(c);
    }
    load.sort((a, b) => a.d - b.d);
    for (const c of load) { if (this.inflight >= LOADS) break; this.fetchChunk(c); }

    if (!this.attached) {
      // coarse surface, LOD2 blocks, the world's share; then wait for the chunk under the focus
      while (this.prep && !this.prepDone && performance.now() - t0 < BUDGET) if (this.prep.next().done) this.prepDone = true;
      const c = this.chunkAt(x, z);
      if (!this.prepDone || (c && c.state !== 'ready' && c.state !== 'failed')) return;
      this.attach(c);
      return;
    }
    if (this.details.length !== (this.terrain.tiles.horn ? 8 : 4)) this.rebuildAll();
    build.sort((a, b) => a.d - b.d);
    for (let i = 0; i < build.length && (i === 0 || performance.now() - t0 < BUDGET); i++) this.buildMesh(build[i], build[i].want);
    this.updateBlocks();
    // what stands on the ground (footprints, ink lines, trees) is seated on the finer heights as they arrive, nearest
    // chunk first, one a frame so a burst of arrivals never stalls a frame
    const remaining = BUDGET - (performance.now() - t0);
    if (remaining > 0) this.world.seatStep(remaining, x, z);
    let next: Chunk | null = null;
    for (const c of this.reseat) if (!next || c.d < next.d) next = c;
    if (next) {
      this.reseat.delete(next);
      if (next.H) this.world.groundChanged({ minX: next.x0, maxX: next.x0 + S, minZ: next.z0, maxZ: next.z0 + S });
    }
  }

  /** Before attaching: the coarse surface, the LOD2 blocks and the world's share (far tile re-fit, buckets). */
  private *prepare(): Generator<void, void> {
    this.syncDetails();
    yield* this.coarseSurface();
    yield* this.buildBlocks();
    const step = this.world.preparePlay(this, this.idx!.rect);
    while (!step(1)) yield;
  }

  private attach(c: Chunk | null) {
    this.attached = true;
    if (c?.state === 'ready') this.buildMesh(c, 0);
    this.updateBlocks();
    this.world.attachPlay(this, this.idx!.rect, this.object);
  }

  /** The horn tile arrived after attaching: the surface around it changes, so everything is rebuilt (rare). */
  private rebuildAll() {
    this.syncDetails();
    for (const g = this.coarseSurface(); !g.next().done;);
    for (const c of this.chunks) if (c?.mesh) this.dropMesh(c);
    for (const b of this.blocks) this.disposeBlock(b);
    this.blocks = [];
    for (const g = this.buildBlocks(); !g.next().done;);
    this.updateBlocks();
    for (const c of this.chunks) if (c?.H) this.reseat.add(c);
  }

  private async fetchChunk(c: Chunk) {
    const idx = this.idx!;
    c.state = 'loading';
    this.inflight++;
    try {
      const sig = this.ctrl.signal;
      const [h, m] = await Promise.all([bitmap(`${BASE}h_${c.cx}_${c.cz}.png`, sig), bitmap(`${BASE}m_${c.cx}_${c.cz}.png`, sig)]);
      if (this.disposed) { h.close(); m.close(); return; }
      c.H = decode(h, idx.packing);
      h.close();
      c.mask = tex(m);
      const ms = idx.mask.step;
      c.mat = this.world.terrainMaterial(c.mask, new THREE.Vector4(c.x0 - ms / 2, c.z0 - ms / 2, idx.mask.n * ms, idx.mask.n * ms));
      c.state = 'ready';
      if (this.attached) this.reseat.add(c);
    } catch (e) {
      if (!this.disposed) { c.state = 'failed'; console.warn('play terrain:', e); }
    } finally {
      this.inflight--;
    }
  }

  private evict(c: Chunk) {
    if (c.mesh) this.dropMesh(c);
    c.mat?.dispose();
    if (c.mask) { (c.mask.image as ImageBitmap).close?.(); c.mask.dispose(); }
    c.H = null; c.mask = null; c.mat = null; c.state = 'idle';
    this.reseat.delete(c);
  }

  private dropMesh(c: Chunk) {
    const g = c.mesh!.geometry;
    this.object.remove(c.mesh!);
    g.setIndex(null);       // the index is shared by every chunk at that LOD: keep its buffer
    g.dispose();
    c.mesh = null; c.lod = -1;
  }

  // ------------------------------------------------------------------ meshes

  private sharedIndex(lod: number) {
    if (!this.lodIndex[lod]) {
      const m = this.idx!.chunk / (this.idx!.cell << lod) + 1, out = new Uint16Array(gridIndexCount(m));
      gridIndex(m, 0, out, 0);
      this.lodIndex[lod] = new THREE.BufferAttribute(out, 1);
    }
    return this.lodIndex[lod];
  }

  /** A chunk's mesh at LOD0 (every 4 m node) or LOD1 (every other one), from its own heights. */
  private buildMesh(c: Chunk, lod: number) {
    const idx = this.idx!, H = c.H!, n = idx.heights.n, cell = idx.cell, st = 1 << lod, m = idx.chunk / (cell * st) + 1;
    if (this.scratchS.length < n * n) this.scratchS = new Float32Array(n * n);
    const SS = this.scratchS;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) SS[j * n + i] = this.surf(c.x0 + (i - 1) * cell, c.z0 + (j - 1) * cell, H[j * n + i]);
    const nv = m * m + 4 * m, pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3);
    // normals always from the 4 m neighbours (the apron covers the edges), so neighbouring chunks shade alike
    fillGrid(m, st, c.x0, c.z0, cell * st, cell, SS, n, 0, this.meshY, SKIRT[lod], pos, nrm, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(this.sharedIndex(lod));
    g.computeBoundingSphere();
    if (c.mesh) this.dropMesh(c);
    const mesh = new THREE.Mesh(g, c.mat!);
    mesh.renderOrder = 1.5;
    mesh.matrixAutoUpdate = false;
    this.object.add(mesh);
    c.mesh = mesh; c.lod = lod;
  }

  /** The coarse heights as surface, with a clamped one-node border (normals at the area's edge). */
  private *coarseSurface(): Generator<void, void> {
    const idx = this.idx!, co = idx.coarse, s = co.step, r = idx.rect, H = this.coarse!, w = co.w + 2;
    const S = this.coarseS ?? new Float32Array(w * (co.h + 2));
    for (let j = -1; j <= co.h; j++) {
      const jj = Math.max(0, Math.min(co.h - 1, j));
      for (let i = -1; i <= co.w; i++) {
        const ii = Math.max(0, Math.min(co.w - 1, i));
        S[(j + 1) * w + i + 1] = this.surf(r.minX + ii * s, r.minZ + jj * s, H[jj * co.w + ii]);
      }
      if (j % 48 === 0) yield;
    }
    this.coarseS = S;
  }

  /** LOD2: the coarse surface in blocks of 4 x 4 chunks, each chunk with its own skirt; a chunk drawn finer is left
   *  out of its block's index (rewritten in place when that changes). */
  private *buildBlocks(): Generator<void, void> {
    const idx = this.idx!, co = idx.coarse, s = co.step, S = this.coarseS!, w = co.w + 2;
    const m = idx.chunk / s + 1, per = m * m + 4 * m, ipc = gridIndexCount(m);
    for (let bz = 0; bz < Math.ceil(idx.rows / BLOCK); bz++) for (let bx = 0; bx < Math.ceil(idx.cols / BLOCK); bx++) {
      const members: Chunk[] = [];
      for (let cz = bz * BLOCK; cz < Math.min(idx.rows, (bz + 1) * BLOCK); cz++)
        for (let cx = bx * BLOCK; cx < Math.min(idx.cols, (bx + 1) * BLOCK); cx++) { const c = this.chunks[cz * idx.cols + cx]; if (c) members.push(c); }
      if (!members.length) continue;
      const pos = new Float32Array(members.length * per * 3), nrm = new Float32Array(members.length * per * 3), base: number[] = [];
      members.forEach((c, k) => {
        base.push(k * per);
        fillGrid(m, 1, c.x0, c.z0, s, s, S, w, c.cz * (m - 1) * w + c.cx * (m - 1), this.meshY, SKIRT[2], pos, nrm, k * per);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      const index = new THREE.BufferAttribute(new Uint16Array(members.length * ipc), 1);
      g.setIndex(index);
      g.computeBoundingSphere();
      g.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(g, this.coarseMat!);
      mesh.renderOrder = 1.5;
      mesh.matrixAutoUpdate = false;
      this.object.add(mesh);
      this.blocks.push({ members, base, shown: -1, mesh, index });
      yield;
    }
  }

  private updateBlocks() {
    const m = this.idx!.chunk / this.idx!.coarse.step + 1;
    for (const b of this.blocks) {
      let shown = 0;
      b.members.forEach((c, k) => { if (!c.mesh) shown |= 1 << k; });
      if (shown === b.shown) continue;
      b.shown = shown;
      const out = b.index.array as Uint16Array;
      let q = 0;
      b.members.forEach((c, k) => { if (shown & (1 << k)) q = gridIndex(m, b.base[k], out, q); });
      b.index.needsUpdate = true;
      b.mesh.geometry.setDrawRange(0, q);
      b.mesh.visible = q > 0;
    }
  }

  private disposeBlock(b: Block) {
    this.object.remove(b.mesh);
    b.mesh.geometry.dispose();
  }

  /** Stats for tests: chunks per state and LOD, visible LOD2 blocks. */
  info() {
    const s = { idle: 0, loading: 0, ready: 0, failed: 0, lod0: 0, lod1: 0, blocks: 0, attached: this.attached };
    for (const c of this.chunks) if (c) { s[c.state]++; if (c.mesh) s[c.lod === 0 ? 'lod0' : 'lod1']++; }
    s.blocks = this.blocks.filter((b) => b.mesh.visible).length;
    return s;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ctrl.abort();
    if (this.attached && this.idx) this.world.attachPlay(null, this.idx.rect, this.object);
    for (const c of this.chunks) if (c) this.evict(c);
    for (const b of this.blocks) this.disposeBlock(b);
    this.blocks = [];
    this.coarseMat?.dispose();
    if (this.coarseMask) { (this.coarseMask.image as ImageBitmap).close?.(); this.coarseMask.dispose(); }
    this.lodIndex = [];
  }
}

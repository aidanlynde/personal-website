// Small 2D geometry kit for the game's map queries: a uniform grid of int ids (CSR, no per-cell arrays), point in
// polygon, closest point on a ring, and the building footprints (shared by Trails.surfaceAt and Obstacles).
import type { OsmBuilding } from '../../journey/osm';
import type { Vec2 } from '../types';

export type Ring = Vec2[];

/** Ids bucketed into square cells. Built once from (cell, id) pairs; queries walk a contiguous slice. */
export class CellGrid {
  readonly nx: number;
  readonly nz: number;
  start: Int32Array;
  items: Int32Array;

  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number, readonly cell: number) {
    this.nx = Math.max(1, Math.ceil((x1 - x0) / cell));
    this.nz = Math.max(1, Math.ceil((z1 - z0) / cell));
    this.start = new Int32Array(this.nx * this.nz + 1);
    this.items = new Int32Array(0);
  }

  cx(x: number) { return Math.floor((x - this.x0) / this.cell); }
  cz(z: number) { return Math.floor((z - this.z0) / this.cell); }
  /** cell index, or -1 outside the grid */
  cellOf(x: number, z: number) {
    const i = this.cx(x), j = this.cz(z);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }

  /** fill from a callback that calls add(cell, id) for every pair (duplicates are fine) */
  build(fill: (add: (cell: number, id: number) => void) => void) {
    const cells: number[] = [], ids: number[] = [];
    fill((c, id) => { if (c >= 0) { cells.push(c); ids.push(id); } });
    const n = this.nx * this.nz, count = new Int32Array(n + 1);
    for (const c of cells) count[c + 1]++;
    for (let i = 0; i < n; i++) count[i + 1] += count[i];
    this.start = count.slice();
    this.items = new Int32Array(cells.length);
    const at = count.slice(0, n);
    for (let k = 0; k < cells.length; k++) this.items[at[cells[k]]++] = ids[k];
    return this;
  }

  /** add id to every cell overlapping the box */
  static boxCells(g: CellGrid, minX: number, minZ: number, maxX: number, maxZ: number, add: (cell: number) => void) {
    const i0 = Math.max(0, g.cx(minX)), i1 = Math.min(g.nx - 1, g.cx(maxX));
    const j0 = Math.max(0, g.cz(minZ)), j1 = Math.min(g.nz - 1, g.cz(maxZ));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) add(j * g.nx + i);
  }
}

export function pointInRing(x: number, z: number, r: Ring) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], zi = r[i][1], xj = r[j][0], zj = r[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

/** closest point on a closed ring: [x, z, distance] */
export function closestOnRing(x: number, z: number, r: Ring): [number, number, number] {
  let bx = r[0][0], bz = r[0][1], bd = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0], az = r[j][1], ex = r[i][0] - ax, ez = r[i][1] - az, L2 = ex * ex + ez * ez;
    const t = L2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
    const qx = ax + ex * t, qz = az + ez * t, d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < bd) { bd = d; bx = qx; bz = qz; }
  }
  return [bx, bz, Math.sqrt(bd)];
}

export function ringArea(r: Ring) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

/**
 * Push a circle (x, z, radius) out of a polygon (outer ring, holes are free space). Returns the move, or null when
 * the circle does not overlap the polygon.
 */
export function pushOut(x: number, z: number, rad: number, ring: Ring, holes?: Ring[]): [number, number] | null {
  let inside = pointInRing(x, z, ring);
  let edge = closestOnRing(x, z, ring);
  if (holes) for (const h of holes) {
    const e = closestOnRing(x, z, h);
    if (pointInRing(x, z, h)) inside = false;
    if (e[2] < edge[2]) edge = e;
  }
  const [qx, qz, d] = edge;
  if (inside) {
    // out through the nearest edge, then the radius beyond it
    const dx = qx - x, dz = qz - z, l = d || 1e-6;
    return [(dx / l) * (d + rad), (dz / l) * (d + rad)];
  }
  if (d >= rad) return null;
  const l = d || 1e-6;
  return [((x - qx) / l) * (rad - d), ((z - qz) / l) * (rad - d)];
}

// ------------------------------------------------------------------------------------------------ buildings
// Footprints from osm.json with the roof heights world.ts actually draws: this mirrors osm.ts buildingGeometry's
// storey and roof rules (which are private there), so standing on a roof puts the feet on the drawn roof.
const KIND: Record<string, number> = { chalet: 0, hotel: 1, church: 1, chapel: 1, hut: 5, other: 1, station: 4, barn: 3 };
const hash2 = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

function hull(pts: Ring): Ring {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Ring = [], up: Ring = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** minimum-area oriented box: centre, unit long axis, half length, half width (as osm.ts) */
function obb(r: Ring) {
  const h = hull(r);
  let best = { a: Infinity, c: [0, 0] as Vec2, ax: [1, 0] as Vec2, hl: 0, hw: 0 };
  for (let i = 0; i < h.length; i++) {
    const [x0, z0] = h[i], [x1, z1] = h[(i + 1) % h.length];
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of h) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const ar = (a1 - a0) * (b1 - b0);
    if (ar < best.a) {
      const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, long = a1 - a0 >= b1 - b0;
      best = { a: ar, c: [ca * ux - cb * uz, ca * uz + cb * ux], ax: long ? [ux, uz] : [-uz, ux], hl: (long ? a1 - a0 : b1 - b0) / 2, hw: (long ? b1 - b0 : a1 - a0) / 2 };
    }
  }
  return best;
}

type Roof = { eave: number; rise: number; c: Vec2; bx: Vec2; half: number };

export type Footprint = { ring: Ring; minX: number; minZ: number; maxX: number; maxZ: number; b: OsmBuilding; roof?: Roof };

export class Buildings {
  readonly list: Footprint[] = [];
  readonly grid: CellGrid;

  /** groundAt: the height function the building mesh was built on (world.terrain), for the roof heights */
  constructor(bs: OsmBuilding[], private groundAt: (x: number, z: number) => number) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const b of bs) {
      let ring = b.p.slice() as Ring;
      if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
      if (ring.length < 3) continue;
      if (ringArea(ring) < 0) ring = ring.reverse();
      if (Math.abs(ringArea(ring)) < 6) continue; // osm.ts skips these too
      const f: Footprint = { ring, minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity, b };
      for (const [x, z] of ring) { f.minX = Math.min(f.minX, x); f.maxX = Math.max(f.maxX, x); f.minZ = Math.min(f.minZ, z); f.maxZ = Math.max(f.maxZ, z); }
      x0 = Math.min(x0, f.minX); z0 = Math.min(z0, f.minZ); x1 = Math.max(x1, f.maxX); z1 = Math.max(z1, f.maxZ);
      this.list.push(f);
    }
    if (!this.list.length) { x0 = z0 = 0; x1 = z1 = 1; }
    const g = (this.grid = new CellGrid(x0 - 1, z0 - 1, x1 + 1, z1 + 1, 32));
    g.build((add) => this.list.forEach((f, id) => CellGrid.boxCells(g, f.minX, f.minZ, f.maxX, f.maxZ, (c) => add(c, id))));
  }

  /** the footprint containing (x, z), if any */
  at(x: number, z: number): Footprint | null {
    const c = this.grid.cellOf(x, z);
    if (c < 0) return null;
    const { start, items } = this.grid;
    for (let k = start[c]; k < start[c + 1]; k++) {
      const f = this.list[items[k]];
      if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && pointInRing(x, z, f.ring)) return f;
    }
    return null;
  }

  /** call fn for each footprint whose box overlaps the square around (x, z) */
  near(x: number, z: number, r: number, fn: (f: Footprint) => void) {
    const g = this.grid, seen = new Set<number>();
    CellGrid.boxCells(g, x - r, z - r, x + r, z + r, (c) => {
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const id = g.items[k];
        if (seen.has(id)) continue;
        seen.add(id);
        const f = this.list[id];
        if (x + r >= f.minX && x - r <= f.maxX && z + r >= f.minZ && z - r <= f.maxZ) fn(f);
      }
    });
  }

  /** roof surface height over (x, z) inside footprint f, as osm.ts builds it */
  roofHeight(f: Footprint, x: number, z: number) {
    if (!f.roof) f.roof = this.roofOf(f);
    const r = f.roof, d = Math.abs((x - r.c[0]) * r.bx[0] + (z - r.c[1]) * r.bx[1]);
    return r.eave + r.rise * Math.max(0, 1 - d / r.half);
  }

  private roofOf(f: Footprint): Roof {
    const { ring, b } = f, A = Math.abs(ringArea(ring));
    const kind = b.kind === 'chalet' && A < 45 && (b.levels ?? 1) <= 1 ? 3 : KIND[b.kind] ?? 1;
    const gMax = Math.max(...ring.map(([x, z]) => this.groundAt(x, z)));
    const box = obb(ring);
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const fill = A / Math.max(1, 4 * box.hl * box.hw);
    const flat = b.roof === 'flat' || kind === 4 || kind === 5;
    const tent = !flat && (fill < 0.78 || box.hw > 16);
    const roofH = flat ? 0 : Math.min(8, Math.max(1.6, box.hw * (kind === 1 ? 0.45 : 0.5)));
    const rnd = hash2(cx, cz);
    let wallH: number;
    if (b.levels) wallH = b.levels * (kind === 0 ? 2.75 : 3.2);
    else if (kind === 0) wallH = 2.9 + 2.7 * Math.min(4, Math.max(1, Math.round(A / 70 + rnd * 1.2)));
    else if (kind === 1 && b.kind === 'hotel') wallH = 3.2 * (3 + Math.round(rnd * 1.5 + Math.min(1.5, A / 600)));
    else if (b.kind === 'church' || b.kind === 'chapel') wallH = b.kind === 'church' ? 11 : 5;
    else if (kind === 5) wallH = 13;
    else wallH = Math.max(3, (b.h || 6) - roofH);
    const eave = gMax + wallH + (kind === 3 ? 1.2 : 0);
    const bx: Vec2 = [-box.ax[1], box.ax[0]];
    if (flat) return { eave, rise: 0, c: box.c, bx, half: 1 };
    if (tent) return { eave: eave - 0.15, rise: Math.min(7, Math.max(2, box.hw * 0.42)), c: box.c, bx, half: box.hw + 0.6 };
    return { eave: eave - 0.15, rise: roofH, c: box.c, bx, half: box.hw + 0.7 };
  }
}

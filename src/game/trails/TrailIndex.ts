// Trails: what the player is near and what the ground is, from game.json. Everything here runs every physics step,
// so it is all flat typed arrays and uniform grids (64 m cells): a query touches a handful of cells.
import type { GameData, Lift, Season, Surface, Takeoff, TrailHit, TrailKind, Trails } from '../types';
import { CellGrid, type Buildings, type Ring } from './geom';

const CELL = 64;
const BIT: Record<TrailKind, number> = { piste: 1, bike: 2, path: 4, road: 8, climb: 16 };
/** how far from the centre line a trail is underfoot, metres */
const HALF: Record<TrailKind, number> = { piste: 15, bike: 1.5, path: 1.2, road: 3, climb: 1.5 };
/** area kinds in the order they win when they overlap (a lake in a meadow is a lake) */
const AREA_RANK: Partial<Record<Surface, number>> = { water: 0, piste: 1, glacier: 2, rock: 3, scree: 4, forest: 5, meadow: 6 };

export class TrailIndex implements Trails {
  // segments: a, b endpoints (x, z), heights, owning trail, 3D arc length at a, kind bit
  private seg: Float32Array;
  private segY: Float32Array;
  private segTrail: Int32Array;
  private segArc: Float32Array;
  private segBit: Uint8Array;
  private segs: CellGrid;
  // areas: per cell, a list of (area, is the cell centre inside, edges crossing the cell), best rank first
  private areas: CellGrid;
  private entArea: Int32Array = new Int32Array(0);
  private entIn: Uint8Array = new Uint8Array(0);
  private entE0: Int32Array = new Int32Array(0);
  private entE1: Int32Array = new Int32Array(0);
  private edgeIds: Int32Array = new Int32Array(0);
  private edges: Float32Array = new Float32Array(0);
  private groundAt?: (x: number, z: number) => number;
  private buildings?: Buildings;

  constructor(readonly data: GameData, opts: { groundAt?: (x: number, z: number) => number; buildings?: Buildings } = {}) {
    this.groundAt = opts.groundAt;
    this.buildings = opts.buildings;
    let n = 0;
    for (const t of data.trails) n += Math.max(0, t.line.length - 1);
    this.seg = new Float32Array(n * 4); this.segY = new Float32Array(n * 2);
    this.segTrail = new Int32Array(n); this.segArc = new Float32Array(n); this.segBit = new Uint8Array(n);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, k = 0;
    data.trails.forEach((t, ti) => {
      let s = 0;
      for (let i = 0; i < t.line.length - 1; i++, k++) {
        const a = t.line[i], b = t.line[i + 1];
        this.seg.set([a[0], a[2], b[0], b[2]], k * 4); this.segY.set([a[1], b[1]], k * 2);
        this.segTrail[k] = ti; this.segArc[k] = s; this.segBit[k] = BIT[t.kind];
        s += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        x0 = Math.min(x0, a[0], b[0]); x1 = Math.max(x1, a[0], b[0]); z0 = Math.min(z0, a[2], b[2]); z1 = Math.max(z1, a[2], b[2]);
      }
    });
    for (const a of data.areas) for (const [x, z] of a.ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    if (!isFinite(x0)) { x0 = z0 = 0; x1 = z1 = 1; }
    const S = this.seg;
    const g = (this.segs = new CellGrid(x0 - CELL, z0 - CELL, x1 + CELL, z1 + CELL, CELL));
    g.build((add) => {
      const h = CELL * 0.7072;
      for (let i = 0; i < n; i++) {
        const ax = S[i * 4], az = S[i * 4 + 1], bx = S[i * 4 + 2], bz = S[i * 4 + 3];
        // every cell whose centre is within half a diagonal of the segment (long straight roads cross many cells)
        CellGrid.boxCells(g, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => {
          const cx = g.x0 + ((c % g.nx) + 0.5) * CELL, cz = g.z0 + (Math.floor(c / g.nx) + 0.5) * CELL;
          if (segDist2(cx, cz, ax, az, bx, bz) <= h * h) add(c, i);
        });
      }
    });
    this.areas = new CellGrid(x0 - CELL, z0 - CELL, x1 + CELL, z1 + CELL, CELL);
    this.buildAreas();
  }

  // ------------------------------------------------------------------------------------------------ trails

  nearest(x: number, z: number, kinds: TrailKind[], maxDist = 60): TrailHit | null {
    let mask = 0;
    for (const k of kinds) mask |= BIT[k];
    const g = this.segs, S = this.seg, ci = g.cx(x), cj = g.cz(z), R = Math.ceil(maxDist / CELL);
    let best = -1, bd = maxDist * maxDist, bt = 0;
    // rings of cells outward; a cell in ring r is at least (r - 1) cells away, so stop once the best beats that
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && Math.sqrt(bd) <= (r - 1) * CELL) break;
      for (let j = cj - r; j <= cj + r; j++) {
        if (j < 0 || j >= g.nz) continue;
        const edge = j === cj - r || j === cj + r;
        for (let i = ci - r; i <= ci + r; i += edge ? 1 : 2 * r || 1) {
          if (i < 0 || i >= g.nx) continue;
          const c = j * g.nx + i;
          for (let q = g.start[c]; q < g.start[c + 1]; q++) {
            const s = g.items[q];
            if (!(this.segBit[s] & mask)) continue;
            const ax = S[s * 4], az = S[s * 4 + 1], ex = S[s * 4 + 2] - ax, ez = S[s * 4 + 3] - az, L2 = ex * ex + ez * ez;
            const t = L2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
            const d = (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2;
            if (d < bd) { bd = d; best = s; bt = t; }
          }
        }
      }
    }
    if (best < 0) return null;
    const s = best, ax = S[s * 4], az = S[s * 4 + 1], bx = S[s * 4 + 2], bz = S[s * 4 + 3];
    const ay = this.segY[s * 2], by = this.segY[s * 2 + 1];
    const px = ax + (bx - ax) * bt, pz = az + (bz - az) * bt;
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz) || 1;
    const py = this.groundAt ? this.groundAt(px, pz) : ay + dy * bt;
    return {
      trail: this.data.trails[this.segTrail[s]], dist: Math.sqrt(bd),
      point: [px, py, pz], dir: [dx / L, dy / L, dz / L], s: this.segArc[s] + L * bt,
    };
  }

  /** the trail kind underfoot (within its half width), best first: road, bike trail, path, piste */
  private trailUnder(x: number, z: number, mask: number): TrailKind | null {
    const g = this.segs, S = this.seg, r = HALF.piste;
    let found = 0;
    CellGrid.boxCells(g, x - r, z - r, x + r, z + r, (c) => {
      for (let q = g.start[c]; q < g.start[c + 1]; q++) {
        const s = g.items[q], bit = this.segBit[s];
        if (!(bit & mask) || found & bit) continue;
        const h = HALF[KIND_OF[bit]];
        if (segDist2(x, z, S[s * 4], S[s * 4 + 1], S[s * 4 + 2], S[s * 4 + 3]) <= h * h) found |= bit;
      }
    });
    if (!found) return null;
    for (const k of ['road', 'bike', 'path', 'climb', 'piste'] as TrailKind[]) if (found & BIT[k]) return k;
    return null;
  }

  surfaceAt(x: number, z: number, season: Season): Surface {
    if (this.buildings?.at(x, z)) return 'building';
    const area = this.areaAt(x, z, season === 'summer');
    if (season === 'winter') {
      // snow on everything but rock, forest and glacier; pistes are groomed, roads in the village cleared
      if (area === 'piste') return 'piste';
      const t = this.trailUnder(x, z, BIT.piste | BIT.road);
      if (t === 'road') return 'road';
      if (t === 'piste') return 'piste';
      if (area === 'rock' || area === 'forest' || area === 'glacier') return area;
      return 'offpiste';
    }
    const t = this.trailUnder(x, z, BIT.road | BIT.bike | BIT.path | BIT.climb);
    if (t === 'road') return 'road';
    if (t === 'bike') return 'bikeTrail';
    if (t === 'path') return 'path';
    if (t === 'climb') return 'rock';
    return area ?? 'meadow';
  }

  // ------------------------------------------------------------------------------------------------ places

  stationsNear(x: number, z: number, r: number) {
    const out: { lift: Lift; end: 'bottom' | 'top'; dist: number }[] = [];
    for (const lift of this.data.lifts) {
      for (const end of ['bottom', 'top'] as const) {
        const p = lift[end].pos, d = Math.hypot(p[0] - x, p[2] - z);
        if (d <= r) out.push({ lift, end, dist: d });
      }
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  takeoffNear(x: number, z: number, r: number): Takeoff | null {
    let best: Takeoff | null = null, bd = r;
    for (const t of this.data.takeoffs) {
      const d = Math.hypot(t.pos[0] - x, t.pos[2] - z);
      if (d <= bd) { bd = d; best = t; }
    }
    return best;
  }

  // ------------------------------------------------------------------------------------------------ areas

  /** the land cover at (x, z): the best ranked area containing it, or null. Summer pistes are just the meadow or
   *  scree they are made on, so `noPiste` looks through them. */
  areaAt(x: number, z: number, noPiste = false): Surface | null {
    const g = this.areas, c = g.cellOf(x, z);
    if (c < 0) return null;
    const cx = g.x0 + ((c % g.nx) + 0.5) * CELL, cz = g.z0 + (Math.floor(c / g.nx) + 0.5) * CELL;
    const E = this.edges;
    for (let q = g.start[c]; q < g.start[c + 1]; q++) {
      const e = g.items[q];
      if (noPiste && this.data.areas[this.entArea[e]].kind === 'piste') continue;
      // inside = the cell centre's state, flipped by each edge crossed on the way from the centre to the point
      let inside = this.entIn[e] === 1;
      for (let k = this.entE0[e]; k < this.entE1[e]; k++) {
        const id = this.edgeIds[k] * 4;
        if (crosses(x, z, cx, cz, E[id], E[id + 1], E[id + 2], E[id + 3])) inside = !inside;
      }
      if (inside) return this.data.areas[this.entArea[e]].kind;
    }
    return null;
  }

  private buildAreas() {
    const g = this.areas, areas = this.data.areas;
    const edges: number[] = [];
    const ents: { cell: number; area: number; rank: number; inside: boolean; ids: number[] }[] = [];
    areas.forEach((a, ai) => {
      const rank = AREA_RANK[a.kind];
      if (rank === undefined || a.ring.length < 3) return;
      const rings: Ring[] = [a.ring, ...(a.holes ?? [])];
      let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
      for (const [x, z] of a.ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
      const i0 = Math.max(0, g.cx(minX)), i1 = Math.min(g.nx - 1, g.cx(maxX)), j0 = Math.max(0, g.cz(minZ)), j1 = Math.min(g.nz - 1, g.cz(maxZ));
      const W = i1 - i0 + 1, H = j1 - j0 + 1;
      if (W <= 0 || H <= 0) return;
      // edges into the cells they touch; crossings of each row's centre line for the centres' inside state
      const cellEdges = new Map<number, number[]>();
      const rows: number[][] = Array.from({ length: H }, () => []);
      for (const r of rings) {
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          const ax = r[j][0], az = r[j][1], bx = r[i][0], bz = r[i][1];
          const id = edges.length / 4;
          edges.push(ax, az, bx, bz);
          CellGrid.boxCells(g, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (c) => {
            let l = cellEdges.get(c);
            if (!l) cellEdges.set(c, (l = []));
            l.push(id);
          });
          const zlo = Math.min(az, bz), zhi = Math.max(az, bz);
          for (let row = Math.max(j0, Math.ceil((zlo - g.z0) / CELL - 0.5)); row <= Math.min(j1, Math.floor((zhi - g.z0) / CELL - 0.5)); row++) {
            const zc = g.z0 + (row + 0.5) * CELL;
            if (az > zc !== bz > zc) rows[row - j0].push(ax + ((zc - az) * (bx - ax)) / (bz - az));
          }
        }
      }
      for (let row = 0; row < H; row++) {
        const xs = rows[row].sort((p, q) => p - q);
        let k = 0;
        for (let col = 0; col < W; col++) {
          const xc = g.x0 + (i0 + col + 0.5) * CELL;
          while (k < xs.length && xs[k] < xc) k++;
          const c = (j0 + row) * g.nx + i0 + col, ids = cellEdges.get(c), inside = (k & 1) === 1;
          if (inside || ids) ents.push({ cell: c, area: ai, rank, inside, ids: ids ?? [] });
        }
      }
    });
    ents.sort((p, q) => p.cell - q.cell || p.rank - q.rank);
    const n = ents.length;
    this.entArea = new Int32Array(n); this.entIn = new Uint8Array(n); this.entE0 = new Int32Array(n); this.entE1 = new Int32Array(n);
    const ids: number[] = [];
    ents.forEach((e, i) => {
      this.entArea[i] = e.area; this.entIn[i] = e.inside ? 1 : 0;
      this.entE0[i] = ids.length; for (const id of e.ids) ids.push(id); this.entE1[i] = ids.length;
    });
    this.edgeIds = Int32Array.from(ids);
    this.edges = Float32Array.from(edges);
    // entries are already in cell order, best rank first, so the grid's slices keep that order
    g.build((add) => ents.forEach((e, i) => add(e.cell, i)));
  }
}

const KIND_OF: Record<number, TrailKind> = { 1: 'piste', 2: 'bike', 4: 'path', 8: 'road', 16: 'climb' };

function segDist2(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez;
  const t = L2 > 1e-9 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / L2)) : 0;
  return (x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2;
}

/** do segments p-q and a-b properly cross */
function crosses(px: number, pz: number, qx: number, qz: number, ax: number, az: number, bx: number, bz: number) {
  const d1 = (bx - ax) * (pz - az) - (bz - az) * (px - ax), d2 = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
  if (d1 > 0 === d2 > 0) return false;
  const d3 = (qx - px) * (az - pz) - (qz - pz) * (ax - px), d4 = (qx - px) * (bz - pz) - (qz - pz) * (bx - px);
  return d3 > 0 !== d4 > 0;
}


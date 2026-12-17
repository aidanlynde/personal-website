// Real places from OpenStreetMap (public/journey/osm.json, baked by journey-tools/osm_bake.mjs; © OpenStreetMap
// contributors, ODbL). Everything is already in the scene's metric frame. This module turns it into:
//   - the walking route (Stellisee, the 5-Seenweg down to Findeln, Zermatt's Bahnhofstrasse, Furi, Schwarzsee,
//     the switchbacks up the Hörnli ridge to the hut, the Hörnligrat to the summit), replacing the prototype trail
//   - buildings extruded from their real footprints, with roofs fitted to them
//   - lift cables with pylons and moving cabins, the railways with a Gornergrat train, footpaths and the river
import * as THREE from 'three';
import type { Route, Vec3 } from './data';
import type { Terrain } from './terrain';

export type OsmBuilding = { p: [number, number][]; y: number; h: number; kind: string; roof?: string; name?: string; levels?: number };
export type OsmLift = { name?: string; type: string; line: Vec3[]; stations: { name?: string; x: number; y: number; z: number }[]; tunnel?: boolean };
export type OsmPoi = { name: string; kind: string; x: number; y: number; z: number };
export type Osm = {
  meta: { source: string };
  trail: Vec3[];
  trailMarks: Record<string, number>;
  buildings: OsmBuilding[];
  lifts: OsmLift[];
  rail: { name?: string; line: Vec3[] }[];
  water: { rivers: { name?: string; line: Vec3[] }[]; lakes: unknown[] };
  pois: OsmPoi[];
  paths: Vec3[][];
};

export const poi = (osm: Osm, kind: string, name?: RegExp) => osm.pois.find((p) => p.kind === kind && (!name || name.test(p.name)));

/** Replace the prototype trail with the real one. Stops keep their meaning (Lake, Shore, Base = the hut, Ridge,
 *  Summit) and the village is marked from the north end of Bahnhofstrasse to the Matterhorn Express valley station. */
export function applyOsmTrail(route: Route, osm: Osm) {
  const tr = route.trail;
  if (tr.town) return;
  const pts = osm.trail;
  const S = [0];
  for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const L = S[S.length - 1], m = osm.trailMarks;
  // the marks were measured on the same polyline; rescale in case of rounding
  const k = L / (m.summit || L);
  const base = m.hut * k;
  const stopsM = [0, 236, base, Math.min(L - 300, base + 1084), L];
  const idx = (s: number) => { let i = 0; while (i < S.length - 1 && S[i] < s) i++; return i; };
  tr.points = pts.map((p) => [p[0], p[1], p[2]] as Vec3);
  tr.stops = stopsM.map((s) => s / L);
  tr.stopIndex = stopsM.map(idx);
  tr.town = [(m.zermattN * k) / L, (m.matterhornExpressValley * k) / L];
}

// ------------------------------------------------------------------------------------------------ buildings
// kinds in the shader: 0 chalet (stone ground floor, larch above), 1 plastered stone (hotels, the hut), 2 tower,
// 3 granary (a "Mazot" raised on stone stilts and discs), 4 station / modern, 5 the Hörnli hut
const KIND: Record<string, number> = { chalet: 0, hotel: 1, church: 1, chapel: 1, hut: 5, other: 1, station: 4, barn: 3 };

type Ring = [number, number][];

const hash2 = (x: number, z: number) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };

function area(r: Ring) { let a = 0; for (let i = 0; i < r.length; i++) { const [x0, z0] = r[i], [x1, z1] = r[(i + 1) % r.length]; a += x0 * z1 - x1 * z0; } return a / 2; }

function hull(pts: Ring): Ring {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Ring = [], up: Ring = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** Minimum-area oriented rectangle: centre, unit long axis, half length along it, half width across. */
function obb(r: Ring) {
  const h = hull(r);
  let best = { a: Infinity, c: [0, 0], ax: [1, 0], hl: 0, hw: 0 };
  for (let i = 0; i < h.length; i++) {
    const [x0, z0] = h[i], [x1, z1] = h[(i + 1) % h.length];
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of h) { const a = x * ux + z * uz, b = -x * uz + z * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const ar = (a1 - a0) * (b1 - b0);
    if (ar < best.a) {
      const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
      const long = a1 - a0 >= b1 - b0;
      best = {
        a: ar, c: [ca * ux - cb * uz, ca * uz + cb * ux],
        ax: long ? [ux, uz] : [-uz, ux], hl: (long ? a1 - a0 : b1 - b0) / 2, hw: (long ? b1 - b0 : a1 - a0) / 2,
      };
    }
  }
  return best;
}

class GeoBuilder {
  pos: number[] = []; nrm: number[] = []; fac: number[] = []; kind: number[] = []; roof: number[] = [];
  tri(a: Vec3, b: Vec3, c: Vec3, fa: number[], fb: number[], fc: number[], kind: number, roof: number, outward?: Vec3) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((q) => q / l);
    if (outward && n[0] * outward[0] + n[1] * outward[1] + n[2] * outward[2] < 0) { [b, c] = [c, b]; [fb, fc] = [fc, fb]; n = n.map((q) => -q); }
    for (const [p, f] of [[a, fa], [b, fb], [c, fc]] as [Vec3, number[]][]) {
      this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]); this.fac.push(f[0], f[1], f[2]); this.kind.push(kind); this.roof.push(roof);
    }
  }
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, fa: number[], fb: number[], fc: number[], fd: number[], kind: number, roof: number, out?: Vec3) {
    this.tri(a, b, c, fa, fb, fc, kind, roof, out); this.tri(a, c, d, fa, fc, fd, kind, roof, out);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('aFac', new THREE.Float32BufferAttribute(this.fac, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setAttribute('aRoof', new THREE.Float32BufferAttribute(this.roof, 1));
    return g;
  }
}

/** All the footprints as one mesh. aFac = (metres along the wall, metres above the ground floor, 0); aRoof: 0 wall,
 *  1 roof, 2 gable end (wall material up in the roof). */
export function buildingGeometry(bs: OsmBuilding[], terrain: Terrain) {
  const G = new GeoBuilder();
  for (const b of bs) {
    let ring = b.p.slice();
    if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
    if (ring.length < 3) continue;
    if (area(ring) < 0) ring = ring.reverse();
    const A = Math.abs(area(ring));
    if (A < 6) continue;
    const kind = b.kind === 'chalet' && A < 45 && (b.levels ?? 1) <= 1 ? 3 : KIND[b.kind] ?? 1;
    const g = ring.map(([x, z]) => terrain.groundAt(x, z));
    const gMin = Math.min(...g), gMax = Math.max(...g);
    const box = obb(ring);
    const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
    const fill = A / Math.max(1, 4 * box.hl * box.hw);
    const flat = b.roof === 'flat' || kind === 4 || kind === 5;
    // outlines that aren't near-rectangles get a roof that rises from every eave toward a ridge over the middle
    const tent = !flat && (fill < 0.78 || box.hw > 16);
    const hip = !flat && !tent && (b.roof === 'hipped' || (kind === 1 && box.hl < box.hw * 1.6 && box.hw > 7));
    // Valais roofs are shallow (about 27 degrees), laid with gneiss slabs
    const roofH = flat ? 0 : Math.min(8, Math.max(1.6, box.hw * (kind === 1 ? 0.45 : 0.5)));
    // OSM mostly has no heights here, so storeys follow the footprint: a stone ground floor and timber floors above
    // for chalets (1-2 for a hut-sized one, up to 4 in the big village houses), more for the hotels
    const rnd = hash2(cx, cz);
    let wallH: number;
    if (b.levels) wallH = b.levels * (kind === 0 ? 2.75 : 3.2);
    else if (kind === 0) wallH = 2.9 + 2.7 * Math.min(4, Math.max(1, Math.round(A / 70 + rnd * 1.2)));
    else if (kind === 1 && b.kind === 'hotel') wallH = 3.2 * (3 + Math.round(rnd * 1.5 + Math.min(1.5, A / 600)));
    else if (b.kind === 'church' || b.kind === 'chapel') wallH = b.kind === 'church' ? 11 : 5;
    else if (kind === 5) wallH = 13;
    else wallH = Math.max(3, (b.h || 6) - roofH);
    const eave = gMax + wallH + (kind === 3 ? 1.2 : 0);
    const base = gMin - 4; // sunk so none float where the coarse mesh dips below the data
    // walls
    let u = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
      const len = Math.hypot(x1 - x0, z1 - z0);
      if (len < 0.05) continue;
      const out: Vec3 = [(z1 - z0) / len, 0, -(x1 - x0) / len];
      // make sure it points away from the centre
      if ((x0 + x1) / 2 - cx > 0 !== out[0] > 0 && Math.abs(out[0]) > Math.abs(out[2])) out[0] *= -1, out[2] *= -1;
      else if ((z0 + z1) / 2 - cz > 0 !== out[2] > 0 && Math.abs(out[2]) >= Math.abs(out[0])) out[0] *= -1, out[2] *= -1;
      const yb = base - gMax, yt = eave - gMax;
      G.quad([x0, base, z0], [x1, base, z1], [x1, eave, z1], [x0, eave, z0],
        [u, yb, 0], [u + len, yb, 0], [u + len, yt, 0], [u, yt, 0], kind, 0, out);
      u += len;
    }
    const ax = box.ax, bx = [-ax[1], ax[0]];
    const P = (a: number, b2: number, y: number): Vec3 => [box.c[0] + ax[0] * a + bx[0] * b2, y, box.c[1] + ax[1] * a + bx[1] * b2];
    if (tent) {
      // the outline pulled in toward the middle (shrunk more across the short way, so long houses keep a ridge)
      const rh = Math.min(7, Math.max(2, box.hw * 0.42)), top = eave + rh, ov = 0.6;
      const sa = 0.1, sb = 0.02;
      const inner = ring.map(([x, z]) => {
        const dx = x - box.c[0], dz = z - box.c[1];
        const a = dx * ax[0] + dz * ax[1], b2 = dx * bx[0] + dz * bx[1];
        // a true hip: every eave pulled in by the half width, so the ridge runs along the long way
        const ia = Math.sign(a) * Math.max(Math.abs(a) * sa, Math.abs(a) - box.hw), ib = Math.sign(b2) * Math.max(Math.abs(b2) * sb, Math.abs(b2) - box.hw);
        return [box.c[0] + ax[0] * ia + bx[0] * ib, box.c[1] + ax[1] * ia + bx[1] * ib] as [number, number];
      });
      const outer = ring.map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + (dx / l) * ov, z + (dz / l) * ov] as [number, number]; });
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const o0: Vec3 = [outer[i][0], eave - 0.15, outer[i][1]], o1: Vec3 = [outer[j][0], eave - 0.15, outer[j][1]];
        const i0: Vec3 = [inner[i][0], top, inner[i][1]], i1: Vec3 = [inner[j][0], top, inner[j][1]];
        const mx = (o0[0] + o1[0]) / 2 - cx, mz = (o0[2] + o1[2]) / 2 - cz;
        const el = Math.hypot(o1[0] - o0[0], o1[2] - o0[2]), slope = Math.hypot(i0[0] - o0[0], i0[2] - o0[2]) + rh;
        G.quad(o0, o1, i1, i0, [0, 0, 0], [el, 0, 0], [el, slope, 0], [0, slope, 0], kind, 1, [mx, 1, mz]);
      }
    } else if (flat) {
      // a flat roof on the real outline, with a low parapet line drawn by the shader
      const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
      for (const [i0, i1, i2] of tris) {
        const p = [ring[i0], ring[i1], ring[i2]].map(([x, z]) => [x, eave, z] as Vec3);
        G.tri(p[0], p[1], p[2], [p[0][0], 0, p[0][2]], [p[1][0], 0, p[1][2]], [p[2][0], 0, p[2][2]], kind, 1, [0, 1, 0]);
      }
    } else {
      const ov = 0.7, L = box.hl + ov, W = box.hw + ov, top = eave + roofH, e = eave - 0.15;
      const up: Vec3 = [0, 1, 0];
      if (hip) {
        const r = Math.max(0, L - W);
        G.quad(P(-L, -W, e), P(L, -W, e), P(r, 0, top), P(-r, 0, top), [0, 0, 0], [2 * L, 0, 0], [L + r, W, 0], [L - r, W, 0], kind, 1, [-bx[0], 1, -bx[1]]);
        G.quad(P(L, W, e), P(-L, W, e), P(-r, 0, top), P(r, 0, top), [0, 0, 0], [2 * L, 0, 0], [L + r, W, 0], [L - r, W, 0], kind, 1, [bx[0], 1, bx[1]]);
        G.tri(P(L, -W, e), P(L, W, e), P(r, 0, top), [0, 0, 0], [2 * W, 0, 0], [W, W, 0], kind, 1, [ax[0], 1, ax[1]]);
        G.tri(P(-L, W, e), P(-L, -W, e), P(-r, 0, top), [0, 0, 0], [2 * W, 0, 0], [W, W, 0], kind, 1, [-ax[0], 1, -ax[1]]);
      } else {
        // a gable along the long axis: two slopes past the walls, the gable ends in the wall material
        G.quad(P(-L, -W, e), P(L, -W, e), P(L, 0, top), P(-L, 0, top), [0, 0, 0], [2 * L, 0, 0], [2 * L, W, 0], [0, W, 0], kind, 1, [-bx[0], 1, -bx[1]]);
        G.quad(P(L, W, e), P(-L, W, e), P(-L, 0, top), P(L, 0, top), [0, 0, 0], [2 * L, 0, 0], [2 * L, W, 0], [0, W, 0], kind, 1, [bx[0], 1, bx[1]]);
        const hl = box.hl, hw = box.hw;
        G.tri(P(hl, -hw, eave), P(hl, hw, eave), P(hl, 0, top - 0.05), [0, eave - gMax, 0], [2 * hw, eave - gMax, 0], [hw, top - gMax, 0], kind, 2, [ax[0], 0, ax[1]]);
        G.tri(P(-hl, hw, eave), P(-hl, -hw, eave), P(-hl, 0, top - 0.05), [0, eave - gMax, 0], [2 * hw, eave - gMax, 0], [hw, top - gMax, 0], kind, 2, [-ax[0], 0, -ax[1]]);
        void up;
      }
    }
    // the church: a bell tower with its spire at the end of the nave facing the square
    if (b.kind === 'church' && A > 200) {
      const end = box.hl - 3.2, tw = 3.4, th = gMax + 34, sp = 17;
      const t = (a: number, b2: number, y: number) => P(end + a, b2, y);
      const corners: [number, number][] = [[-tw, -tw], [tw, -tw], [tw, tw], [-tw, tw]];
      for (let i = 0; i < 4; i++) {
        const [a0, b0] = corners[i], [a1, b1] = corners[(i + 1) % 4];
        const o = t((a0 + a1) / 2, (b0 + b1) / 2, 0), c0 = t(0, 0, 0);
        const out: Vec3 = [o[0] - c0[0], 0, o[2] - c0[2]];
        G.quad(t(a0, b0, base), t(a1, b1, base), t(a1, b1, th), t(a0, b0, th), [i * 2 * tw, base - gMax, 0], [(i + 1) * 2 * tw, base - gMax, 0], [(i + 1) * 2 * tw, th - gMax, 0], [i * 2 * tw, th - gMax, 0], 2, 0, out);
        G.tri(t(a0, b0, th), t(a1, b1, th), t(0, 0, th + sp), [0, 0, 0], [2 * tw, 0, 0], [tw, sp, 0], 2, 1, [out[0], 0.4, out[2]]);
      }
    }
  }
  return G.geometry();
}

// ------------------------------------------------------------------------------------------------ lines
/** Lines drawn in ink: footpaths (faint), the route itself (a dashed trace), rails, the river, lift cables and
 *  pylons. aInk: weight 0..1; aDash: metres along the line (for the trail's dash). */
export function lineGeometry(osm: Osm, terrain: Terrain, trail: Vec3[]) {
  const pos: number[] = [], ink: number[] = [], dash: number[] = [];
  const drape = (p: Vec3, lift: number): Vec3 => [p[0], Math.max(p[1], terrain.groundAt(p[0], p[2])) + lift, p[2]];
  const add = (line: Vec3[], w: number, lift: number, dashed = false, raw = false) => {
    let d = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const a = raw ? line[i] : drape(line[i], lift), b = raw ? line[i + 1] : drape(line[i + 1], lift);
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      pos.push(...a, ...b); ink.push(w, w); dash.push(dashed ? d : -1, dashed ? d + l : -1);
      d += l;
    }
  };
  for (const p of osm.paths) add(p, 0.35, 1.2);
  add(trail, 1, 1.6, true);
  for (const r of osm.rail) add(r.line, 0.75, 0.8);
  for (const r of osm.water.rivers) add(r.line, 0.6, 0.5);
  for (const l of osm.lifts) {
    if (l.tunnel) continue;
    const c = cable(l, terrain);
    add(c, 0.8, 0, false, true);
    // pylons at the intermediate vertices
    for (let i = 1; i < l.line.length - 1; i++) {
      const g = terrain.groundAt(l.line[i][0], l.line[i][2]);
      add([[l.line[i][0], g - 1, l.line[i][2]], [l.line[i][0], g + pylonH(l), l.line[i][2]]], 0.9, 0, false, true);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aInk', new THREE.Float32BufferAttribute(ink, 1));
  g.setAttribute('aDash', new THREE.Float32BufferAttribute(dash, 1));
  return g;
}

const pylonH = (l: OsmLift) => (l.type === 'chair_lift' || l.type === 't-bar' ? 9 : l.type === 'cable_car' ? 26 : 16);

/** A lift's cable: over each pylon and station, sagging between them. */
export function cable(l: OsmLift, terrain: Terrain): Vec3[] {
  const v = l.line.map((p, i) => {
    const g = terrain.groundAt(p[0], p[2]);
    const end = i === 0 || i === l.line.length - 1;
    return [p[0], g + (end ? 7 : pylonH(l)), p[2]] as Vec3;
  });
  const out: Vec3[] = [];
  for (let i = 0; i < v.length - 1; i++) {
    const a = v[i], b = v[i + 1], span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(2, Math.ceil(span / 25)), sag = Math.min(40, span * 0.035);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]);
    }
  }
  out.push(v[v.length - 1]);
  return out;
}

/** Points along a polyline by distance. */
export class Path {
  S: number[] = [0];
  constructor(public pts: Vec3[]) {
    for (let i = 1; i < pts.length; i++) this.S.push(this.S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  }
  get length() { return this.S[this.S.length - 1]; }
  at(s: number): Vec3 {
    const S = this.S, p = this.pts;
    s = Math.min(this.length, Math.max(0, s));
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const t = (s - S[lo]) / Math.max(1e-6, S[hi] - S[lo]);
    return [p[lo][0] + (p[hi][0] - p[lo][0]) * t, p[lo][1] + (p[hi][1] - p[lo][1]) * t, p[lo][2] + (p[hi][2] - p[lo][2]) * t];
  }
}

// ------------------------------------------------------------------------------------------------ moving things
const DOT_MAT = (S: { DOT_VERT: string; DOT_FRAG: string }) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, vertexShader: S.DOT_VERT, fragmentShader: S.DOT_FRAG,
  uniforms: { uPx: { value: 1 }, uFocal: { value: 800 }, uClip: { value: 0 } },
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthWrite: false,
});

/** Gondola cabins and cable cars running along their cables, and the Gornergrat train climbing out of Zermatt. */
export class Movers {
  private runs: { path: Path; n: number; speed: number; shuttle: boolean; size: number }[] = [];
  private train: Path | null = null;
  private attr: THREE.BufferAttribute;
  readonly points: THREE.Points;
  readonly mat: THREE.ShaderMaterial;
  private count = 0;

  constructor(osm: Osm, terrain: Terrain, shaders: { DOT_VERT: string; DOT_FRAG: string }) {
    for (const l of osm.lifts) {
      if (l.tunnel || l.line.length < 2) continue;
      const path = new Path(cable(l, terrain).map((p) => [p[0], p[1] - 3, p[2]] as Vec3));
      const L = path.length;
      if (l.type === 'gondola' || l.type === 'mixed_lift') this.runs.push({ path, n: Math.max(2, Math.round(L / 90)), speed: 6, shuttle: false, size: 4 });
      else if (l.type === 'chair_lift') this.runs.push({ path, n: Math.max(2, Math.round(L / 60)), speed: 5, shuttle: false, size: 2.6 });
      else if (l.type === 'cable_car') this.runs.push({ path, n: 1, speed: 10, shuttle: true, size: 9 });
    }
    // the Gornergrat line: the longest rail polyline that starts by the GGB station and climbs
    const ggb = osm.rail.filter((r) => /gornergrat|GGB/i.test(r.name ?? '')).sort((a, b) => b.line.length - a.line.length)[0];
    if (ggb && ggb.line.length > 10) this.train = new Path(ggb.line.map((p) => [p[0], terrain.groundAt(p[0], p[2]) + 2.2, p[2]] as Vec3));
    for (const r of this.runs) this.count += r.shuttle ? 2 : r.n * 2;
    if (this.train) this.count += 2 * 4;
    this.attr = new THREE.BufferAttribute(new Float32Array(this.count * 3), 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    const size = new Float32Array(this.count);
    let i = 0;
    for (const r of this.runs) for (let k = 0; k < (r.shuttle ? 2 : r.n * 2); k++) size[i++] = r.size;
    while (i < this.count) size[i++] = 5;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.attr);
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    this.mat = DOT_MAT(shaders);
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  update(time: number, dpr: number, focalPx: number) {
    this.mat.uniforms.uPx.value = dpr;
    this.mat.uniforms.uFocal.value = focalPx;
    const P = this.attr.array as Float32Array;
    let i = 0;
    const put = (p: Vec3) => { P[i * 3] = p[0]; P[i * 3 + 1] = p[1]; P[i * 3 + 2] = p[2]; i++; };
    for (const r of this.runs) {
      const L = r.path.length;
      if (r.shuttle) {
        // two cars, one up as the other comes down, a pause at each station
        const T = L / r.speed + 40, t = (time % (2 * T)) / T;
        const f = t < 1 ? Math.min(1, Math.max(0, (t * T - 20) / (T - 40))) : 1 - Math.min(1, Math.max(0, ((t - 1) * T - 20) / (T - 40)));
        const e = f * f * (3 - 2 * f);
        put(r.path.at(e * L)); put(r.path.at((1 - e) * L));
      } else {
        // a loop: cabins up one side, down the other (offset a few metres sideways is lost at this scale)
        for (let k = 0; k < r.n; k++) {
          const d = ((time * r.speed + (k * L) / r.n) % L + L) % L;
          put(r.path.at(d));
          const q = r.path.at(L - d); put([q[0] + 4, q[1], q[2] + 4]);
        }
      }
    }
    if (this.train) {
      // two trains of four cars, one climbing, one descending; the round trip takes a few minutes
      const L = this.train.length, T = L / 9;
      for (const dirn of [1, -1]) {
        const t = ((time + (dirn > 0 ? 0 : T * 0.6)) % (2 * T)) / T, f = t < 1 ? t : 2 - t, d = (dirn > 0 ? f : 1 - f) * L;
        for (let c = 0; c < 4; c++) put(this.train.at(d - c * 13));
      }
    }
    this.attr.needsUpdate = true;
  }

  dispose() { this.points.geometry.dispose(); this.mat.dispose(); }
}

export function lineMaterial(shaders: { LINE_VERT: string; LINE_FRAG: string }) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: shaders.LINE_VERT, fragmentShader: shaders.LINE_FRAG,
    uniforms: { uClip: { value: 0 }, uWinter: { value: 0 } },
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.MaxEquation, depthWrite: false,
  });
}

export function footMaterial(shaders: { FOOT_VERT: string; FOOT_FRAG: string }, sun: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: shaders.FOOT_VERT, fragmentShader: shaders.FOOT_FRAG,
    uniforms: { uSun: { value: sun }, uClip: { value: 0 }, uWinter: { value: 0 } },
  });
}

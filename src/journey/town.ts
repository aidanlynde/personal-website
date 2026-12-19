// Zermatt. The baked trail skirts the town's south-west edge; here it is rerouted to come down off the slope,
// run north to south along the valley floor through the village, and rejoin the trail where it crosses the
// Vispa. The village itself is printed as instanced chalets on the flat valley floor.
//
// Coordinates are scene metres (see route.json georef). Landmarks, from WGS84 converted to LV95:
//   station ~(3234, -2842)  church ~(2833, -2999)  Matterhorn Express ~(2446, -3671), valley floor 1600-1650 m.
//
// The chalets are a stylised impression placed procedurally on flat ground near the village axis, not real
// footprints: swissBUILDINGS3D could replace them later.
import type { Route, Vec3 } from './data';
import type { Terrain } from './terrain';

/** Trail indices where the detour leaves and rejoins the baked trail. */
const LEAVE = 240;
const REJOIN = 330;

/** The detour: down the slope to the north end of the village, then south along the valley floor. */
const WAYPOINTS: [number, number][] = [
  [2050, -2760],
  [2620, -2620],
  [2960, -2600],
  [3060, -2860],
  [2930, -3160],
  [2760, -3480],
  [2610, -3790],
  [2420, -4060],
];

const SPACING = 15;

type V2 = [number, number];
const catmull = (p0: V2, p1: V2, p2: V2, p3: V2, t: number): V2 => {
  const t2 = t * t, t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
};

/**
 * Replaces the trail between LEAVE and REJOIN with the town detour, in place. Stops are recomputed as arc
 * fractions of the new trail, and route.trail.town records where the village starts and ends (arc fractions).
 */
export function rerouteThroughTown(route: Route, terrain: Terrain) {
  const tr = route.trail;
  if (tr.town) return;
  const P = tr.points;
  const a = P[LEAVE], b = P[REJOIN];
  const ctrl: V2[] = [[P[LEAVE - 8][0], P[LEAVE - 8][2]], [a[0], a[2]], ...WAYPOINTS, [b[0], b[2]], [P[REJOIN + 8][0], P[REJOIN + 8][2]]];

  // sample the spline densely, then resample at even spacing
  const dense: V2[] = [];
  for (let i = 1; i < ctrl.length - 2; i++)
    for (let k = 0; k < 40; k++) dense.push(catmull(ctrl[i - 1], ctrl[i], ctrl[i + 1], ctrl[i + 2], k / 40));
  dense.push(ctrl[ctrl.length - 2]);
  const mid: Vec3[] = [];
  let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    const d = Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
    acc += d;
    if (acc >= SPACING && i < dense.length - 1) {
      acc = 0;
      const [x, z] = dense[i];
      mid.push([x, terrain.heightAt(x, z), z]);
    }
  }

  const old = tr.stopIndex;
  const shift = mid.length - (REJOIN - LEAVE - 1);
  tr.points = [...P.slice(0, LEAVE + 1), ...mid, ...P.slice(REJOIN)];
  tr.stopIndex = old.map((i) => (i <= LEAVE ? i : i + shift));

  const S = [0];
  for (let i = 1; i < tr.points.length; i++) {
    const p = tr.points[i], q = tr.points[i - 1];
    S.push(S[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
  }
  const LEN = S[S.length - 1];
  tr.stops = tr.stopIndex.map((i) => S[i] / LEN);
  // the village: from where the detour reaches the valley floor (third waypoint) to where it leaves it
  const near = (w: V2) => {
    let best = 0, bd = Infinity;
    tr.points.forEach((p, i) => { const d = Math.hypot(p[0] - w[0], p[2] - w[1]); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  tr.town = [S[near(WAYPOINTS[2])] / LEN, S[near(WAYPOINTS[6])] / LEN];
}

/** Village axis: north end to south end along the valley floor. Buildings thin out away from it. */
const AXIS: [V2, V2][] = [
  [[3240, -2380], [2860, -3380]],
  [[2860, -3380], [2560, -3900]],
];
const AXIS_W = [260, 150];

function distToSeg(p: V2, a: V2, b: V2) {
  const abx = b[0] - a[0], abz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / (abx * abx + abz * abz)));
  return { d: Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - abz * t), dir: Math.atan2(abx, abz) };
}

const hash = (x: number, z: number, k: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** kind 0: chalet (stone ground floor, timber above); 1: plastered stone (church nave, hut); 2: church tower */
export type Building = { x: number; y: number; z: number; w: number; h: number; d: number; rot: number; roof: number; kind: number };

/** St. Mauritius, the village church: nave plus tower with a spire, set square to the village axis. */
const CHURCH: [number, number] = [2833, -2999];

/** Chalets on flat valley floor near the axis, kept clear of the street the camera flies down. */
export function townBuildings(route: Route, terrain: Terrain, count: 'high' | 'low'): Building[] {
  const out: Building[] = [];
  const street = route.trail.points.filter((p) => p[1] + route.lakeAbs < 1720 && p[2] < -2400 && p[2] > -4150);
  const clearOf = (x: number, z: number) => { let c = Infinity; for (const p of street) c = Math.min(c, Math.hypot(p[0] - x, p[2] - z)); return c; };
  const axisDir = distToSeg(CHURCH, AXIS[0][0], AXIS[0][1]).dir;

  // the church
  {
    const [cx, cz] = CHURCH, g = terrain.heightAt(cx, cz);
    const fx = Math.sin(axisDir), fz = Math.cos(axisDir);
    out.push({ x: cx, y: g, z: cz, w: 13, h: 11, d: 26, rot: axisDir, roof: 6, kind: 1 });
    out.push({ x: cx + fx * 15, y: g, z: cz + fz * 15, w: 7, h: 27, d: 7, rot: axisDir, roof: 15, kind: 2 });
  }

  const cell = count === 'high' ? 27 : 36;
  for (let z = -4000; z <= -2300; z += cell) for (let x = 2400; x <= 3500; x += cell) {
    const jx = x + (hash(x, z, 1) - 0.5) * cell * 0.55, jz = z + (hash(x, z, 2) - 0.5) * cell * 0.55;
    if (Math.hypot(jx - CHURCH[0], jz - CHURCH[1]) < 34) continue;
    let best = { d: Infinity, dir: 0, w: 1 };
    AXIS.forEach(([a, b], i) => { const r = distToSeg([jx, jz], a, b); if (r.d / AXIS_W[i] < best.d / best.w) best = { ...r, w: AXIS_W[i] }; });
    const fall = 1 - Math.min(1, best.d / best.w);
    if (hash(x, z, 3) > fall * 1.05) continue;
    const g = terrain.heightAt(jx, jz);
    if (g + route.lakeAbs > 1700) continue;
    const slope = Math.max(Math.abs(terrain.heightAt(jx + 10, jz) - terrain.heightAt(jx - 10, jz)),
      Math.abs(terrain.heightAt(jx, jz + 10) - terrain.heightAt(jx, jz - 10))) / 20;
    if (slope > 0.16) continue;
    if (clearOf(jx, jz) < 18) continue;
    // a ground floor of stone (3.2 m) and 1-4 timber floors (2.8 m); bigger toward the centre
    const floors = 1 + Math.min(3, Math.floor(hash(x, z, 6) * 2.2 + fall * 2));
    const w = 9 + hash(x, z, 4) * 5, d = 10 + hash(x, z, 5) * 6;
    // gable toward the street, mostly
    const rot = best.dir + (hash(x, z, 8) > 0.75 ? Math.PI / 2 : 0) + (hash(x, z, 7) - 0.5) * 0.3;
    out.push({ x: jx, y: g, z: jz, w, h: 3.2 + floors * 2.8, d, rot, roof: w * 0.27, kind: 0 });
  }
  return out;
}

/** The Hörnli hut (3260 m): the four-storey stone hotel and the older hut beside it, on the flattest ground by the
 *  trail at the Base stop. Called once the high-resolution peak tile is in, so the ground is exact. */
export function hutBuildings(route: Route, terrain: Terrain): Building[] {
  const tr = route.trail;
  const b = tr.points[tr.stopIndex[2]], n = tr.points[Math.min(tr.points.length - 1, tr.stopIndex[2] + 6)];
  const along = Math.atan2(n[0] - b[0], n[2] - b[2]);
  let best: [number, number] = [b[0], b[2]], bs = Infinity;
  for (let dz = -60; dz <= 60; dz += 6) for (let dx = -60; dx <= 60; dx += 6) {
    const x = b[0] + dx, z = b[2] + dz, g = terrain.heightAt(x, z);
    if (Math.abs(g - b[1]) > 25) continue;
    let sl = 0;
    for (const [ox, oz] of [[16, 0], [-16, 0], [0, 16], [0, -16]]) sl = Math.max(sl, Math.abs(terrain.heightAt(x + ox, z + oz) - g));
    const score = sl + Math.hypot(dx, dz) * 0.08;
    if (score < bs) { bs = score; best = [x, z]; }
  }
  const [x, z] = best, g = terrain.heightAt(x, z);
  const fx = Math.cos(along), fz = -Math.sin(along);
  return [
    { x, y: g, z, w: 15, h: 13, d: 30, rot: along, roof: 3.5, kind: 1 },
    { x: x + fx * 17, y: terrain.heightAt(x + fx * 17, z + fz * 17), z: z + fz * 17, w: 10, h: 8, d: 13, rot: along, roof: 3, kind: 1 },
  ];
}

// The daily mountain. One seed (the date) decides everything: the shape of the run, the gorge you glide across,
// the rings in the air, the gates, kickers, carrots and trees, the wind and the light. Pure and deterministic, so the
// server rebuilds the same course to check a submitted score.
//
// Layout, downhill toward -z (s = -z is the distance down the piste):
//   launch peak (z = +GLIDE) -- the gorge, five rings in the air -- landing meadow (z ~ +60 .. 0) -- the piste
//   (s 0 .. length): gates, kickers, carrots, tree islands -- the finish -- a flat runout.
import { clamp, lerp, smooth, type Vec3 } from './math';
import { hash, rng } from './rng';

export type Kicker = { x: number; z: number; yaw: number; pop: number; width: number; s: number };
export type Gate = { s: number; x: number; z: number; y: number; half: number; side: number };
export type Ring = { x: number; y: number; z: number; r: number };
export type Carrot = { x: number; y: number; z: number; air: boolean };
export type Tree = { x: number; z: number; h: number; r: number };
export type Surface = 'piste' | 'offpiste' | 'forest';

export type Course = {
  key: string; seed: number; name: string; conditions: Conditions;
  /** piste length (m) and the glide's horizontal length (m) */
  length: number; glide: number;
  launch: { pos: Vec3; yaw: number };
  landing: { z0: number; z1: number };
  kickers: Kicker[]; gates: Gate[]; rings: Ring[]; carrots: Carrot[]; trees: Tree[];
  /** par time in seconds, for the time bonus */
  par: number;
  /** centre of the run and its half width at z */
  centre(z: number): number;
  halfWidth(z: number): number;
  /** heading of the run at z (yaw, downhill) */
  heading(z: number): number;
  /** snow surface without kickers */
  terrain(x: number, z: number): number;
  /** the ground the bunny rides: terrain plus kicker ramps */
  groundAt(x: number, z: number): number;
  normalAt(x: number, z: number): Vec3;
  surfaceAt(x: number, z: number): Surface;
  rampHeight(x: number, z: number): number;
  sun: Vec3; wind: Vec3;
};

export type Conditions = { label: string; blurb: string; wind: number; snowfall: number; powder: number };
const CONDITIONS: Conditions[] = [
  { label: 'Bluebird', blurb: 'Clear skies, fast corduroy', wind: 1, snowfall: 0, powder: 0 },
  { label: 'Powder day', blurb: 'Fresh snow: soft landings, a little slower', wind: 1.5, snowfall: 0.6, powder: 1 },
  { label: 'Breezy', blurb: 'A crosswind over the gorge', wind: 4, snowfall: 0.1, powder: 0 },
  { label: 'Snowing', blurb: 'Big flakes, soft light', wind: 2, snowfall: 1, powder: 0.6 },
  { label: 'Hardpack', blurb: 'Icy and quick, mind the edges', wind: 2.5, snowfall: 0, powder: -0.6 },
];

const ADJ = ['Carrot', 'Hopscotch', 'Bunny', 'Clover', 'Velvet', 'Snowdrop', 'Whisker', 'Burrow', 'Thumper', 'Cotton',
  'Marshmallow', 'Juniper', 'Pinecone', 'Moonlit', 'Puddle', 'Sugar', 'Fluffy', 'Tumble', 'Nibble', 'Biscuit'];
const NOUN = ['Couloir', 'Bowl', 'Glade', 'Chute', 'Run', 'Ridge', 'Gully', 'Traverse', 'Line', 'Hollow', 'Drop', 'Meadow'];

/** value noise, seeded */
function noise2(seed: number) {
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v);
  };
}

const RES = 2; // table resolution, m
const PRE = 90; // metres of table above the piste top (meadow), and runout below the finish
const RUNOUT = 140;

export function makeCourse(key: string): Course {
  const seed = hash('snowbunny:' + key);
  const r = rng(seed);
  const n1 = noise2(seed ^ 0x9e37), n2 = noise2(seed ^ 0x51ed);
  const conditions = r.pick(CONDITIONS);
  const name = r.pick(ADJ) + ' ' + r.pick(NOUN);
  const length = Math.round(r.range(1050, 1350) / 10) * 10;
  const glide = Math.round(r.range(480, 600) / 10) * 10;

  // ------------------------------------------------------------------ the line of the run (x of the centre by z)
  const waves = Array.from({ length: 4 }, (_, i) => ({ a: r.range(8, 26) / (i + 1) ** 0.6, f: r.range(0.003, 0.009) * (1 + i * 0.7), p: r.range(0, 6.28) }));
  const rawCentre = (z: number) => waves.reduce((x, w) => x + w.a * Math.sin(z * w.f + w.p), 0);
  const c0 = rawCentre(0);

  // ------------------------------------------------------------------ the grade profile down the piste
  const zTop = PRE, zEnd = -(length + RUNOUT);
  const rows = Math.ceil((zTop - zEnd) / RES) + 1;
  const grade = new Float32Array(rows);
  // segments alternating steeper and mellower pitches
  {
    let s = 0;
    let steep = r.next() < 0.5;
    const seg: [number, number, number][] = [];
    while (s < length) {
      const len = r.range(90, 190);
      seg.push([s, s + len, steep ? r.range(0.3, 0.42) : r.range(0.14, 0.22)]);
      s += len; steep = !steep;
    }
    for (let i = 0; i < rows; i++) {
      const z = zTop - i * RES, s = -z;
      let g: number;
      if (s < 0) g = lerp(0.1, 0.14, smooth(-PRE, 0, s)); // the landing meadow: gentle
      else if (s > length) g = lerp(0.2, -0.04, smooth(length, length + 90, s)); // runout
      else {
        // blend between neighbouring segments over 30 m
        g = 0; let wsum = 0;
        for (const [a, b, v] of seg) {
          const w = smooth(a - 15, a + 15, s) * (1 - smooth(b - 15, b + 15, s));
          g += w * v; wsum += w;
        }
        g = wsum > 0 ? g / wsum : 0.25;
        g = lerp(0.14, g, smooth(0, 40, s));
      }
      grade[i] = g;
    }
  }

  // ------------------------------------------------------------------ kickers: placed first, the grade shaped around them
  const kickers: Kicker[] = [];
  const nK = r.int(4, 6);
  for (let k = 0; k < nK; k++) {
    const s = lerp(120, length - 110, (k + r.range(0.25, 0.75)) / nK);
    kickers.push({ s, x: 0, z: -s, yaw: 0, pop: r.range(6.2, 8.4), width: 4.5 });
  }
  for (const kk of kickers) {
    for (let i = 0; i < rows; i++) {
      const s = -(zTop - i * RES), d = s - kk.s;
      // a mellow approach, then a steeper landing so touchdowns are smooth
      if (d > -45 && d < 0) grade[i] = lerp(grade[i], 0.2, smooth(-45, -25, d));
      if (d >= 0 && d < 70) grade[i] = Math.max(grade[i], lerp(0.36, grade[i], smooth(45, 70, d)));
    }
  }
  const base = new Float32Array(rows); // height of the centre line
  for (let i = 1; i < rows; i++) base[i] = base[i - 1] - (grade[i - 1] + grade[i]) * 0.5 * RES;
  const table = (t: Float32Array, z: number) => {
    const f = clamp((zTop - z) / RES, 0, rows - 1.001), i = Math.floor(f);
    return lerp(t[i], t[i + 1], f - i);
  };

  const centre = (z: number) => {
    if (z > 0) return lerp(0, rawCentre(z) - c0, smooth(0, glide, z) * 0.4); // the glide path: mostly straight
    return rawCentre(z) - c0;
  };
  const widths = Array.from({ length: 3 }, () => ({ f: r.range(0.004, 0.012), p: r.range(0, 6.28) }));
  const halfWidth = (z: number) => {
    if (z > -10) return 40; // the landing meadow is wide
    const w = 17 + widths.reduce((a, q) => a + 3 * Math.sin(z * q.f + q.p), 0);
    return lerp(40, w, smooth(-10, -70, z));
  };
  const heading = (z: number) => Math.atan2(centre(z - 4) - centre(z + 4), 8);

  // ------------------------------------------------------------------ the launch peak and the gorge (z > 0)
  const meadowY = table(base, zTop); // height at the top of the meadow
  const launchGround = meadowY + r.range(52, 62);
  const gorgeDepth = r.range(50, 80);
  /** centre-line height above the meadow, z from PRE to beyond the launch */
  const upper = (z: number) => {
    if (z <= PRE) return table(base, z);
    const t = (z - PRE) / (glide - PRE);
    if (t >= 0.94) return launchGround + smooth(1.02, 1.3, t) * 30;  // the summit plateau, rising behind
    // a deep gorge between the meadow lip and the launch cliff
    const floor = meadowY - gorgeDepth;
    const lip = lerp(meadowY, floor, smooth(0.0, 0.22, t));
    const cliff = lerp(floor, launchGround, smooth(0.76, 0.94, t));
    return t < 0.5 ? lip : cliff;
  };

  const terrain = (x: number, z: number) => {
    const c = centre(z), d = x - c, ad = Math.abs(d), w = halfWidth(z);
    let y = upper(z);
    // a shallow trough across the piste, banks rising beyond its edges, mountain walls far out
    y += 0.0035 * d * d * (z < 0 ? 1 : 0.3);
    const bank = smooth(w, w + 30, ad) * (8 + 10 * n1(x * 0.02, z * 0.02));
    const wall = smooth(w + 40, w + 220, ad) * (40 + 60 * n2(x * 0.006, z * 0.006));
    y += bank + wall + (ad - w > 0 ? (ad - w) * 0.12 : 0);
    // rollers on the piste and rumpled snow beside it
    y += 0.55 * (n1(x * 0.05, z * 0.045) - 0.5) + 2.4 * (n2(x * 0.012, z * 0.016) - 0.5) * smooth(w * 0.6, w + 20, ad);
    // the gorge walls are steep and craggy
    if (z > PRE) y += (n2(x * 0.03, z * 0.03) - 0.5) * 8 * smooth(PRE, PRE + 40, z) * (1 - smooth(glide - 50, glide - 20, z));
    return y;
  };

  // ------------------------------------------------------------------ kickers sit on the line
  for (const kk of kickers) {
    kk.x = centre(kk.z) + (r.next() < 0.35 ? r.sign() * r.range(3, 7) : 0);
    kk.yaw = heading(kk.z);
  }
  const rise = (k: Kicker, back: number, across: number) => {
    const edge = clamp(k.width + 1 - Math.abs(across), 0, 1);
    const profile = back < 0 ? Math.max(0, 1 + back / 3) : Math.max(0, 1 - back / 8) ** 2;
    return edge * profile * (k.pop >= 7.5 ? 1.5 : 1.15);
  };
  const rampHeight = (x: number, z: number) => {
    for (const k of kickers) {
      const dx = x - k.x, dz = z - k.z;
      if (Math.abs(dx) > 10 || Math.abs(dz) > 10) continue;
      const s = Math.sin(k.yaw), c = Math.cos(k.yaw);
      // back: metres before the lip (uphill), across: to the side
      const h = rise(k, dz * c - dx * s, dx * c + dz * s);
      if (h) return h;
    }
    return 0;
  };
  const groundAt = (x: number, z: number) => terrain(x, z) + rampHeight(x, z);
  const normalAt = (x: number, z: number): Vec3 => {
    const e = 0.6;
    const gx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), gz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
    const m = Math.hypot(gx, 1, gz);
    return [-gx / m, 1 / m, -gz / m];
  };

  // ------------------------------------------------------------------ gates, carrots, trees, rings
  const gates: Gate[] = [];
  {
    let s = r.range(50, 70), side = r.sign();
    while (s < length - 30) {
      if (!kickers.some(k => s > k.s - 40 && s < k.s + 45)) {
        const z = -s, half = 3.6;
        const off = side * r.range(3.5, Math.max(4, halfWidth(z) - half - 3));
        const x = centre(z) + off;
        gates.push({ s, x, z, y: terrain(x, z), half, side });
        side = -side;
      }
      s += r.range(48, 72);
    }
  }

  const carrots: Carrot[] = [];
  // between gates: a short arc of carrots on the snow
  for (let i = 0; i + 1 < gates.length; i++) {
    if (r.next() < 0.35) continue;
    const a = gates[i], b = gates[i + 1], n = r.int(3, 5);
    for (let j = 0; j < n; j++) {
      const t = 0.3 + 0.4 * (j / Math.max(1, n - 1));
      const z = lerp(a.z, b.z, t), x = lerp(a.x, b.x, t) + Math.sin(t * Math.PI) * (a.side - b.side) * 1.5;
      carrots.push({ x, z, y: terrain(x, z) + 0.6, air: false });
    }
  }
  // above every kicker's landing: a carrot in the air that rewards a good pop
  for (const k of kickers) {
    const f = [Math.sin(k.yaw), -Math.cos(k.yaw)], d = r.range(11, 16);
    const x = k.x + f[0] * d, z = k.z + f[1] * d;
    carrots.push({ x, z, y: terrain(x, z) + r.range(3.2, 4.6), air: true });
  }

  const rings: Ring[] = [];
  {
    const n = 5, top = launchGround + 2;
    let y = top;
    for (let i = 0; i < n; i++) {
      const z = lerp(glide - 95, 150, i / (n - 1));
      const prevZ = i ? rings[i - 1].z : glide - 20;
      // never above the trim glide (0.07 m per m), sometimes well below it (use the speed bar)
      y = y - (prevZ - z) * 0.072 - r.range(1, i === n - 1 ? 4 : 10);
      rings.push({ x: centre(z) + r.range(-22, 22), y, z, r: 4.5 });
    }
  }

  const trees: Tree[] = [];
  const blocked = (x: number, z: number) =>
    kickers.some(k => Math.hypot(x - k.x, z - k.z) < 30) || gates.some(g => Math.abs(x - g.x) < 9 && z - g.z < 28 && z - g.z > -8) ||
    carrots.some(c => Math.hypot(x - c.x, z - c.z) < 5);
  // forest beside the run
  for (let z = PRE + 20; z > -(length + RUNOUT); z -= 3.2) {
    for (const side of [-1, 1]) {
      const w = halfWidth(z);
      for (let k = 0; k < 4; k++) {
        const d = w + 3 + r.range(0, 70) * (k + 1) * 0.5;
        const x = centre(z) + side * d;
        if (n1(x * 0.03 + 9, z * 0.03) < 0.42 || r.next() < 0.45) continue;
        trees.push({ x, z: z + r.range(-1.5, 1.5), h: r.range(5, 11), r: 0.5 });
      }
    }
  }
  // tree islands in the piste: obstacles to steer around
  for (let s = 140; s < length - 60; s += r.range(80, 140)) {
    const z = -s, side = r.sign(), w = halfWidth(z), x0 = centre(z) + side * r.range(0.2, 0.6) * w;
    if (blocked(x0, z)) continue;
    const n = r.int(1, 3);
    for (let i = 0; i < n; i++) {
      const x = x0 + r.range(-2.5, 2.5), zz = z + r.range(-3, 3);
      if (!blocked(x, zz)) trees.push({ x, z: zz, h: r.range(4.5, 8), r: 0.55 });
    }
  }

  const surfaceAt = (x: number, z: number): Surface => {
    const d = Math.abs(x - centre(z)), w = halfWidth(z);
    return d < w ? 'piste' : d < w + 12 ? 'offpiste' : 'forest';
  };

  // the sun: low and from the side so the slope prints in bands; the wind: across the gorge
  const az = r.range(-2.4, -0.7) * (r.next() < 0.5 ? 1 : -1), el = r.range(0.38, 0.62);
  const sun: Vec3 = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az) * 0.6 + 0.4];
  const sl = Math.hypot(...sun); sun[0] /= sl; sun[1] /= sl; sun[2] /= sl;
  const wa = r.range(-1, 1) * 1.2 + Math.PI / 2 * r.sign();
  const wind: Vec3 = [Math.sin(wa) * conditions.wind, 0, -Math.cos(wa) * conditions.wind * 0.4];

  const launchZ = glide - 4;
  const launch = { pos: [centre(launchZ), upper(launchZ), launchZ] as Vec3, yaw: Math.PI * 0 + Math.atan2(centre(launchZ - 20) - centre(launchZ), 20) };
  launch.pos[1] = terrain(launch.pos[0], launch.pos[2]);
  const par = Math.round(length / 15 + glide / 21 + 6);

  return {
    key, seed, name, conditions, length, glide, launch, landing: { z0: PRE, z1: -10 },
    kickers, gates, rings, carrots, trees, par,
    centre, halfWidth, heading, terrain, groundAt, normalAt, surfaceAt, rampHeight, sun, wind,
  };
}

/** the course's run rows, for meshes: z from the top of the summit to the end of the runout */
export const COURSE_RANGE = (c: Course) => ({ zTop: c.glide + 90, zEnd: -(c.length + RUNOUT) });

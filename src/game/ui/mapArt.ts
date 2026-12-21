// Explore mode's map: a Swiss-style printed map of the play area, drawn from the real data in the four inks of the
// print. The relief (hillshade, land cover, contours) is a raster made once per season from the far tile's heights
// (about 12 m) and its baked forest mask, or game.json's land cover when that exists; everything with an edge
// (lakes, buildings, paths, trails, pistes, lifts, rail) stays vector and is drawn live at whatever scale the minimap
// or the full map is showing, so it is crisp at any zoom.
//
// Map frame: metres east (u) and south (v) of the lake, so north is up and screen y grows downward. World x/z turn
// into it by the georef's bearing: route.json `yawDeg_from_north` is the bearing of world -z (yaw 0), and a heading
// `yaw` has the bearing yaw0 + yaw.
import { mapContext, type MapContext, type MapHeights } from '../store';
import type { GameData, Season, Vec3 } from '../types';
import { loadGameData } from '../trails';

/** the play area in world metres (GAME_PLAN.md) */
export const PLAY = { minX: -4200, maxX: 4400, minZ: -14100, maxZ: 1100 };
const MPP = 9; // relief raster, metres per pixel
const MARGIN = 900; // relief drawn this far past the play area's corners

export const INK = { paper: '#e3e0d6', sage: '#9db09a', pine: '#3e6352', slate: '#2a4c6e', ink: '#15171b' } as const;
const RGB = { paper: [227, 224, 214], sage: [157, 176, 154], pine: [62, 99, 82], slate: [42, 76, 110], ink: [21, 23, 27] };

export type MapFrame = { c: number; s: number; /** bearing of world -z, radians */ yaw0: number; lakeAbs: number };
export const frameOf = (route: MapContext['route']): MapFrame => {
  const y = (route.georef.yawDeg_from_north * Math.PI) / 180;
  return { c: Math.cos(y), s: Math.sin(y), yaw0: y, lakeAbs: route.lakeAbs };
};
export const toMap = (f: MapFrame, x: number, z: number): [number, number] => [f.c * x - f.s * z, f.s * x + f.c * z];
export const toWorld = (f: MapFrame, u: number, v: number): [number, number] => [f.c * u + f.s * v, -f.s * u + f.c * v];
/** a world heading (yaw) as a bearing: radians clockwise from north */
export const bearingOf = (f: MapFrame, yaw: number) => f.yaw0 + yaw;

// ------------------------------------------------------------------------------------------------ features

type BBox = [number, number, number, number];
export type Line = { p: Float32Array; bb: BBox };
type Named = Line & { name?: string };
type Water = Named & { holes?: Line[] };
type Lift = Line & { name: string; type: string; seasons: Season[]; ends: [number, number][] };
type Trail = Line & { difficulty?: string; name?: string };
export type Label = { u: number; v: number; text: string; sub?: string; kind: 'peak' | 'place' | 'lake' | 'station' };

export type Features = {
  lakes: Water[]; rivers: Line[]; buildings: Line[]; paths: Line[]; rail: Named[]; lifts: Lift[];
  pistes: Trail[]; bike: Trail[]; roads: Trail[]; climb: Trail[];
  takeoffs: { u: number; v: number; name: string; b: number }[];
  labels: Label[];
};

function mkLine(f: MapFrame, pts: ArrayLike<number>[], xi: number, zi: number): Line {
  const p = new Float32Array(pts.length * 2);
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  pts.forEach((q, i) => {
    const [u, v] = toMap(f, q[xi], q[zi]);
    p[i * 2] = u; p[i * 2 + 1] = v;
    a = Math.min(a, u); b = Math.min(b, v); c = Math.max(c, u); d = Math.max(d, v);
  });
  return { p, bb: [a, b, c, d] };
}
const v3 = (f: MapFrame, pts: Vec3[]) => mkLine(f, pts, 0, 2);
const v2 = (f: MapFrame, pts: [number, number][]) => mkLine(f, pts, 0, 1);

function features(ctx: MapContext, f: MapFrame, game: GameData | null): Features {
  const osm = ctx.osm;
  const F: Features = { lakes: [], rivers: [], buildings: [], paths: [], rail: [], lifts: [], pistes: [], bike: [], roads: [], climb: [], takeoffs: [], labels: [] };
  // water: game.json's (every lake and pond, with islands) when it exists, else the named lakes in osm.json
  const water = game?.areas?.filter((a) => a.kind === 'water' && a.ring.length > 2) ?? [];
  for (const a of water) F.lakes.push({ ...v2(f, a.ring), name: a.name, holes: a.holes?.filter((r) => r.length > 2).map((r) => v2(f, r)) });
  if (osm) {
    if (!water.length) for (const l of osm.water.lakes as { name?: string; p: [number, number][] }[]) if (l.p?.length > 2) F.lakes.push({ ...v2(f, l.p), name: l.name });
    for (const r of osm.water.rivers) if (r.line.length > 1) F.rivers.push(v3(f, r.line));
    for (const b of osm.buildings) if (b.p.length > 2) F.buildings.push(v2(f, b.p));
    for (const p of osm.paths) if (p.length > 1) F.paths.push(v3(f, p));
    for (const r of osm.rail) if (r.line.length > 1) F.rail.push({ ...v3(f, r.line), name: r.name });
  }
  if (game?.lifts?.length) {
    for (const l of game.lifts) {
      // the funicular runs underground; the rack railway is drawn as a railway (osm.json) when there is one
      if (l.line.length < 2 || l.tunnel || (l.type === 'rack_railway' && osm?.rail.length)) continue;
      const ends = [l.bottom, l.top, ...(l.stops ?? [])].map((st) => toMap(f, st.pos[0], st.pos[2]));
      F.lifts.push({ ...v3(f, l.line), name: l.name, type: l.type, seasons: l.seasons ?? [], ends });
    }
  } else if (osm) {
    for (const l of osm.lifts) {
      if (l.line.length < 2 || l.tunnel) continue;
      F.lifts.push({ ...v3(f, l.line), name: l.name ?? '', type: l.type, seasons: ['summer', 'winter'], ends: l.stations.map((s) => toMap(f, s.x, s.z)) });
    }
  }
  if (game) {
    for (const t of game.trails ?? []) {
      if (t.line.length < 2) continue;
      const tr: Trail = { ...v3(f, t.line), difficulty: t.difficulty, name: t.name };
      if (t.kind === 'piste') F.pistes.push(tr);
      else if (t.kind === 'bike') F.bike.push(tr);
      else if (t.kind === 'road') F.roads.push(tr);
      else if (t.kind === 'climb') F.climb.push(tr);
      else if (t.kind === 'path' && !osm) F.paths.push(tr);
    }
    for (const t of game.takeoffs ?? []) {
      const [u, v] = toMap(f, t.pos[0], t.pos[2]);
      F.takeoffs.push({ u, v, name: t.name, b: bearingOf(f, t.yaw) });
    }
  }
  // names: peaks with their heights, the lakes, the village, the main lift stations
  if (osm) {
    const seen = new Set<string>();
    const add = (x: number, z: number, text: string, kind: Label['kind'], sub?: string) => {
      if (seen.has(text)) return;
      seen.add(text);
      const [u, v] = toMap(f, x, z);
      F.labels.push({ u, v, text, sub, kind });
    };
    for (const p of osm.pois) {
      const ele = (p as { ele?: number }).ele;
      if (p.kind === 'peak' && ele && !/Épaule|Picco/.test(p.name)) add(p.x, p.z, p.name, 'peak', `${ele}`);
      if (p.kind === 'church' && /Mauritius/.test(p.name)) add(p.x, p.z + 0, 'Zermatt', 'place');
      if (p.kind === 'station' && /^Gornergrat/.test(p.name)) add(p.x, p.z, 'Gornergrat', 'station');
    }
    const lakes = water.length ? water.map((a) => ({ name: a.name, p: a.ring })) : (osm.water.lakes as { name?: string; p: [number, number][] }[]);
    for (const l of lakes) {
      if (!l.name || !l.p?.length || !/see$|lac|lago/i.test(l.name)) continue;
      const cx = l.p.reduce((a, q) => a + q[0], 0) / l.p.length, cz = l.p.reduce((a, q) => a + q[1], 0) / l.p.length;
      add(cx, cz, l.name, 'lake');
    }
    const STATIONS = ['Sunnegga', 'Blauherd', 'Rothorn', 'Riffelberg', 'Trockener Steg', 'Furi', 'Furgg', 'Schwarzsee', 'Gant', 'Hohtälli'];
    for (const l of osm.lifts) for (const s of l.stations) {
      const n = STATIONS.find((k) => s.name && (s.name === k || s.name.startsWith(k + ' ')));
      if (n) add(s.x, s.z, n, 'station');
    }
  }
  return F;
}

// ------------------------------------------------------------------------------------------------ relief

const sample = (t: MapHeights, x: number, z: number) => {
  const fx = (x - t.info.minX) / t.sx - 0.5, fz = (z - t.info.minZ) / t.sz - 0.5;
  if (!(fx >= 0 && fz >= 0 && fx <= t.w - 1 && fz <= t.h - 1)) return NaN;
  const i = Math.min(t.w - 2, fx | 0), j = Math.min(t.h - 2, fz | 0), a = fx - i, b = fz - j, H = t.H, k = j * t.w + i;
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + t.w] * (1 - a) + H[k + t.w + 1] * a) * b;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** yield to the page between slices of work, so building the map never drops frames */
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

export type MapArt = {
  frame: MapFrame;
  /** relief raster: top-left corner in map metres, metres per pixel, size */
  u0: number; v0: number; mpp: number; w: number; h: number;
  relief: Record<Season, HTMLCanvasElement>;
  feats: Features;
  /** the play area's outline and bounding box in map metres */
  play: [number, number][]; playBox: BBox;
  lifts: GameData['lifts'];
  hasGame: boolean;
};

/** land cover from game.json's areas, rasterised onto the relief grid: R forest, G glacier, B rock / scree */
function coverRaster(game: GameData | null, f: MapFrame, u0: number, v0: number, w: number, h: number) {
  const areas = game?.areas?.filter((a) => a.kind === 'forest' || a.kind === 'glacier' || a.kind === 'rock' || a.kind === 'scree');
  if (!areas?.length) return null;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.setTransform(1 / MPP, 0, 0, 1 / MPP, -u0 / MPP, -v0 / MPP);
  g.globalCompositeOperation = 'lighter';
  for (const a of areas) {
    g.fillStyle = a.kind === 'forest' ? '#ff0000' : a.kind === 'glacier' ? '#00ff00' : '#0000ff';
    g.beginPath();
    for (const r of [a.ring, ...(a.holes ?? [])]) {
      r.forEach(([x, z], i) => { const [u, v] = toMap(f, x, z); if (i) g.lineTo(u, v); else g.moveTo(u, v); });
      g.closePath();
    }
    g.fill('evenodd');
  }
  return g.getImageData(0, 0, w, h).data;
}

/** the far tile's baked forest (mask B channel), as a byte grid over the far tile's rect */
function forestMask(bm: ImageBitmap | null) {
  if (!bm) return null;
  const cv = document.createElement('canvas');
  cv.width = bm.width; cv.height = bm.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(bm, 0, 0);
  const px = g.getImageData(0, 0, bm.width, bm.height).data, out = new Uint8Array(bm.width * bm.height);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4 + 2];
  return { w: bm.width, h: bm.height, m: out };
}

async function buildArt(ctx: MapContext): Promise<MapArt> {
  const f = frameOf(ctx.route);
  const game = await loadGame(ctx);
  // the raster covers the play area turned north-up, plus a margin
  const corners: [number, number][] = [[PLAY.minX, PLAY.minZ], [PLAY.maxX, PLAY.minZ], [PLAY.maxX, PLAY.maxZ], [PLAY.minX, PLAY.maxZ]];
  const play = corners.map(([x, z]) => toMap(f, x, z));
  const playBox: BBox = [Math.min(...play.map((p) => p[0])), Math.min(...play.map((p) => p[1])), Math.max(...play.map((p) => p[0])), Math.max(...play.map((p) => p[1]))];
  const u0 = playBox[0] - MARGIN, v0 = playBox[1] - MARGIN;
  const w = Math.ceil((playBox[2] - playBox[0] + 2 * MARGIN) / MPP), h = Math.ceil((playBox[3] - playBox[1] + 2 * MARGIN) / MPP);
  const far = ctx.far;

  // 1. heights on the map grid (NaN off the far tile)
  const H = new Float32Array(w * h);
  let t0 = performance.now();
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * MPP;
    for (let i = 0; i < w; i++) {
      const u = u0 + (i + 0.5) * MPP;
      H[j * w + i] = sample(far, f.c * u + f.s * v, -f.s * u + f.c * v);
    }
    if (performance.now() - t0 > 3) { await pause(); t0 = performance.now(); }
  }

  // 2. land cover: game.json areas if present, else the far tile's forest mask
  const cover = coverRaster(game, f, u0, v0, w, h);
  const fm = cover ? null : forestMask(ctx.farMask);
  await pause();

  // 3. one pass for both seasons: hillshade, tints, contours, composed as overprinted inks on paper
  const out = { summer: new ImageData(w, h), winter: new ImageData(w, h) };
  const P = RGB.paper, ratio = (c: number[]) => c.map((x, i) => x / P[i]);
  const fS = ratio(RGB.sage), fP = ratio(RGB.pine), fB = ratio(RGB.slate), fK = ratio(RGB.ink);
  const inPlay = (x: number, z: number) => x > PLAY.minX && x < PLAY.maxX && z > PLAY.minZ && z < PLAY.maxZ;
  const lakeAbs = f.lakeAbs;
  t0 = performance.now();
  for (let j = 0; j < h; j++) {
    const v = v0 + (j + 0.5) * MPP;
    for (let i = 0; i < w; i++) {
      const k = j * w + i, hc = H[k];
      if (Number.isNaN(hc)) continue; // transparent: the paper behind shows
      const hl = H[k - (i > 0 ? 1 : 0)], hr = H[k + (i < w - 1 ? 1 : 0)], hu = H[k - (j > 0 ? w : 0)], hd = H[k + (j < h - 1 ? w : 0)];
      const dU = (Number.isNaN(hr) || Number.isNaN(hl) ? 0 : hr - hl) / (2 * MPP), dV = (Number.isNaN(hd) || Number.isNaN(hu) ? 0 : hd - hu) / (2 * MPP);
      const slope = Math.hypot(dU, dV);
      // light from the north-west, the cartographer's convention; 1 on flat ground
      const lam = (0.5 * dU + 0.5 * dV + 0.7071) / Math.sqrt(dU * dU + dV * dV + 1) / 0.7071;
      const alt = hc + lakeAbs;
      const u = u0 + (i + 0.5) * MPP, x = f.c * u + f.s * v, z = -f.s * u + f.c * v;
      const fade = inPlay(x, z) ? 1 : 0.42;
      // the sheet's own edge fades into the paper
      const edge = 255 * sm(0, 40, Math.min(i, j, w - 1 - i, h - 1 - j));

      let forest = 0, glacier = 0, rock = 0;
      if (cover) { forest = cover[k * 4] / 255; glacier = cover[k * 4 + 1] / 255; rock = cover[k * 4 + 2] / 255; }
      else if (fm) {
        const mi = Math.min(fm.w - 1, Math.max(0, Math.floor(((x - far.info.minX) / (far.info.maxX - far.info.minX)) * fm.w)));
        const mj = Math.min(fm.h - 1, Math.max(0, Math.floor(((z - far.info.minZ) / (far.info.maxZ - far.info.minZ)) * fm.h)));
        forest = fm.m[mj * fm.w + mi] > 115 ? 1 : 0;
      }
      if (!cover) glacier = sm(2900, 3150, alt) * (1 - sm(0.55, 0.8, slope));
      const steep = sm(0.75, 1.15, slope);

      // shade: soft-posterised, like separate stones
      const dark = clamp01((1.02 - lam) * 1.25);
      const q = Math.floor(dark * 5) / 5;
      const shade = (q * 0.6 + dark * 0.4);
      const lit = clamp01((lam - 1.02) * 2.2);

      // contours: 100 m hairlines, 500 m index lines; faded where they would crowd
      const gpx = Math.max(1e-4, slope * MPP); // metres of height per pixel
      const d100 = Math.abs(alt - Math.round(alt / 100) * 100) / gpx, d500 = Math.abs(alt - Math.round(alt / 500) * 500) / gpx;
      const crowd = sm(2.2, 4.5, 100 / gpx);
      const c100 = clamp01(0.95 - d100) * crowd, c500 = clamp01(1.25 - d500) * sm(1.2, 2.6, 500 / gpx);

      for (const season of ['summer', 'winter'] as Season[]) {
        let aS = 0, aP = 0, aB = 0, aK = 0;
        const snow = season === 'winter' ? sm(1350, 1550, alt) : glacier;
        if (season === 'summer') {
          const veg = (1 - sm(2450, 2900, alt)) * (1 - steep) * (1 - forest);
          aS = veg * (0.55 + 0.3 * lit) * (1 - shade * 0.5);
          aP = forest * 0.72 + veg * shade * 0.3;
          aB = shade * (0.5 - 0.15 * snow);
          aK = steep * (1 - snow) * 0.07 + rock * 0.05;
        } else {
          aP = forest * (0.55 + 0.15 * shade);
          aK = forest * 0.1 + steep * (1 - snow) * 0.05;
          aB = shade * 0.5 + forest * 0.08;
          aS = (1 - snow) * 0.3;
        }
        const icy = Math.max(snow, season === 'winter' ? 1 : 0);
        const cl = Math.max(c100 * 0.3, c500 * 0.55);
        const o = out[season].data, n = k * 4;
        for (let ch = 0; ch < 3; ch++) {
          let col = P[ch];
          col *= 1 - aS * fade * (1 - fS[ch]);
          col *= 1 - aP * fade * (1 - fP[ch]);
          col *= 1 - aB * fade * (1 - fB[ch]);
          col *= 1 - aK * fade * (1 - fK[ch]);
          // contours in ink on land, slate on ice and snow
          const fc = icy > 0.5 ? fB[ch] : fK[ch];
          col *= 1 - cl * fade * (1 - fc);
          o[n + ch] = col;
        }
        o[n + 3] = edge;
      }
    }
    if (performance.now() - t0 > 3) { await pause(); t0 = performance.now(); }
  }
  const relief = {} as Record<Season, HTMLCanvasElement>;
  for (const s of ['summer', 'winter'] as Season[]) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    cv.getContext('2d')!.putImageData(out[s], 0, 0);
    relief[s] = cv;
  }
  return { frame: f, u0, v0, mpp: MPP, w, h, relief, feats: features(ctx, f, game), play, playBox, lifts: game?.lifts ?? [], hasGame: !!game };
}

async function loadGame(ctx: MapContext): Promise<GameData | null> {
  const t = ctx.trails();
  if (t?.data) return t.data;
  return loadGameData();
}

let artFor: MapContext | null = null;
let artP: Promise<MapArt> | null = null;
/** The map for the current game (built once, in slices; null until the game has published its data). */
export function ensureMapArt(): Promise<MapArt> | null {
  const ctx = mapContext.get();
  if (!ctx) return null;
  if (artP && artFor === ctx) return artP;
  artFor = ctx;
  artP = buildArt(ctx);
  artP.catch((e) => { console.error('map:', e); artP = null; artFor = null; });
  return artP;
}

// ------------------------------------------------------------------------------------------------ drawing

/** Where the map is on a canvas: map point (cu, cv) at screen (ox, oy), k px per metre, rotated by rot (radians). */
export type View = { cu: number; cv: number; k: number; rot: number; ox: number; oy: number; w: number; h: number };

export function toScreen(vw: View, u: number, v: number): [number, number] {
  const dx = (u - vw.cu) * vw.k, dy = (v - vw.cv) * vw.k, c = Math.cos(vw.rot), s = Math.sin(vw.rot);
  return [vw.ox + dx * c - dy * s, vw.oy + dx * s + dy * c];
}
export function fromScreen(vw: View, x: number, y: number): [number, number] {
  const dx = x - vw.ox, dy = y - vw.oy, c = Math.cos(vw.rot), s = Math.sin(vw.rot);
  return [vw.cu + (dx * c + dy * s) / vw.k, vw.cv + (-dx * s + dy * c) / vw.k];
}
function viewBox(vw: View): BBox {
  const pts = [fromScreen(vw, 0, 0), fromScreen(vw, vw.w, 0), fromScreen(vw, 0, vw.h), fromScreen(vw, vw.w, vw.h)];
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}
const hit = (a: BBox, b: BBox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function path(g: CanvasRenderingContext2D, l: Line, close = false) {
  const p = l.p;
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  if (close) g.closePath();
}
function strokeAll(g: CanvasRenderingContext2D, ls: Line[], box: BBox) {
  g.beginPath();
  for (const l of ls) if (hit(l.bb, box)) path(g, l);
  g.stroke();
}

/** ticks across a line every `every` metres (lifts, the rack railway) */
function ticks(g: CanvasRenderingContext2D, l: Line, every: number, half: number) {
  const p = l.p;
  let carry = every / 2;
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1], len = Math.hypot(bx - ax, by - ay);
    if (len < 1e-6) continue;
    const ux = (bx - ax) / len, uy = (by - ay) / len;
    let d = carry;
    while (d < len) {
      const x = ax + ux * d, y = ay + uy * d;
      g.moveTo(x - uy * half, y + ux * half); g.lineTo(x + uy * half, y - ux * half);
      d += every;
    }
    carry = d - len;
  }
}

/** piste colours in four inks: easy slate, intermediate pine, difficult ink; freeride dashed */
export const pisteStyle = (d?: string) =>
  d === 'novice' || d === 'easy' ? { c: INK.slate, dash: false } : d === 'intermediate' ? { c: INK.pine, dash: false }
    : d === 'freeride' ? { c: INK.ink, dash: true } : { c: INK.ink, dash: false };

type Rect = [number, number, number, number];
export type DrawOpts = {
  season: Season; dpr: number; labels?: boolean; boundary?: boolean;
  /** screen rects the names must keep clear of (the checkpoints' own labels) */
  avoid?: Rect[];
};

/** The whole map at a view: relief, then the vector layers, then names. Leaves the transform reset. */
export function drawMap(g: CanvasRenderingContext2D, art: MapArt, vw: View, o: DrawOpts) {
  const { k } = vw, F = art.feats, winter = o.season === 'winter';
  const box = viewBox(vw);
  const px = (n: number) => n / k; // screen pixels to metres
  g.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
  g.fillStyle = INK.paper;
  g.fillRect(0, 0, vw.w, vw.h);
  g.translate(vw.ox, vw.oy);
  g.rotate(vw.rot);
  g.scale(k, k);
  g.translate(-vw.cu, -vw.cv);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = k * art.mpp < 0.7 ? 'high' : 'low';
  g.drawImage(art.relief[o.season], art.u0, art.v0, art.w * art.mpp, art.h * art.mpp);
  g.lineCap = 'round'; g.lineJoin = 'round';

  // the play area's edge
  if (o.boundary) {
    g.strokeStyle = INK.ink; g.globalAlpha = 0.45; g.lineWidth = px(1); g.setLineDash([px(6), px(4)]);
    g.beginPath(); art.play.forEach(([u, v], i) => (i ? g.lineTo(u, v) : g.moveTo(u, v))); g.closePath(); g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
  }
  // water
  g.fillStyle = winter ? 'rgba(42, 76, 110, 0.16)' : 'rgba(42, 76, 110, 0.62)';
  g.strokeStyle = INK.slate; g.lineWidth = px(winter ? 1 : 0.8);
  for (const l of F.lakes) {
    if (!hit(l.bb, box)) continue;
    g.beginPath(); path(g, l, true);
    for (const r of l.holes ?? []) path(g, r, true);
    g.fill('evenodd'); g.stroke();
  }
  g.lineWidth = px(1.6); g.globalAlpha = 0.85;
  strokeAll(g, F.rivers, box);
  g.globalAlpha = 1;
  // roads: paper with an ink casing
  if (F.roads.length && k > 0.06) {
    g.strokeStyle = INK.ink; g.globalAlpha = 0.55; g.lineWidth = px(3); strokeAll(g, F.roads, box);
    g.globalAlpha = 1; g.strokeStyle = INK.paper; g.lineWidth = px(1.8); strokeAll(g, F.roads, box);
  }
  // footpaths: ink dashes, quieter in winter
  if (k > 0.035) {
    g.strokeStyle = INK.ink; g.globalAlpha = winter ? 0.35 : 0.7; g.lineWidth = px(0.9); g.setLineDash([px(3), px(2.5)]);
    strokeAll(g, F.paths, box);
    g.setLineDash([]); g.globalAlpha = 1;
  }
  // the season's trails: bike trails in summer, pistes in winter
  if (!winter) {
    for (const t of F.bike) {
      if (!hit(t.bb, box)) continue;
      const hard = Number(t.difficulty ?? 1) >= 3;
      g.strokeStyle = INK.paper; g.lineWidth = px(3.6); g.beginPath(); path(g, t); g.stroke();
      g.strokeStyle = INK.pine; g.lineWidth = px(2); g.setLineDash(hard ? [px(5), px(2.5)] : []);
      g.beginPath(); path(g, t); g.stroke(); g.setLineDash([]);
    }
  } else {
    for (const t of F.pistes) {
      if (!hit(t.bb, box)) continue;
      const st = pisteStyle(t.difficulty);
      g.strokeStyle = INK.paper; g.lineWidth = px(4); g.beginPath(); path(g, t); g.stroke();
      g.strokeStyle = st.c; g.lineWidth = px(2.2); g.setLineDash(st.dash ? [px(4), px(3)] : []);
      g.beginPath(); path(g, t); g.stroke(); g.setLineDash([]);
    }
  }
  if (F.climb.length) {
    g.strokeStyle = INK.ink; g.lineWidth = px(1.4); g.setLineDash([px(1), px(3)]); strokeAll(g, F.climb, box); g.setLineDash([]);
  }
  // railways: a line with cross ties
  g.strokeStyle = INK.ink; g.lineWidth = px(1.4);
  strokeAll(g, F.rail, box);
  if (k > 0.05) {
    g.lineWidth = px(1); g.beginPath();
    for (const r of F.rail) if (hit(r.bb, box)) ticks(g, r, px(9), px(2.6));
    g.stroke();
  }
  // buildings
  g.fillStyle = INK.ink; g.globalAlpha = 0.82;
  g.beginPath();
  for (const b of F.buildings) if (hit(b.bb, box)) path(g, b, true);
  g.fill();
  g.globalAlpha = 1;
  // lifts: a fine line with ticks and station blocks; lifts closed this season are faint and dashed
  for (const l of F.lifts) {
    if (!hit(l.bb, box)) continue;
    const open = l.seasons.includes(o.season);
    g.globalAlpha = open ? 1 : 0.4;
    g.strokeStyle = INK.ink; g.lineWidth = px(1.1); g.setLineDash(open ? [] : [px(3), px(3)]);
    g.beginPath(); path(g, l); g.stroke(); g.setLineDash([]);
    if (k > 0.03) { g.lineWidth = px(1); g.beginPath(); ticks(g, l, px(11), px(2.4)); g.stroke(); }
    g.fillStyle = INK.ink;
    for (const [u, v] of l.ends) g.fillRect(u - px(2.6), v - px(2.6), px(5.2), px(5.2));
  }
  g.globalAlpha = 1;
  // paraglider takeoffs: a wing over a dot
  for (const t of F.takeoffs) {
    if (t.u < box[0] || t.u > box[2] || t.v < box[1] || t.v > box[3]) continue;
    g.save(); g.translate(t.u, t.v); g.rotate(t.b); g.scale(px(1), px(1));
    g.strokeStyle = INK.ink; g.fillStyle = INK.paper; g.lineWidth = 1.4;
    g.beginPath(); g.arc(0, 4, 7, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.beginPath(); g.arc(0, 4, 2, 0, Math.PI * 2); g.fillStyle = INK.ink; g.fill();
    g.restore();
  }
  g.setTransform(o.dpr, 0, 0, o.dpr, 0, 0);
  if (o.labels) drawLabels(g, art, vw, o.avoid ?? []);
}

/** Names, upright in screen space (the minimap turns under them). */
let monoFamily = '';
/** the site's monospace (next/font's family name; canvas fonts can't read CSS variables) */
export const mono = () => (monoFamily ||= getComputedStyle(document.body).getPropertyValue('--font-geist-mono').trim() || 'ui-monospace');

const RANK: Record<Label['kind'], number> = { place: 0, peak: 1, station: 2, lake: 3 };

/** Names, upright in screen space (the minimap turns under them); a name that would collide with one already placed
 *  (or with a rect in `avoid`) is left out. */
export function drawLabels(g: CanvasRenderingContext2D, art: MapArt, vw: View, avoid: Rect[] = []) {
  const fam = mono();
  const ls = g as CanvasRenderingContext2D & { letterSpacing?: string };
  const taken: Rect[] = [...avoid];
  const free = (r: Rect) => !taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const labels = [...art.feats.labels].sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  for (const l of labels) {
    const [x, y] = toScreen(vw, l.u, l.v);
    if (x < -60 || y < -20 || x > vw.w + 60 || y > vw.h + 20) continue;
    if (l.kind === 'station' && vw.k < 0.09) continue;
    if (l.kind === 'lake' && vw.k < 0.07 && l.text !== 'Stellisee' && l.text !== 'Schwarzsee') continue;
    const big = l.kind === 'place';
    const text = l.kind === 'lake' ? l.text : l.text.toUpperCase();
    g.font = l.kind === 'lake' ? `italic 500 10px ${fam}, ui-monospace, monospace` : `${big ? 600 : 500} ${big ? 12 : l.kind === 'peak' ? 10 : 9}px ${fam}, ui-monospace, monospace`;
    ls.letterSpacing = l.kind === 'lake' ? '0px' : '1.4px';
    const dy = l.kind === 'peak' || l.kind === 'station' ? -9 : 0;
    const hw = g.measureText(text).width / 2 + 3;
    const r: Rect = [x - hw, y + dy - 8, x + hw, y + (l.kind === 'peak' ? 16 : dy + 8)];
    if (!free(r)) continue;
    taken.push(r);
    g.lineWidth = 3; g.strokeStyle = 'rgba(227, 224, 214, 0.85)';
    g.fillStyle = l.kind === 'lake' ? INK.slate : INK.ink;
    g.strokeText(text, x, y + dy); g.fillText(text, x, y + dy);
    if (l.kind === 'peak') {
      g.beginPath(); g.moveTo(x - 3.5, y + 2); g.lineTo(x, y - 3); g.lineTo(x + 3.5, y + 2); g.closePath(); g.fill();
      if (l.sub) { g.font = `500 9px ${fam}, ui-monospace, monospace`; g.strokeText(l.sub, x, y + 10); g.fillText(l.sub, x, y + 10); }
    }
  }
  ls.letterSpacing = '0px';
}

/** The player: an ink arrowhead with a paper rim, pointing along screen angle `a` (radians clockwise from up). */
export function drawPlayer(g: CanvasRenderingContext2D, x: number, y: number, a: number, size = 9) {
  g.save();
  g.translate(x, y); g.rotate(a);
  g.beginPath();
  g.moveTo(0, -size); g.lineTo(size * 0.72, size * 0.75); g.lineTo(0, size * 0.32); g.lineTo(-size * 0.72, size * 0.75); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = INK.paper; g.stroke();
  g.fillStyle = INK.ink; g.fill();
  g.restore();
}

/** A checkpoint: discovered ones are filled diamonds, undiscovered ones open diamonds with a dot. */
export function drawCheckpoint(g: CanvasRenderingContext2D, x: number, y: number, found: boolean, size = 6, hot = false) {
  g.save();
  g.translate(x, y); g.rotate(Math.PI / 4);
  const s = hot ? size * 1.3 : size;
  g.fillStyle = INK.paper; g.fillRect(-s - 2, -s - 2, 2 * s + 4, 2 * s + 4);
  g.lineWidth = 1.5; g.strokeStyle = INK.ink;
  if (found) { g.fillStyle = INK.ink; g.fillRect(-s, -s, 2 * s, 2 * s); }
  else { g.strokeRect(-s + 0.75, -s + 0.75, 2 * s - 1.5, 2 * s - 1.5); g.fillStyle = INK.ink; g.fillRect(-1.2, -1.2, 2.4, 2.4); }
  g.restore();
}

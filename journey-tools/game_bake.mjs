#!/usr/bin/env node
// Bakes Explore mode's map data into public/journey/game.json (the GameData type in src/game/types.ts).
//
//   node journey-tools/game_bake.mjs              # from the repo root; uses journey-tools/.osm-cache/game_*.json
//   node journey-tools/game_bake.mjs --refetch    # re-download from Overpass (5 queries, ~1 min apart)
//   node journey-tools/game_bake.mjs --fetch-only
//
// Data © OpenStreetMap contributors, ODbL. Frame and heights exactly as journey-tools/osm_bake.mjs (see OSM_NOTES.md).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'journey-tools/.osm-cache');
const OUT = path.join(ROOT, 'public/journey/game.json');
// the play area (world x -4200..4400, z -14100..1100) is rotated 237° from north; this WGS84 box covers it
const BBOX = [45.914, 7.619, 46.052, 7.842]; // S, W, N, E
const BB = BBOX.join(',');

// ------------------------------------------------------------------------------------------------ fetch / cache
const NAT = 'wood|scree|shingle|bare_rock|rock|glacier|water|grassland|heath|scrub|fell|wetland';
const LU = 'forest|meadow|grass|reservoir|basin';
const QUERIES = {
  game_pistes: `[out:json][timeout:180];(way["piste:type"](${BB});relation["piste:type"](${BB}););out geom;`,
  game_bike: `[out:json][timeout:180];(way["mtb:scale"](${BB});relation[route=mtb](${BB});way[bicycle=designated](${BB});relation[route=bicycle](${BB}););out geom;`,
  game_lifts: `[out:json][timeout:180];(way[aerialway](${BB});node[aerialway](${BB});way[railway](${BB});node[railway~"^(station|halt)$"](${BB}););out geom;`,
  game_land: `[out:json][timeout:240];(way[natural~"^(${NAT})$"](${BB});relation[natural~"^(${NAT})$"](${BB});way[landuse~"^(${LU})$"](${BB});relation[landuse~"^(${LU})$"](${BB}););out geom;`,
  game_paths: `[out:json][timeout:240];(way[highway~"^(path|footway|track|steps|bridleway|pedestrian|cycleway|residential|service|unclassified|tertiary|secondary|living_street)$"](${BB}););out geom;`,
};

async function load(name) {
  const f = path.join(CACHE, `${name}.json`);
  if (!fs.existsSync(f) || process.argv.includes('--refetch')) {
    fs.mkdirSync(CACHE, { recursive: true });
    for (let wait = 30000; ; wait *= 2) {
      const r = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'User-Agent': 'journey-game-bake/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(QUERIES[name]),
      });
      const t = await r.text();
      console.log(`overpass ${name}: ${r.status} ${t.length} bytes`);
      if (r.ok && t.startsWith('{')) { fs.writeFileSync(f, t); break; }
      if (wait > 300000) throw new Error(`overpass ${name} failed: ${t.slice(0, 300)}`);
      await new Promise((s) => setTimeout(s, wait));
    }
    await new Promise((s) => setTimeout(s, 5000)); // be polite between queries
  }
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

const RAW = {};
for (const k of Object.keys(QUERIES)) RAW[k] = await load(k);
if (process.argv.includes('--fetch-only')) process.exit(0);

// ------------------------------------------------------------------------------------------------ georef, heights
// Same frame and height sampling as osm_bake.mjs: every y below is the baked terrain tiles' height at that x, z, so
// world.terrain.heightAt reproduces it. The game drapes lines onto its own (finer) ground at runtime anyway.
const sharp = (await import('sharp')).default;
const route = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/journey/route.json'), 'utf8'));
const osm = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/journey/osm.json'), 'utf8'));
const G = route.georef;
const YAW = (G.yawDeg_from_north * Math.PI) / 180, CY = Math.cos(YAW), SY = Math.sin(YAW);
function wgs2lv95(lat, lon) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  return [
    2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3,
    1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3,
  ];
}
function lv2world(E, N) { const dE = E - G.C0_E, dN = N - G.C0_N; return [dE * CY - dN * SY, -dE * SY - dN * CY]; }
const ll2w = (lat, lon) => lv2world(...wgs2lv95(lat, lon));

const tiles = {};
for (const n of ['near', 'horn', 'far', 'outer']) {
  const { data, info } = await sharp(path.join(ROOT, 'public/journey', `h_${route.tileFiles[n][0]}.png`)).raw().toBuffer({ resolveWithObject: true });
  const { offset, scale } = route.tilePacking?.[n] ?? route.heightPacking;
  const r = route.tiles[n], ch = info.channels, H = new Float32Array(info.width * info.height);
  for (let i = 0; i < H.length; i++) H[i] = (data[i * ch] * 256 + data[i * ch + 1]) / scale - offset;
  tiles[n] = { info: r, w: info.width, h: info.height, H, sx: (r.maxX - r.minX) / info.width, sz: (r.maxZ - r.minZ) / info.height };
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function sampleTile(t, x, z) {
  const fx = clamp((x - t.info.minX) / t.sx - 0.5, 0, t.w - 1), fz = clamp((z - t.info.minZ) / t.sz - 0.5, 0, t.h - 1);
  const i = Math.min(t.w - 2, Math.floor(fx)), j = Math.min(t.h - 2, Math.floor(fz));
  const u = fx - i, v = fz - j, H = t.H, w = t.w;
  return lerp(lerp(H[j * w + i], H[j * w + i + 1], u), lerp(H[(j + 1) * w + i], H[(j + 1) * w + i + 1], u), v);
}
const inRect = (t, x, z, m = 0) => x > t.info.minX + m && x < t.info.maxX - m && z > t.info.minZ + m && z < t.info.maxZ - m;
function heightAt(x, z) {
  if (inRect(tiles.near, x, z, 2)) return sampleTile(tiles.near, x, z);
  if (inRect(tiles.horn, x, z, 4)) return sampleTile(tiles.horn, x, z);
  if (inRect(tiles.far, x, z)) return sampleTile(tiles.far, x, z);
  return sampleTile(tiles.outer, x, z);
}

// ------------------------------------------------------------------------------------------------ helpers
const PLAY = { minX: -4200, maxX: 4400, minZ: -14100, maxZ: 1100 };
const r1 = (v) => Math.round(v * 10) / 10;
const P3 = ([x, z]) => [r1(x), r1(heightAt(x, z)), r1(z)];
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const log = [];
const say = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };
const inPlay = ([x, z], m = 0) => x >= PLAY.minX - m && x <= PLAY.maxX + m && z >= PLAY.minZ - m && z <= PLAY.maxZ + m;
const geomW = (g) => g.map((p) => ll2w(p.lat, p.lon));
const centroid = (r) => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1]; } return [x / r.length, z / r.length]; };
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
function pointInRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function distToRing(p, r) {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i], ex = b[0] - a[0], ez = b[1] - a[1], L2 = ex * ex + ez * ez || 1e-9;
    const t = clamp(((p[0] - a[0]) * ex + (p[1] - a[1]) * ez) / L2, 0, 1);
    best = Math.min(best, Math.hypot(p[0] - a[0] - ex * t, p[1] - a[1] - ez * t));
  }
  return best;
}

/** Douglas-Peucker on [x,z] points (keeps the ends). */
function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - az) : Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** a closed ring simplified as two halves, so the far side keeps its shape */
function simplifyRing(r, eps) {
  if (r.length < 8) return r;
  const h = r.length >> 1;
  const out = simplify(r.slice(0, h + 1), eps).slice(0, -1).concat(simplify(r.slice(h).concat([r[0]]), eps).slice(0, -1));
  return out.length >= 3 ? out : r;
}
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(d2(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return out;
}

/** the parts of a polyline inside the play area (plus a margin), split where it leaves */
function clipLine(pts, m = 150) {
  const out = [];
  let cur = [];
  for (let i = 0; i < pts.length; i++) {
    if (inPlay(pts[i], m)) cur.push(pts[i]);
    else {
      if (cur.length) { cur.push(pts[i]); if (cur.length > 1) out.push(cur); cur = []; }
      else if (i + 1 < pts.length && inPlay(pts[i + 1], m)) cur.push(pts[i]);
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
/** Sutherland-Hodgman against the play area (plus a margin) */
function clipRing(ring, m = 200) {
  const R = { x0: PLAY.minX - m, x1: PLAY.maxX + m, z0: PLAY.minZ - m, z1: PLAY.maxZ + m };
  const planes = [
    [(p) => p[0] >= R.x0, (a, b) => [R.x0, lerp(a[1], b[1], (R.x0 - a[0]) / (b[0] - a[0]))]],
    [(p) => p[0] <= R.x1, (a, b) => [R.x1, lerp(a[1], b[1], (R.x1 - a[0]) / (b[0] - a[0]))]],
    [(p) => p[1] >= R.z0, (a, b) => [lerp(a[0], b[0], (R.z0 - a[1]) / (b[1] - a[1])), R.z0]],
    [(p) => p[1] <= R.z1, (a, b) => [lerp(a[0], b[0], (R.z1 - a[1]) / (b[1] - a[1])), R.z1]],
  ];
  let out = ring;
  for (const [inside, cut] of planes) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[(i + src.length - 1) % src.length], b = src[i];
      if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); }
      else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) return [];
  }
  return out;
}
/** Joins open way geometries that share end points into rings (multipolygon members). */
function joinRings(lines) {
  const key = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const rest = lines.map((l) => l.slice()), out = [];
  while (rest.length) {
    let cur = rest.pop(), grown = true;
    while (grown && key(cur[0]) !== key(cur[cur.length - 1])) {
      grown = false;
      for (let i = 0; i < rest.length; i++) {
        const l = rest[i], e = key(cur[cur.length - 1]);
        if (key(l[0]) === e) cur = cur.concat(l.slice(1));
        else if (key(l[l.length - 1]) === e) cur = cur.concat(l.slice(0, -1).reverse());
        else continue;
        rest.splice(i, 1); grown = true; break;
      }
    }
    if (cur.length > 3 && key(cur[0]) === key(cur[cur.length - 1])) out.push(cur.slice(0, -1));
  }
  return out;
}

/**
 * Merges ways that meet end to end into longer lines when they share a group key and nothing else of the group
 * meets there (a network's degree-2 nodes). ways: { nodes: [id], pts: [[x,z]], key, props }.
 */
function mergeWays(ways) {
  const groups = new Map();
  for (const w of ways) { if (!groups.has(w.key)) groups.set(w.key, []); groups.get(w.key).push(w); }
  const out = [];
  for (const list of groups.values()) {
    const ends = new Map();
    const addEnd = (id, w) => { if (!ends.has(id)) ends.set(id, []); ends.get(id).push(w); };
    for (const w of list) { addEnd(w.nodes[0], w); addEnd(w.nodes[w.nodes.length - 1], w); }
    const used = new Set();
    for (const w of list) {
      if (used.has(w)) continue;
      used.add(w);
      let nodes = w.nodes.slice(), pts = w.pts.slice();
      for (let grow = true; grow;) {
        grow = false;
        for (const atEnd of [true, false]) {
          const id = atEnd ? nodes[nodes.length - 1] : nodes[0], at = ends.get(id);
          if (!at || at.length !== 2 || nodes[0] === nodes[nodes.length - 1]) continue;
          const o = at[0] === w || used.has(at[0]) ? at[1] : at[0];
          if (used.has(o) || o === w) continue;
          let on = o.nodes, op = o.pts;
          if (atEnd) { if (on[0] !== id) { on = [...on].reverse(); op = [...op].reverse(); } nodes = nodes.concat(on.slice(1)); pts = pts.concat(op.slice(1)); }
          else { if (on[on.length - 1] !== id) { on = [...on].reverse(); op = [...op].reverse(); } nodes = on.slice(0, -1).concat(nodes); pts = op.slice(0, -1).concat(pts); }
          used.add(o); grow = true;
        }
      }
      out.push({ ...w, nodes, pts });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ trails
const trails = [];
const addTrail = (kind, pts, props, eps = 1.5) => {
  for (const part of clipLine(pts)) {
    const s = simplify(part, eps);
    if (s.length < 2) continue;
    let L = 0; for (let i = 1; i < s.length; i++) L += d2(s[i - 1], s[i]);
    if (L < 4) continue;
    trails.push({ id: trails.length, kind, ...props, line: s.map(P3) });
  }
};
const wayOf = (e) => ({ nodes: e.nodes, pts: geomW(e.geometry) });

// pistes: downhill runs and their connections (areas go to `areas` as piste surface)
const pisteWays = [];
for (const e of RAW.game_pistes.elements) {
  const t = e.tags ?? {};
  if (e.type !== 'way' || !['downhill', 'connection'].includes(t['piste:type']) || t.area === 'yes' || t.abandoned) continue;
  const name = t['piste:name'] ?? t.name, ref = t['piste:ref'] ?? t.ref, difficulty = t['piste:difficulty'];
  const props = {};
  if (name) props.name = name;
  if (difficulty) props.difficulty = difficulty;
  if (ref) props.ref = ref;
  pisteWays.push({ ...wayOf(e), key: JSON.stringify(props), props });
}
for (const w of mergeWays(pisteWays)) addTrail('piste', w.pts, w.props);

// bike trails: ways with mtb:scale, designated bike paths and tracks, and the route=mtb members (the flow trails)
const pathsById = new Map(RAW.game_paths.elements.filter((e) => e.type === 'way').map((e) => [e.id, e]));
const bikeById = new Map();
const scaleOf = (t) => (t['mtb:scale'] ? t['mtb:scale'].replace(/[^0-6]/g, '').slice(0, 1) || undefined : undefined);
for (const e of RAW.game_bike.elements) {
  if (e.type !== 'way') continue;
  const t = e.tags ?? {};
  if (t['mtb:scale'] || (t.bicycle === 'designated' && /path|track|cycleway|footway|bridleway/.test(t.highway ?? ''))) bikeById.set(e.id, { e, route: null });
}
for (const r of RAW.game_bike.elements) {
  if (r.type !== 'relation' || r.tags?.route !== 'mtb') continue;
  const longRoute = !/trail/i.test(r.tags.name ?? ''); // the Visp-Zermatt touring route: only its off-road members
  for (const m of r.members) {
    if (m.type !== 'way') continue;
    const e = pathsById.get(m.ref) ?? bikeById.get(m.ref)?.e;
    if (!e) continue;
    if (longRoute && !/path|track|bridleway/.test(e.tags?.highway ?? '')) continue;
    const prev = bikeById.get(m.ref);
    bikeById.set(m.ref, { e, route: longRoute ? prev?.route ?? null : r.tags.name });
  }
}
const bikeWays = [];
for (const { e, route: rn } of bikeById.values()) {
  const t = e.tags ?? {}, props = {};
  const name = /trail/i.test(t.name ?? '') ? t.name : rn ?? t.name;
  if (name) props.name = name.replace(/-Trail$/, ' Trail').replace(/ Zermatt$/, '');
  const sc = scaleOf(t) ?? (rn ? '1' : undefined); // the flow trails are built S1 where untagged
  if (sc) props.difficulty = sc;
  bikeWays.push({ ...wayOf(e), key: JSON.stringify(props), props });
}
for (const w of mergeWays(bikeWays)) addTrail('bike', w.pts, w.props);

// footpaths and roads (the rest of the network)
const ROAD = new Set(['pedestrian', 'service', 'residential', 'unclassified', 'secondary', 'tertiary', 'living_street']);
const netWays = [];
for (const e of RAW.game_paths.elements) {
  const t = e.tags ?? {};
  if (e.type !== 'way' || bikeById.has(e.id) || t.area === 'yes' || t.tunnel === 'yes' || t.tunnel === 'building_passage') continue;
  const kind = ROAD.has(t.highway) ? 'road' : 'path';
  netWays.push({ ...wayOf(e), key: kind, props: { kind } });
}
for (const w of mergeWays(netWays)) addTrail(w.props.kind, w.pts, {}, 1.5);

// the Hörnligrat: exactly the tour's own line from the hut to the summit (osm.json trail between its marks)
{
  const T = osm.trail, S = [0];
  for (let i = 1; i < T.length; i++) S.push(S[i - 1] + Math.hypot(T[i][0] - T[i - 1][0], T[i][1] - T[i - 1][1], T[i][2] - T[i - 1][2]));
  const k = S[S.length - 1] / osm.trailMarks.summit;
  const a = S.findIndex((s) => s >= osm.trailMarks.hut * k);
  const line = T.slice(a);
  trails.push({ id: trails.length, kind: 'climb', name: 'Hörnligrat', difficulty: 'AD', line: line.map((p) => [r1(p[0]), r1(p[1]), r1(p[2])]) });
}
const tcount = {};
for (const t of trails) tcount[t.kind] = (tcount[t.kind] ?? 0) + 1;
say('trails', JSON.stringify(tcount));

// ------------------------------------------------------------------------------------------------ lifts
const LE = RAW.game_lifts.elements;
const TYPE = {
  gondola: 'gondola', cable_car: 'cable_car', chair_lift: 'chair_lift', mixed_lift: 'mixed_lift', 't-bar': 't-bar', 'j-bar': 't-bar',
  platter: 'drag_lift', drag_lift: 'drag_lift', rope_tow: 'drag_lift', magic_carpet: 'drag_lift', funicular: 'funicular',
};
// typical line speeds (m/s) where OSM has no aerialway:duration
const SPEED = { gondola: 6, cable_car: 10, chair_lift: 5, mixed_lift: 6, 't-bar': 3, drag_lift: 3, funicular: 8, magic_carpet: 0.8 };
const BOTH = new Set(['gondola', 'cable_car', 'funicular', 'mixed_lift']);
// cable cars that OSM does not tag as winter-only but are: the freeride lifts up to Hohtälli and the Rote Nase
const WINTER_ONLY = new Set(['Gant - Hohtälli', 'Rote Nase']);
const pylonH = (type) => (type === 'chair_lift' || type === 't-bar' ? 9 : type === 'cable_car' ? 26 : 16);
const named = [
  ...LE.filter((e) => e.type === 'node' && e.tags?.name && (e.tags.aerialway === 'station' || e.tags.railway)).map((e) => ({ name: e.tags.name, p: ll2w(e.lat, e.lon) })),
  ...LE.filter((e) => e.type === 'way' && e.tags?.name && (e.tags.aerialway === 'station' || e.tags.railway === 'station')).map((e) => ({ name: e.tags.name, p: centroid(geomW(e.geometry)) })),
];
const stationNodes = new Map(LE.filter((e) => e.type === 'node' && e.tags?.aerialway === 'station').map((e) => [e.id, e]));
function stationName(p, nodeId, fallback) {
  const s = stationNodes.get(nodeId);
  if (s?.tags.name) return s.tags.name;
  let best = null, bd = 150;
  for (const n of named) { const d = d2(n.p, p); if (d < bd) { bd = d; best = n.name; } }
  return best ?? fallback;
}
/** "3.5" minutes, "05:40" / "4:30" minutes:seconds, "1:02:00", or ISO "PT5M30S" */
function parseDuration(v) {
  if (!v) return null;
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(v);
  if (iso) return (+(iso[1] ?? 0)) * 3600 + (+(iso[2] ?? 0)) * 60 + +(iso[3] ?? 0);
  const p = v.split(':').map(Number);
  if (p.some(isNaN)) return null;
  return p.length === 1 ? p[0] * 60 : p.length === 2 ? p[0] * 60 + p[1] : p[0] * 3600 + p[1] * 60 + p[2];
}
/** the cable over each pylon and station, sagging between (osm.ts cable(), so the rider is on the drawn cable) */
function cable(g, type) {
  const v = g.map((p, i) => [p[0], heightAt(p[0], p[1]) + (i === 0 || i === g.length - 1 ? 7 : pylonH(type)), p[1]]);
  const out = [];
  for (let i = 0; i < v.length - 1; i++) {
    const a = v[i], b = v[i + 1], span = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const n = Math.max(2, Math.ceil(span / 25)), sag = Math.min(40, span * 0.035);
    for (let k = 0; k < n; k++) { const t = k / n; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]); }
  }
  out.push(v[v.length - 1]);
  return out.map((p) => p.map(r1));
}
const lifts = [];
for (const e of LE) {
  if (e.type !== 'way' || !e.tags) continue;
  const t = e.tags, osmType = t.aerialway ?? (t.railway === 'funicular' ? 'funicular' : null), type = TYPE[osmType];
  if (!type) continue;
  let g = geomW(e.geometry), nodes = e.nodes.slice();
  if (!g.some((p) => inPlay(p))) continue;
  if (lifts.some((o) => o.name === t.name && o.type === 'funicular' && type === 'funicular')) continue; // Leisee: two tracks, one shuttle
  if (heightAt(...g[0]) > heightAt(...g[g.length - 1])) { g = g.reverse(); nodes = nodes.reverse(); }
  let name = t.name ?? '';
  const tunnel = t.tunnel === 'yes' || +(t.layer ?? 0) < 0;
  let line;
  if (type === 'gondola' || type === 'cable_car' || type === 'chair_lift' || type === 'mixed_lift') line = cable(g, type);
  else if (tunnel) {
    // straight through the mountain between the two portals
    const a = P3(g[0]), b = P3(g[g.length - 1]);
    line = [a, b];
  } else line = densify(simplify(g, 1), 10).map(P3); // drags and rails ride on the ground
  const L = g.reduce((s, p, i) => (i ? s + d2(g[i - 1], p) : 0), 0);
  const dur = parseDuration(t['aerialway:duration']);
  const seconds = Math.round(dur ?? L / (SPEED[osmType] ?? SPEED[type]));
  let seasons;
  if (t.abandoned || t.disused || t['disused:aerialway'] || /stillgelegt/i.test(t.name ?? '') || t.operational_status === 'out_of_order') seasons = [];
  else {
    const acc = (v, d) => (v === undefined ? d : v !== 'no');
    const summer = acc(t['aerialway:summer:access'], BOTH.has(type) && !WINTER_ONLY.has(name));
    const winter = acc(t['aerialway:winter:access'], t['aerialway:access'] === 'no' ? false : true);
    seasons = [...(summer ? ['summer'] : []), ...(winter ? ['winter'] : [])];
  }
  // unnamed lifts (the magic carpets) take their station's name; ends named like the lift itself say which end
  const label = osmType.replace('_', ' ').replace(/^./, (c) => c.toUpperCase());
  if (!name) name = `${label} ${stationName(g[0], nodes[0], '')}`.trim();
  const st = (i, end) => {
    let n = stationName(g[i], nodes[i], '');
    if (!n || n === name) n = `${name} (${end})`;
    return { name: n, pos: P3(g[i]) };
  };
  const bottom = st(0, 'bottom'), top = st(g.length - 1, 'top');
  if (top.name === bottom.name) top.name = `${name} (top)`;
  const stops = [];
  for (let i = 1; i < g.length - 1; i++) if (stationNodes.has(nodes[i])) stops.push(st(i, 'stop'));
  const lift = { id: e.id, name, type, line, bottom, top, seconds, seasons };
  if (stops.length) lift.stops = stops;
  if (tunnel) lift.tunnel = true;
  if (osmType !== type) lift.osmType = osmType;
  lifts.push(lift);
}

// the Gornergrat rack railway: the shortest track from the Zermatt GGB platform to Gornergrat over the rack ways
{
  const ways = LE.filter((e) => e.type === 'way' && e.tags?.rack && /narrow_gauge|rail/.test(e.tags.railway) && !['spur', 'siding', 'yard', 'crossover'].includes(e.tags.service));
  const pos = new Map(), adj = new Map(), wayFlag = new Map();
  for (const w of ways) {
    const g = geomW(w.geometry), flag = w.tags.bridge === 'yes' || w.tags.tunnel === 'yes';
    w.nodes.forEach((id, i) => pos.set(id, g[i]));
    for (let i = 1; i < w.nodes.length; i++) {
      const a = w.nodes[i - 1], b = w.nodes[i], l = d2(g[i - 1], g[i]);
      for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push([y, l]); }
      if (flag) { wayFlag.set(a + ',' + b, true); wayFlag.set(b + ',' + a, true); }
    }
  }
  const nearestNode = (p) => { let best = null, bd = Infinity; for (const [id, q] of pos) { const d = d2(p, q); if (d < bd) { bd = d; best = id; } } return best; };
  const from = named.find((n) => n.name === 'Zermatt GGB'), to = named.find((n) => n.name === 'Gornergrat');
  const s = nearestNode(from.p), goal = nearestNode(to.p);
  const dist = new Map([[s, 0]]), prev = new Map(), done = new Set();
  for (;;) {
    let u = null, ud = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < ud) { ud = d; u = id; }
    if (u === null || u === goal) break;
    done.add(u);
    for (const [v, l] of adj.get(u) ?? []) if (ud + l < (dist.get(v) ?? Infinity)) { dist.set(v, ud + l); prev.set(v, u); }
  }
  const ids = [goal];
  while (prev.has(ids[0])) ids.unshift(prev.get(ids[0]));
  if (ids[0] !== s) throw new Error('Gornergrat railway: no route over the rack ways');
  // heights: the ground, except over bridges and through tunnels, which run straight between their ends
  const pts = ids.map((id) => pos.get(id)), y = pts.map((p) => heightAt(p[0], p[1])), flagged = ids.map((id, i) => i > 0 && wayFlag.get(ids[i - 1] + ',' + id));
  for (let i = 1; i < ids.length; i++) {
    if (!flagged[i]) continue;
    let j = i; while (j < ids.length && flagged[j]) j++;
    const a = i - 1, b = Math.min(j, ids.length - 1);
    let L = 0; const acc = [0];
    for (let k = a + 1; k <= b; k++) acc.push((L += d2(pts[k - 1], pts[k])));
    for (let k = a + 1; k < b; k++) y[k] = lerp(y[a], y[b], acc[k - a] / L);
    i = j;
  }
  const line = pts.map((p, i) => [r1(p[0]), r1(y[i]), r1(p[1])]);
  // keep it a ground line with no more than ~10 m between points (most track vertices are already that dense)
  const stopsOn = named.filter((n) => LE.some((e) => e.type === 'node' && e.tags?.railway && e.tags.name === n.name) && n.name !== 'Zermatt GGB' && n.name !== 'Gornergrat')
    .map((n) => { let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = d2(p, n.p); if (d < bd) { bd = d; bi = i; } }); return { n, bi, bd }; })
    .filter((o) => o.bd < 40).sort((a, b) => a.bi - b.bi);
  const L = pts.reduce((acc, p, i) => (i ? acc + d2(pts[i - 1], p) : 0), 0);
  lifts.push({
    id: 1, name: 'Gornergrat Bahn', type: 'rack_railway', line,
    bottom: { name: 'Zermatt GGB', pos: line[0] }, top: { name: 'Gornergrat', pos: line[line.length - 1] },
    seconds: 33 * 60, // the timetable's 33 minutes, Zermatt to Gornergrat
    seasons: ['summer', 'winter'],
    stops: stopsOn.map((o) => ({ name: o.n.name, pos: line[o.bi] })),
  });
  say(`Gornergrat railway: ${line.length} points, ${(L / 1000).toFixed(2)} km, ${(line[line.length - 1][1] - line[0][1]).toFixed(0)} m up, stops ${stopsOn.map((o) => o.n.name).join(', ')}`);
}
for (const l of lifts) say(`  lift ${l.type.padEnd(12)} ${l.name.padEnd(46)} ${l.bottom.name} -> ${l.top.name}  ${l.seconds}s  [${l.seasons.join(',')}]${l.stops ? ' via ' + l.stops.map((s) => s.name).join(', ') : ''}`);

// ------------------------------------------------------------------------------------------------ areas
const NATURAL = { wood: 'forest', scrub: 'forest', scree: 'scree', shingle: 'scree', bare_rock: 'rock', rock: 'rock', glacier: 'glacier', water: 'water', grassland: 'meadow', heath: 'meadow', fell: 'meadow', wetland: 'meadow' };
const LANDUSE = { forest: 'forest', meadow: 'meadow', grass: 'meadow', reservoir: 'water', basin: 'water' };
const RIVER = new Set(['river', 'stream', 'canal', 'stream_pool', 'rapids', 'ditch', 'drain']);
const areas = [];
function addArea(kind, outers, inners, tags) {
  for (const o0 of outers) {
    let ring = clipRing(o0);
    if (ring.length < 3) continue;
    ring = simplifyRing(ring, 3);
    const A = Math.abs(ringArea(ring));
    if (A < (kind === 'water' ? 40 : 150)) continue;
    if (ringArea(ring) < 0) ring.reverse();
    const holes = inners.filter((h) => pointInRing(h[0], o0)).map((h) => simplifyRing(clipRing(h), 3)).filter((h) => h.length >= 3 && Math.abs(ringArea(h)) > 60);
    const a = { kind, ring: ring.map(([x, z]) => [r1(x), r1(z)]) };
    if (holes.length) a.holes = holes.map((h) => h.map(([x, z]) => [r1(x), r1(z)]));
    if (tags.name) a.name = tags.name;
    if (kind === 'water' && !RIVER.has(tags.water)) a.deep = true;
    areas.push(a);
  }
}
const kindOf = (t) => (t['piste:type'] === 'downhill' ? 'piste' : t.natural ? NATURAL[t.natural] : LANDUSE[t.landuse]);
for (const e of [...RAW.game_land.elements, ...RAW.game_pistes.elements]) {
  const t = e.tags ?? {}, kind = kindOf(t);
  if (!kind) continue;
  if (kind === 'piste' && t.area !== 'yes' && t.type !== 'multipolygon') continue;
  if (e.type === 'way') {
    const g = geomW(e.geometry);
    if (g.length < 4 || d2(g[0], g[g.length - 1]) > 0.5) continue;
    addArea(kind, [g.slice(0, -1)], [], t);
  } else if (e.type === 'relation') {
    const outer = [], inner = [];
    for (const m of e.members) if (m.type === 'way' && m.geometry) (m.role === 'inner' ? inner : outer).push(geomW(m.geometry.filter(Boolean)));
    addArea(kind, joinRings(outer), joinRings(inner), t);
  }
}
const acount = {};
for (const a of areas) acount[a.kind] = (acount[a.kind] ?? 0) + 1;
say('areas', JSON.stringify(acount), 'lakes:', areas.filter((a) => a.deep && a.name).map((a) => a.name).join(', '));

// ------------------------------------------------------------------------------------------------ takeoffs, landings
// OSM has no free_flying sites here. Launches are found next to the real ones' stations: the nearest slope of
// 15-38° that faces the open valley (toward Zermatt) with a clear glide out (the ground stays under a 1:7 line for
// 800 m), as the tandem operators launch from Rothorn, Blauherd, Gornergrat, Riffelberg and Rotenboden.
const ZERMATT = [2816, -3231]; // St. Mauritius
const yawOf = (dx, dz) => Math.atan2(dx, -dz);
function launch(name, base, real, maxR = 260) {
  let best = null;
  for (let r = 20; r <= maxR; r += 10) {
    for (let a = 0; a < Math.PI * 2; a += 10 / r) {
      const p = [base[0] + Math.cos(a) * r, base[1] + Math.sin(a) * r], h = heightAt(...p), e = 12;
      const gx = (heightAt(p[0] + e, p[1]) - heightAt(p[0] - e, p[1])) / (2 * e), gz = (heightAt(p[0], p[1] + e) - heightAt(p[0], p[1] - e)) / (2 * e);
      const g = Math.hypot(gx, gz), slope = (Math.atan(g) * 180) / Math.PI;
      if (slope < 15 || slope > 38) continue;
      const dir = [-gx / g, -gz / g], tv = [ZERMATT[0] - p[0], ZERMATT[1] - p[1]], tl = Math.hypot(...tv);
      const off = (Math.acos(clamp((dir[0] * tv[0] + dir[1] * tv[1]) / tl, -1, 1)) * 180) / Math.PI;
      if (off > 75) continue;
      let clear = true;
      for (let d = 40; d <= 800 && clear; d += 40) if (heightAt(p[0] + dir[0] * d, p[1] + dir[1] * d) > h - d / 7) clear = false;
      if (!clear) continue;
      const score = r / 60 + Math.abs(slope - 25) / 6 + off / 25;
      if (!best || score < best.score) best = { score, p, dir, slope, off, r };
    }
  }
  if (!best) throw new Error(`no launch found near ${name}`);
  say(`  takeoff ${name}: ${best.r} m from the station, slope ${best.slope.toFixed(0)}°, ${best.off.toFixed(0)}° off the valley, abs ${(heightAt(...best.p) + G.lakeLevel_elev_m).toFixed(0)} m`);
  return { name, pos: P3(best.p), yaw: +yawOf(best.dir[0], best.dir[1]).toFixed(3), real };
}
const liftEnd = (name, end) => { const l = lifts.find((x) => x.name === name); if (!l) throw new Error('lift not found: ' + name); return [l[end].pos[0], l[end].pos[2]]; };
const ggb = lifts.find((l) => l.type === 'rack_railway');
const ggbStop = (n) => { const s = ggb.stops.find((x) => x.name === n); if (!s) throw new Error('GGB stop not found: ' + n); return [s.pos[0], s.pos[2]]; };
const takeoffs = [
  launch('Rothorn', liftEnd('Blauherd - Rothorn', 'top'), true),
  launch('Blauherd', liftEnd('Sunnegga-Blauherd', 'top'), true),
  launch('Gornergrat', [ggb.top.pos[0], ggb.top.pos[2]], true),
  launch('Riffelberg', ggbStop('Riffelberg'), true),
  launch('Rotenboden', ggbStop('Rotenboden'), true),
];
{
  // the summit: off the top toward the valley (not a real launch, but this is a game)
  const s = route.summit;
  takeoffs.push({ name: 'Matterhorn', pos: [r1(s[0]), r1(heightAt(s[0], s[2])), r1(s[2])], yaw: +yawOf(ZERMATT[0] - s[0], ZERMATT[1] - s[2]).toFixed(3), real: false });
}

// landings: the flattest roomy spot in a meadow near each place (well inside it, near the reference point)
function landing(name, near, r, minEdge = 12) {
  let best = null;
  const e = 15, slopeAt = (p) => (Math.atan(Math.hypot(heightAt(p[0] + e, p[1]) - heightAt(p[0] - e, p[1]), heightAt(p[0], p[1] + e) - heightAt(p[0], p[1] - e)) / (2 * e)) * 180) / Math.PI;
  for (const a of areas) {
    if (a.kind !== 'meadow') continue;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const [x, z] of a.ring) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
    if (minX > near[0] + r || maxX < near[0] - r || minZ > near[1] + r || maxZ < near[1] - r) continue;
    for (let x = Math.max(minX, near[0] - r); x <= Math.min(maxX, near[0] + r); x += 5) for (let z = Math.max(minZ, near[1] - r); z <= Math.min(maxZ, near[1] + r); z += 5) {
      const p = [x, z], d = d2(p, near);
      if (d > r || !pointInRing(p, a.ring)) continue;
      const edge = distToRing(p, a.ring);
      if (edge < minEdge) continue;
      const slope = slopeAt(p);
      if (slope > 9) continue;
      const score = Math.min(edge, 35) - slope * 3 - d / 40;
      if (!best || score > best.score) best = { score, p, slope, edge, d };
    }
  }
  if (!best) throw new Error(`no meadow for a landing near ${name}`);
  say(`  landing ${name}: slope ${best.slope.toFixed(1)}°, ${best.edge.toFixed(0)} m inside the meadow, ${best.d.toFixed(0)} m from the reference`);
  return { name, pos: P3(best.p) };
}
const zStation = named.find((n) => n.name === 'Zermatt')?.p ?? [3236, -2829];
const landings = [
  landing('Zermatt', zStation, 450, 8), // the valley-floor meadow north of the station, toward Spiss
  landing('Furi', liftEnd('Matterhorn Express 1', 'top'), 500),
];

// ------------------------------------------------------------------------------------------------ write
const game = {
  meta: {
    source: 'OpenStreetMap contributors (ODbL 1.0) via Overpass; takeoffs hand-placed; heights from the journey tiles (runtime drapes on the play terrain)',
    generated: RAW.game_pistes.osm3s?.timestamp_osm_base ?? new Date().toISOString(),
  },
  trails, lifts, takeoffs, landings, areas,
};
const json = JSON.stringify(game);
fs.writeFileSync(OUT, json);
const size = (v) => (JSON.stringify(v).length / 1024).toFixed(0) + ' KB';
say(`\ngame.json ${(json.length / 1024).toFixed(0)} KB: trails ${size(trails)} (piste ${size(trails.filter((t) => t.kind === 'piste'))}, bike ${size(trails.filter((t) => t.kind === 'bike'))}, path ${size(trails.filter((t) => t.kind === 'path'))}, road ${size(trails.filter((t) => t.kind === 'road'))}), lifts ${size(lifts)}, areas ${size(areas)}`);
let len = {};
for (const t of trails) { let L = 0; for (let i = 1; i < t.line.length; i++) L += Math.hypot(t.line[i][0] - t.line[i - 1][0], t.line[i][2] - t.line[i - 1][2]); len[t.kind] = (len[t.kind] ?? 0) + L / 1000; }
say('km:', Object.entries(len).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
fs.writeFileSync(path.join(CACHE, 'game_report.txt'), log.join('\n') + '\n');

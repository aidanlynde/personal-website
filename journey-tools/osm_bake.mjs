#!/usr/bin/env node
// Bakes OpenStreetMap data for /journey into public/journey/osm.json (scene/world coordinates, see route.json georef).
//
//   node journey-tools/osm_bake.mjs            # from the repo root; uses journey-tools/.osm-cache/*.json if present
//   node journey-tools/osm_bake.mjs --refetch  # re-download from Overpass (2 queries)
//
// Data © OpenStreetMap contributors, ODbL. See journey-tools/OSM_NOTES.md.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'journey-tools/.osm-cache');
const OUT = path.join(ROOT, 'public/journey/osm.json');
const NOTES_DATA = path.join(CACHE, 'last_report.txt');
const BBOX = [45.955, 7.64, 46.04, 7.815]; // S, W, N, E (WGS84)

// ------------------------------------------------------------------------------------------------ fetch / cache
const BB = BBOX.join(',');
const QUERIES = {
  network: `[out:json][timeout:180];(way[highway](${BB}););out body;>;out skel qt;`,
  features: `[out:json][timeout:180];(
 way[building](${BB});relation[building](${BB});
 way[aerialway](${BB});node[aerialway](${BB});
 way[railway](${BB});
 way[waterway](${BB});
 way[natural=water](${BB});relation[natural=water](${BB});
 node[place](${BB});
 node[tourism](${BB});node[amenity~"place_of_worship|grave_yard"](${BB});way[amenity~"place_of_worship|grave_yard"](${BB});way[landuse=cemetery](${BB});
 node[historic](${BB});way[historic](${BB});node[natural~"peak|saddle"](${BB});
 node[aeroway](${BB});way[aeroway](${BB});
 way[man_made=bridge](${BB});node[railway~"station|halt"](${BB});
 relation[route=hiking](${BB});
);out geom;`,
};

async function load(name) {
  const f = path.join(CACHE, `${name}.json`);
  if (!fs.existsSync(f) || process.argv.includes('--refetch')) {
    fs.mkdirSync(CACHE, { recursive: true });
    for (let wait = 30000; ; wait *= 2) {
      const r = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'User-Agent': 'journey-osm-bake/1.0', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(QUERIES[name]),
      });
      const t = await r.text();
      console.log(`overpass ${name}: ${r.status} ${t.length} bytes`);
      if (r.ok) { fs.writeFileSync(f, t); break; }
      if (wait > 300000) throw new Error(`overpass ${name} failed: ${t.slice(0, 300)}`);
      await new Promise((s) => setTimeout(s, wait));
    }
  }
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

// ------------------------------------------------------------------------------------------------ georef
const route = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/journey/route.json'), 'utf8'));
const G = route.georef, LAKE = G.lakeLevel_elev_m;
const YAW = (G.yawDeg_from_north * Math.PI) / 180, CY = Math.cos(YAW), SY = Math.sin(YAW);

/** swisstopo approximate WGS84 -> LV95 (~1 m). */
function wgs2lv95(lat, lon) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  return [
    2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p * p - 44.54 * l ** 3,
    1200147.07 + 308807.95 * p + 3745.25 * l * l + 76.63 * p * p - 194.56 * l * l * p + 119.79 * p ** 3,
  ];
}
/** inverse of route.json world_to_lv95 (a rotation about C0). */
function lv2world(E, N) {
  const dE = E - G.C0_E, dN = N - G.C0_N;
  return [dE * CY - dN * SY, -dE * SY - dN * CY];
}
const world2lv = (x, z) => [G.C0_E + x * CY - z * SY, G.C0_N - x * SY - z * CY];
const ll2w = (lat, lon) => lv2world(...wgs2lv95(lat, lon));

// ------------------------------------------------------------------------------------------------ terrain
// Mirrors src/journey/data.ts (decodeHeights / tileFrom) and src/journey/terrain.ts (sampleTile / heightAt).
const tiles = {};
for (const n of ['near', 'horn', 'far', 'outer']) {
  const file = `h_${route.tileFiles[n][0]}.png`;
  const { data, info } = await sharp(path.join(ROOT, 'public/journey', file)).raw().toBuffer({ resolveWithObject: true });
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
  return sampleTile(tiles.outer, x, z); // not used by the runtime heightAt (it returns 0 there); nothing we bake is out here
}

// ------------------------------------------------------------------------------------------------ helpers
const r1 = (v) => Math.round(v * 10) / 10;
const P3 = (x, z) => [r1(x), r1(heightAt(x, z)), r1(z)];
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const log = [];
const say = (...a) => { const s = a.join(' '); console.log(s); log.push(s); };

/** Douglas-Peucker on [x,z] points. */
function simplify(pts, eps) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - az) : Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
/** densify so that no segment exceeds `step`; original vertices are kept. */
function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(d2(a, b) / step));
    for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return out;
}
function distToPolyline(p, poly) {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1], b = poly[i], abx = b[0] - a[0], abz = b[1] - a[1], L2 = abx * abx + abz * abz || 1e-9;
    const t = clamp(((p[0] - a[0]) * abx + (p[1] - a[1]) * abz) / L2, 0, 1);
    best = Math.min(best, Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - abz * t));
  }
  return best;
}
function pointInRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > p[1] !== zj > p[1] && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const centroid = (ring) => { let x = 0, z = 0; for (const p of ring) { x += p[0]; z += p[1]; } return [x / ring.length, z / ring.length]; };

/** Joins open way geometries that share end points into longer rings/lines (for multipolygon outers). */
function joinRings(lines) {
  const key = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
  const rest = lines.map((l) => l.slice()), out = [];
  while (rest.length) {
    let cur = rest.pop();
    let grown = true;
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
    out.push(cur);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ load OSM
const NET = await load('network');
const FEAT = await load('features');
const osmDate = FEAT.osm3s?.timestamp_osm_base ?? NET.osm3s?.timestamp_osm_base;

const nodes = new Map(); // id -> {x, z, y}
for (const e of NET.elements) if (e.type === 'node') { const [x, z] = ll2w(e.lat, e.lon); nodes.set(e.id, { x, z, y: heightAt(x, z) }); }
const hways = NET.elements.filter((e) => e.type === 'way');
const wayById = new Map(hways.map((w) => [w.id, w]));
const F = FEAT.elements;
const geomW = (e) => e.geometry.map((g) => ll2w(g.lat, g.lon));
const ptOf = (e) => (e.type === 'node' ? ll2w(e.lat, e.lon) : centroid(geomW(e)));
const byTag = (fn) => F.filter((e) => e.tags && fn(e.tags, e));
const one = (fn, what) => { const r = byTag(fn); if (!r.length) throw new Error('not found in OSM: ' + what); return r[0]; };

// ------------------------------------------------------------------------------------------------ routing graph
const WALK = { path: 1, footway: 1, steps: 1.1, track: 1, pedestrian: 1, residential: 1.3, living_street: 1.2, service: 1.4, unclassified: 1.4, via_ferrata: 3 };
const hikingMember = new Set();
for (const r of F) if (r.type === 'relation' && r.tags?.route === 'hiking') for (const m of r.members) if (m.type === 'way') hikingMember.add(m.ref);
const rel = (name) => F.find((r) => r.type === 'relation' && r.tags?.name === name);

const adj = new Map(); // id -> [{to, w, len, bridge}]
const addEdge = (a, b, w, len, bridge = false) => {
  if (!adj.has(a)) adj.set(a, []);
  if (!adj.has(b)) adj.set(b, []);
  adj.get(a).push({ to: b, w, len, bridge });
  adj.get(b).push({ to: a, w, len, bridge });
};
for (const w of hways) {
  const f = WALK[w.tags.highway];
  if (!f || w.tags.access === 'no' || w.tags.foot === 'no' || w.tags.area === 'yes') continue;
  const mult = f * (hikingMember.has(w.id) ? 0.85 : 1);
  for (let i = 1; i < w.nodes.length; i++) {
    const a = nodes.get(w.nodes[i - 1]), b = nodes.get(w.nodes[i]);
    const len = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    addEdge(w.nodes[i - 1], w.nodes[i], len * mult, len);
  }
}
// components, then gap bridges: each dead end may jump (straight, 4x cost) to the nearest node of another component within 200 m
const comp = new Map();
{
  let c = 0;
  for (const id of adj.keys()) {
    if (comp.has(id)) continue;
    const st = [id]; comp.set(id, c);
    while (st.length) for (const e of adj.get(st.pop())) if (!comp.has(e.to)) { comp.set(e.to, c); st.push(e.to); }
    c++;
  }
  const CELL = 200, grid = new Map(), gk = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
  for (const id of adj.keys()) { const n = nodes.get(id), k = gk(n.x, n.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); }
  let nb = 0;
  for (const [id, es] of [...adj.entries()]) {
    if (es.length !== 1) continue;
    const n = nodes.get(id), best = new Map();
    const cx = Math.floor(n.x / CELL), cz = Math.floor(n.z / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const o of grid.get(cx + dx + ',' + (cz + dz)) ?? []) {
      if (comp.get(o) === comp.get(id)) continue;
      const m = nodes.get(o), d = Math.hypot(n.x - m.x, n.y - m.y, n.z - m.z);
      if (d < 200 && d < (best.get(comp.get(o))?.d ?? Infinity)) best.set(comp.get(o), { o, d });
    }
    for (const { o, d } of best.values()) { addEdge(id, o, d * 4, d, true); nb++; }
  }
  say(`graph: ${adj.size} nodes, ${c} components, ${nb} candidate gap bridges`);
}

// edges walked by earlier legs cost 4x, so the route does not double back on itself (out-and-back spurs)
const usedEdges = new Set(), ek = (a, b) => (a < b ? a + ':' + b : b + ':' + a);
function dijkstra(src, dst = null) {
  const dist = new Map([[src, 0]]), prev = new Map(), heap = [[0, src]];
  const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  while (heap.length) {
    const [d, u] = pop();
    if (u === dst) break;
    if (d > dist.get(u)) continue;
    for (const e of adj.get(u)) {
      const nd = d + e.w * (usedEdges.has(ek(u, e.to)) ? 4 : 1);
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, [u, e]); push([nd, e.to]); }
    }
  }
  if (dst === null) return dist;
  if (!prev.has(dst) && src !== dst) throw new Error(`no route ${src} -> ${dst}`);
  const ids = [dst], bridges = [];
  for (let u = dst; u !== src;) { const [p, e] = prev.get(u); if (e.bridge) bridges.push({ a: p, b: u, len: e.len }); ids.push(p); u = p; }
  return { ids: ids.reverse(), bridges };
}

const nearestNode = (p, filter = null) => {
  let best = null, bd = Infinity;
  for (const id of adj.keys()) {
    if (filter && !filter.has(id)) continue;
    const n = nodes.get(id), d = Math.hypot(n.x - p[0], n.z - p[1]);
    if (d < bd) { bd = d; best = id; }
  }
  return { id: best, d: bd };
};
const relNodes = (r) => { const s = new Set(); for (const m of r.members) if (m.type === 'way' && wayById.has(m.ref)) for (const id of wayById.get(m.ref).nodes) if (adj.has(id)) s.add(id); return s; };
const lakeRing = (name) => geomW(one((t, e) => t.natural === 'water' && t.name === name && e.type === 'way', name));
const nearestToRing = (ring, filter) => { let b = { d: Infinity }; for (const p of ring) { const r = nearestNode(p, filter); if (r.d < b.d) b = r; } return b; };

// ------------------------------------------------------------------------------------------------ waypoints
const FIVE = relNodes(rel('5-Seenweg')), HORN = relNodes(rel('Hörnliweg'));
const bahnhof = hways.filter((w) => w.tags.name === 'Bahnhofstrasse').flatMap((w) => w.nodes).filter((id) => adj.has(id));
const bahnSet = new Set(bahnhof);
// Bahnhofstrasse runs roughly station (north-east) -> church (south-west): order its nodes by world distance from the station
const stationNode = one((t) => t.railway === 'station' && t.name === 'Zermatt', 'Zermatt station');
const stationP = ptOf(stationNode);
const bahnSorted = [...bahnSet].sort((a, b) => d2([nodes.get(a).x, nodes.get(a).z], stationP) - d2([nodes.get(b).x, nodes.get(b).z], stationP));
const church = one((t) => t.building === 'church' && /Mauritius/.test(t.name ?? ''), 'St. Mauritius');
const churchP = ptOf(church);
const kirchBr = hways.find((w) => w.tags.name === 'Kirch-Brücke');
const mx1 = one((t) => t.aerialway && t.name === 'Matterhorn Express 1', 'Matterhorn Express 1');
const mxValley = one((t, e) => e.type === 'node' && t.aerialway === 'station' && t.name === 'Zermatt' && mx1.nodes.includes(e.id), 'Matterhorn Express valley station');
const furi = one((t) => t.place === 'hamlet' && t.name === 'Furi', 'Furi');
const schwarzseeHotel = one((t) => t.place === 'hamlet' && t.name === 'Schwarzsee', 'Schwarzsee hamlet');
const hirliPeak = one((t) => t.natural === 'peak' && t.name === 'Hirli', 'Hirli');
const hut = one((t) => t.tourism === 'alpine_hut' && t.name === 'Hörnlihütte', 'Hörnlihütte');
const findeln = one((t) => t.place && t.name === 'Findeln', 'Findeln');

const T0 = route.trail.points[0];
// each waypoint: a nominal node and (for areas) candidate nodes; the via node is chosen so the route does not detour
// into a dead end just to touch the nominal point (penalty 0.5 x distance from the target keeps marks representative)
const near = (p, r, filter = null) => [...adj.keys()].filter((id) => (!filter || filter.has(id)) && Math.hypot(nodes.get(id).x - p[0], nodes.get(id).z - p[1]) < r);
const nearRing = (ring, r, filter) => [...adj.keys()].filter((id) => (!filter || filter.has(id)) && ring.some((q) => Math.hypot(nodes.get(id).x - q[0], nodes.get(id).z - q[1]) < r));
const fixed = (id) => ({ id, target: [nodes.get(id).x, nodes.get(id).z], cands: [id] });
const area = (target, cands) => ({ id: nearestNode(target, new Set(cands)).id ?? nearestNode(target).id, target, cands: cands.length ? cands : [nearestNode(target).id] });
const grR = lakeRing('Grindjisee'), gnR = lakeRing('Grünsee');
const WP = [
  ['stellisee', fixed(nearestNode([T0[0], T0[2]]).id)],
  ['grindjisee', area(centroid(grR), nearRing(grR, 60, FIVE))],
  ['gruensee', area(centroid(gnR), nearRing(gnR, 60, FIVE))],
  ['findeln', area(ptOf(findeln), near(ptOf(findeln), 200))],
  ['zermattN', fixed(bahnSorted[0])],
  ['church', fixed(nearestNode(churchP, bahnSet).id)],
  ['zermattS', fixed(bahnSorted[bahnSorted.length - 1])],
  ['kirchbruecke', fixed(kirchBr.nodes[Math.floor(kirchBr.nodes.length / 2)])],
  ['matterhornExpressValley', fixed(nearestNode(ptOf(mxValley)).id)],
  ['furi', area(ptOf(furi), near(ptOf(furi), 150))],
  ['schwarzsee', area(ptOf(schwarzseeHotel), near(ptOf(schwarzseeHotel), 150))],
  ['hirli', area(ptOf(hirliPeak), near(ptOf(hirliPeak), 300, HORN))],
  ['hut', fixed(nearestNode(ptOf(hut)).id)],
  ['summit', fixed(nearestNode([route.summit[0], route.summit[2]]).id)],
];
for (let i = 1; i < WP.length - 1; i++) {
  const w = WP[i][1];
  if (w.cands.length < 2) continue;
  const dp = dijkstra(WP[i - 1][1].id), dn = dijkstra(WP[i + 1][1].id);
  let best = w.id, bc = Infinity;
  for (const c of w.cands) {
    const n = nodes.get(c), cost = (dp.get(c) ?? Infinity) + (dn.get(c) ?? Infinity) + 0.5 * Math.hypot(n.x - w.target[0], n.z - w.target[1]);
    if (cost < bc) { bc = cost; best = c; }
  }
  w.id = best;
}
for (const [k, w] of WP) { const n = nodes.get(w.id); w.d = Math.hypot(n.x - w.target[0], n.z - w.target[1]); say(`waypoint ${k.padEnd(24)} node ${w.id} ${w.d.toFixed(1)} m from target (${w.cands.length} candidates)`); }

// route leg by leg
const legs = [], allBridges = [];
for (let i = 1; i < WP.length; i++) {
  const r = dijkstra(WP[i - 1][1].id, WP[i][1].id);
  legs.push(r);
  for (let k = 1; k < r.ids.length; k++) usedEdges.add(ek(r.ids[k - 1], r.ids[k]));
  for (const b of r.bridges) allBridges.push({ ...b, leg: `${WP[i - 1][0]}->${WP[i][0]}` });
}

// hut -> summit: OSM has the Hörnligrat as informal paths; fall back to the old trail if it needs long bridges
const OLD = route.trail.points, OLD_BASE = route.trail.stopIndex[2], OLD_SUM = route.trail.stopIndex[4];
const lastLeg = legs[legs.length - 1];
const lastBridge = Math.max(0, ...lastLeg.bridges.map((b) => b.len));
let summitFromOld = false;
if (lastBridge > 100) {
  summitFromOld = true;
  say(`hut->summit needs a ${lastBridge.toFixed(0)} m bridge: using route.json trail ${OLD_BASE}..${OLD_SUM} instead`);
}

// assemble [x,z] polyline + vertex indices of the marks
const marksIdx = { [WP[0][0]]: 0 };
let poly = [];
legs.forEach((leg, li) => {
  const isLast = li === legs.length - 1;
  let pts;
  if (isLast && summitFromOld) pts = [[nodes.get(leg.ids[0]).x, nodes.get(leg.ids[0]).z], ...OLD.slice(OLD_BASE, OLD_SUM + 1).map((p) => [p[0], p[2]])];
  else pts = leg.ids.map((id) => [nodes.get(id).x, nodes.get(id).z]);
  poly = poly.concat(poly.length ? pts.slice(1) : pts);
  marksIdx[WP[li + 1][0]] = poly.length - 1;
});
// the trail starts exactly at the old trail's point 0 (by the camera) and ends exactly on the summit
poly.unshift([T0[0], T0[2]]); for (const k in marksIdx) marksIdx[k]++; marksIdx.stellisee = 0;
if (d2(poly[poly.length - 1], [route.summit[0], route.summit[2]]) > 0.5) { poly.push([route.summit[0], route.summit[2]]); marksIdx.summit = poly.length - 1; }

// remove immediate back-tracks (A -> B -> A) created where consecutive legs share a stretch
for (let changed = true; changed;) {
  changed = false;
  for (let i = 1; i < poly.length - 1; i++) {
    if (d2(poly[i - 1], poly[i + 1]) < 0.01 && !Object.values(marksIdx).includes(i)) {
      poly.splice(i, 2);
      for (const k in marksIdx) if (marksIdx[k] > i) marksIdx[k] -= 2;
      changed = true; break;
    }
  }
}

// simplify gently (0.3 m) per section, then densify: 8 m in general, 4 m from Schwarzsee to the summit
const markOrder = WP.map((w) => w[0]);
const trailXZ = [], trailMarkVtx = {};
for (let m = 1; m < markOrder.length; m++) {
  const a = marksIdx[markOrder[m - 1]], b = marksIdx[markOrder[m]];
  const step = m >= markOrder.indexOf('schwarzsee') + 1 ? 4 : 8;
  let seg = densify(simplify(poly.slice(a, b + 1), 0.3), step);
  if (trailXZ.length) seg = seg.slice(1); else trailMarkVtx[markOrder[0]] = 0;
  trailXZ.push(...seg);
  trailMarkVtx[markOrder[m]] = trailXZ.length - 1;
}
const trail = trailXZ.map(([x, z]) => P3(x, z));
trail[trail.length - 1] = [r1(route.summit[0]), r1(heightAt(route.summit[0], route.summit[2])), r1(route.summit[2])];
const arc = [0];
for (let i = 1; i < trail.length; i++) arc.push(arc[i - 1] + Math.hypot(trail[i][0] - trail[i - 1][0], trail[i][1] - trail[i - 1][1], trail[i][2] - trail[i - 1][2]));
const trailMarks = {};
for (const k of markOrder) trailMarks[k] = r1(arc[trailMarkVtx[k]]);
const trailSet = trailXZ;

// ------------------------------------------------------------------------------------------------ corridor helper
const CORR_CELL = 100, corrGrid = new Map();
for (let i = 0; i < trailXZ.length; i += 2) { const p = trailXZ[i], k = Math.floor(p[0] / CORR_CELL) + ',' + Math.floor(p[1] / CORR_CELL); if (!corrGrid.has(k)) corrGrid.set(k, []); corrGrid.get(k).push(p); }
function distToTrail(p, maxR = 500) {
  const r = Math.ceil(maxR / CORR_CELL), cx = Math.floor(p[0] / CORR_CELL), cz = Math.floor(p[1] / CORR_CELL);
  let best = Infinity;
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) for (const q of corrGrid.get(cx + dx + ',' + (cz + dz)) ?? []) best = Math.min(best, d2(p, q));
  return best;
}

// ------------------------------------------------------------------------------------------------ buildings
const AREAS = [
  { name: 'Zermatt', test: (p) => p[0] > 1950 && p[0] < 3800 && p[1] > -4400 && p[1] < -1800 && heightAt(...p) + LAKE < 1800 },
  { name: 'Findeln', c: [1300, -2250], r: 450 },
  { name: 'Furi', c: ptOf(furi), r: 350 },
  { name: 'Schwarzsee', c: ptOf(schwarzseeHotel), r: 320 },
  { name: 'Hörnlihütte', c: ptOf(hut), r: 150 },
];
const inArea = (p) => AREAS.find((a) => (a.test ? a.test(p) : d2(p, a.c) < a.r))?.name ?? (distToTrail(p, 150) < 120 ? 'trail corridor' : null);

const poiNodes = byTag((t, e) => e.type === 'node' && t.name && (t.tourism || t.amenity)).map((e) => ({ p: ptOf(e), t: e.tags }));
function kindOf(t) {
  const b = t.building;
  if (b === 'church' || (t.amenity === 'place_of_worship' && b === 'yes' && /kirche|church/i.test(t.name ?? ''))) return 'church';
  if (b === 'chapel' || t.amenity === 'place_of_worship') return 'chapel';
  if (b === 'train_station' || b === 'transportation' || t.aerialway === 'station' || t.railway === 'station') return 'station';
  if (t.tourism === 'alpine_hut' || b === 'hut' || b === 'cabin' || t.amenity === 'shelter') return 'hut';
  if (b === 'hotel' || t.tourism === 'hotel' || t.tourism === 'hostel') return 'hotel';
  if (['barn', 'farm_auxiliary', 'stable', 'shed', 'granary', 'sty', 'cowshed'].includes(b)) return 'barn';
  if (['yes', 'house', 'detached', 'residential', 'apartments', 'chalet', 'semidetached_house', 'terrace'].includes(b)) return 'chalet';
  return 'other';
}
const DEF_H = { chalet: 10, hotel: 14, church: 18, chapel: 7, station: 8, barn: 6, hut: 8, other: 6 };
const parseM = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

const buildings = [], bCount = {}, bArea = {};
for (const e of F) {
  if (!e.tags?.building || e.tags.building === 'roof' || e.type === 'node') continue;
  let rings;
  if (e.type === 'way') rings = [geomW(e)];
  else rings = joinRings(e.members.filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry.map((g) => ll2w(g.lat, g.lon))));
  for (let ring of rings) {
    if (ring.length < 4) continue;
    const c = centroid(ring), area = inArea(c);
    if (!area) continue;
    ring = simplify(ring, 0.5);
    if (d2(ring[0], ring[ring.length - 1]) > 0.01) ring.push(ring[0]);
    if (ring.length < 4) continue;
    const t = { ...e.tags };
    if (!t.name) { const poi = poiNodes.find((q) => pointInRing(q.p, ring)); if (poi) { t.name = poi.t.name; if (poi.t.tourism && !t.tourism) t.tourism = poi.t.tourism; } }
    // a few landmark fixes: OSM has them as generic buildings without height
    if (t.name === 'Hörnlihütte') { t['building:levels'] ??= '4'; t.height ??= '14'; } // Berghaus Matterhorn: four-storey stone hut
    if (t.name === 'Schwarzsee paradise' && t.amenity === 'restaurant') { t.tourism = 'hotel'; t['building:levels'] ??= '3'; t.name = 'Hotel Schwarzsee'; }
    if (t.building === 'chapel' && !t.name && d2(c, ptOf(schwarzseeHotel)) < 400) t.name = 'Kapelle Maria zum Schnee';
    const kind = kindOf(t);
    const levels = parseM(t['building:levels']);
    const roofH = parseM(t['roof:height']) ?? (parseM(t['roof:levels']) != null ? parseM(t['roof:levels']) * 2.5 : null);
    let h = parseM(t.height);
    if (h == null && levels != null) h = levels * 3 + (roofH ?? (kind === 'chalet' || kind === 'hotel' ? 3 : 1.5));
    if (h == null) h = DEF_H[kind];
    let y = Infinity; for (const p of ring) y = Math.min(y, heightAt(p[0], p[1]));
    const b = { p: ring.map((p) => [r1(p[0]), r1(p[1])]), y: r1(y), h: r1(h), kind };
    if (t['roof:shape']) b.roof = t['roof:shape'];
    if (t.name) b.name = t.name;
    if (levels != null) b.levels = levels;
    buildings.push(b);
    bCount[kind] = (bCount[kind] ?? 0) + 1; bArea[area] = (bArea[area] ?? 0) + 1;
  }
}

// ------------------------------------------------------------------------------------------------ lifts
const LIFT = new Set(['gondola', 'cable_car', 'chair_lift', 'mixed_lift', 'drag_lift', 't-bar', 'j-bar', 'platter', 'rope_tow', 'funicular']);
const stationById = new Map(byTag((t, e) => e.type === 'node' && t.aerialway === 'station').map((e) => [e.id, e]));
const railStations = byTag((t, e) => e.type === 'node' && t.railway === 'station' && t.name);
const lifts = [], liftCount = {};
for (const e of F) {
  if (e.type !== 'way' || !e.tags) continue;
  const type = e.tags.aerialway ?? (e.tags.railway === 'funicular' ? 'funicular' : null);
  if (!type || !LIFT.has(type)) continue;
  const g = geomW(e);
  const stations = [];
  e.nodes.forEach((id, i) => {
    const s = stationById.get(id);
    if (s || i === 0 || i === e.nodes.length - 1) {
      // end points that are not tagged as station nodes: name them after the nearest station node within 60 m
      let name = s?.tags.name;
      if (!name) { let bd = 150; for (const st of [...stationById.values(), ...railStations]) { const d = d2(ptOf(st), g[i]); if (d < bd && st.tags.name) { bd = d; name = st.tags.name; } } }
      const [x, y, z] = P3(...g[i]);
      const prev = stations[stations.length - 1];
      if (prev && prev.name === (name ?? null) && Math.hypot(prev.x - x, prev.z - z) < 40) return; // one station, two nodes
      stations.push({ name: name ?? null, x, y, z });
    }
  });
  const L = { name: e.tags.name ?? null, type, line: g.map((p) => P3(...p)), stations };
  if (e.tags.tunnel === 'yes' || e.tags.tunnel === 'building_passage' || (parseM(e.tags.layer) ?? 0) < 0) L.tunnel = true;
  if (e.tags.ref) L.ref = e.tags.ref;
  // the Leisee shuttle is two parallel tracks of the same tiny funicular: keep one
  if (lifts.some((o) => o.name && o.name === L.name && o.type === 'funicular' && L.type === 'funicular')) continue;
  lifts.push(L);
  liftCount[type] = (liftCount[type] ?? 0) + 1;
}

// ------------------------------------------------------------------------------------------------ rail
const rail = [];
{
  const RW = new Set(['rail', 'narrow_gauge', 'light_rail', 'tram']);
  const segs = F.filter((e) => e.type === 'way' && RW.has(e.tags?.railway) && e.tags.railway !== 'funicular').map((e) => {
    const g = geomW(e), c = centroid(g);
    const line = e.tags.railway === 'tram' ? 'Riffelalptram' : c[0] < 3150 && !(c[0] > 3000 && c[1] > -2800 && c[1] < -2700 && false) ? 'Gornergratbahn (GGB)' : 'Matterhorn Gotthard Bahn (MGB)';
    return { id: e.id, nodes: e.nodes, g, line, tunnel: e.tags.tunnel === 'yes', bridge: e.tags.bridge === 'yes', service: e.tags.service ?? null };
  });
  // the GGB leaves its station westwards over the Vispa; MGB tracks run north from Zermatt station (x > ~3150)
  // merge consecutive ways (same line/tunnel/service) that meet end-to-end at a node used by exactly two of them
  const endCount = new Map();
  for (const s of segs) for (const id of [s.nodes[0], s.nodes[s.nodes.length - 1]]) endCount.set(id, (endCount.get(id) ?? 0) + 1);
  const used = new Set();
  const same = (a, b) => a.line === b.line && a.tunnel === b.tunnel && a.service === b.service;
  for (const s of segs) {
    if (used.has(s.id)) continue;
    used.add(s.id);
    let ids = s.nodes.slice(), g = s.g.slice();
    for (let grow = true; grow;) {
      grow = false;
      for (const o of segs) {
        if (used.has(o.id) || !same(s, o)) continue;
        const h = ids[0], t = ids[ids.length - 1], oh = o.nodes[0], ot = o.nodes[o.nodes.length - 1];
        if (t === oh && endCount.get(t) === 2) { ids = ids.concat(o.nodes.slice(1)); g = g.concat(o.g.slice(1)); }
        else if (t === ot && endCount.get(t) === 2) { ids = ids.concat(o.nodes.slice(0, -1).reverse()); g = g.concat(o.g.slice(0, -1).reverse()); }
        else if (h === ot && endCount.get(h) === 2) { ids = o.nodes.slice(0, -1).concat(ids); g = o.g.slice(0, -1).concat(g); }
        else if (h === oh && endCount.get(h) === 2) { ids = o.nodes.slice(1).reverse().concat(ids); g = o.g.slice(1).reverse().concat(g); }
        else continue;
        used.add(o.id); grow = true;
      }
    }
    const R = { name: s.line, line: densify(simplify(g, 1), 25).map((p) => P3(...p)) };
    if (s.tunnel) R.tunnel = true;
    if (s.service) R.service = s.service;
    rail.push(R);
  }
}

// ------------------------------------------------------------------------------------------------ water
const water = { rivers: [], lakes: [] };
{
  const vispa = F.filter((e) => e.type === 'way' && e.tags?.waterway === 'river' && e.tags.name === 'Matter Vispa');
  for (const line of joinRings(vispa.map(geomW))) water.rivers.push({ name: 'Matter Vispa', line: densify(simplify(line, 1.5), 20).map((p) => P3(...p)) });
  for (const name of ['Stellisee', 'Grindjisee', 'Grünsee', 'Mosjesee', 'Leisee', 'Schwarzsee']) {
    const ring = simplify(lakeRing(name), 0.5), c = centroid(ring);
    const level = name === 'Stellisee' ? 0 : heightAt(...c); // the DEM is flat on the water; the Stellisee surface is y = 0 by definition
    water.lakes.push({ name, y: r1(level), p: ring.map((p) => [r1(p[0]), r1(p[1])]) });
  }
}

// ------------------------------------------------------------------------------------------------ POIs
const pois = [];
const addPoi = (name, kind, p, extra = {}) => { const [x, y, z] = P3(...p); pois.push({ name, kind, x, y, z, ...extra }); };
addPoi('Kirche St. Mauritius', 'church', churchP);
addPoi('Kirchbrücke', 'bridge', centroid(kirchBr.nodes.map((id) => [nodes.get(id).x, nodes.get(id).z])));
addPoi('Bergsteigerfriedhof (mountaineers\' cemetery)', 'cemetery', ptOf(one((t) => t.name === 'Bergsteigerfriedhof', 'cemetery')));
{
  const hd = hways.filter((w) => w.tags.name === 'Hinterdorfstrasse').flatMap((w) => w.nodes).map((id) => [nodes.get(id).x, nodes.get(id).z]);
  addPoi('Hinterdorf (old granaries / Mazots)', 'quarter', hd[Math.floor(hd.length / 2)], { note: 'midpoint of Hinterdorfstrasse; no Hinterdorf feature in OSM' });
}
addPoi('Zermatt (MGB station)', 'station', stationP);
addPoi('Zermatt GGB (Gornergratbahn station)', 'station', ptOf(one((t) => t.name === 'Bahnhof Zermatt Gornergratbahn', 'GGB station')));
addPoi('Gornergrat station', 'station', ptOf(one((t) => t.railway === 'station' && t.name === 'Gornergrat', 'Gornergrat station')));
addPoi('Matterhorn Express Zermatt (valley station)', 'lift_station', ptOf(mxValley));
for (const nm of ['Furi', 'Schwarzsee', 'Trockener Steg']) {
  const st = [...stationById.values()].filter((s) => s.tags.name === nm);
  if (st.length) addPoi(`Matterhorn Express ${nm}`, 'lift_station', centroid(st.map(ptOf)));
}
const ssChapel = F.find((e) => e.type === 'way' && e.tags?.building === 'chapel' && d2(ptOf(e), ptOf(schwarzseeHotel)) < 400);
if (ssChapel) addPoi('Kapelle Maria zum Schnee (Schwarzsee chapel)', 'chapel', ptOf(ssChapel), { note: 'unnamed building=chapel at Schwarzsee in OSM' });
addPoi('Hotel Schwarzsee', 'hotel', ptOf(one((t) => t.name === 'Schwarzsee paradise' && t.amenity === 'restaurant', 'Schwarzsee hotel')), { note: 'OSM: "Schwarzsee paradise" restaurant building' });
addPoi('Hörnlihütte', 'hut', ptOf(hut), { ele: 3260 });
addPoi('Solvayhütte', 'hut', ptOf(one((t) => t.name === 'Solvayhütte', 'Solvay')), { ele: 4003 });
{
  const pads = F.filter((e) => e.tags?.aeroway === 'helipad' && e.type === 'way' && d2(ptOf(e), stationP) < 1000).map(ptOf);
  if (pads.length) addPoi('Air Zermatt heliport', 'heliport', centroid(pads));
}
addPoi('Hörnlihütte helipad', 'helipad', ptOf(one((t) => t.aeroway === 'helipad' && t.name === 'Hörnlihütte', 'hut helipad')));
for (const e of F) {
  if (e.type !== 'node' || !e.tags?.name) continue;
  const t = e.tags;
  if (!(t.natural === 'peak' || t.tourism === 'viewpoint')) continue;
  if (pois.some((q) => q.name === t.name)) continue;
  const p = ptOf(e);
  if (distToTrail(p, 1000) > 1000) continue;
  addPoi(t.name, t.natural === 'peak' ? 'peak' : 'viewpoint', p, t.ele ? { ele: parseM(t.ele) } : {});
}

// ------------------------------------------------------------------------------------------------ other paths in the corridor
const paths = [];
{
  const trailWays = new Set();
  const onTrail = new Set(legs.flatMap((l) => l.ids));
  for (const w of hways) if (w.nodes.every((id) => onTrail.has(id))) trailWays.add(w.id);
  for (const w of hways) {
    if (!WALK[w.tags.highway] || trailWays.has(w.id)) continue;
    let run = [];
    const flush = () => { if (run.length > 1) { const s = simplify(run, 3); if (s.length > 1) paths.push(s.map((p) => P3(...p))); } run = []; };
    for (const id of w.nodes) {
      const n = nodes.get(id), p = [n.x, n.z];
      if (distToTrail(p, 400) <= 400) run.push(p); else flush();
    }
    flush();
  }
}

// ------------------------------------------------------------------------------------------------ write
const out = {
  meta: {
    source: '© OpenStreetMap contributors, ODbL',
    licence: 'ODbL 1.0 — https://www.openstreetmap.org/copyright',
    queried: osmDate,
    generated: new Date().toISOString().slice(0, 10),
    bboxWGS84: BBOX,
    frame: 'world metres of route.json georef (x,z horizontal, y up, lake surface y=0); 0.1 m precision',
    trailFrom: summitFromOld ? 'OSM network; hut->summit from route.json trail' : 'OSM network (incl. informal Hörnligrat paths to the summit)',
    gapBridges: allBridges.map((b) => ({ leg: b.leg, len: r1(b.len), a: P3(nodes.get(b.a).x, nodes.get(b.a).z), b: P3(nodes.get(b.b).x, nodes.get(b.b).z) })),
    counts: { trail: trail.length, buildings: buildings.length, lifts: lifts.length, rail: rail.length, pois: pois.length, paths: paths.length },
  },
  trail, trailMarks, buildings, lifts, rail, water, pois, paths,
};
fs.writeFileSync(OUT, JSON.stringify(out));
const size = fs.statSync(OUT).size;

// ------------------------------------------------------------------------------------------------ report
say(`\ntrail: ${trail.length} points, ${(arc[arc.length - 1] / 1000).toFixed(2)} km (3D)`);
say('trailMarks (m):'); for (const k of markOrder) say(`  ${k.padEnd(24)} ${trailMarks[k].toFixed(0).padStart(6)}   abs ${(trail[trailMarkVtx[k]][1] + LAKE).toFixed(0)} m`);
say(`gap bridges used: ${allBridges.length ? allBridges.map((b) => `${b.leg} ${b.len.toFixed(1)} m`).join('; ') : 'none'}`);
// deviation from the old route.json trail, per section of the new one
const oldXZ = OLD.map((p) => [p[0], p[2]]);
say('deviation of new trail from route.json trail (horizontal, m):');
for (let m = 1; m < markOrder.length; m++) {
  const a = trailMarkVtx[markOrder[m - 1]], b = trailMarkVtx[markOrder[m]];
  let mx = 0, sum = 0, n = 0;
  for (let i = a; i <= b; i++) { const d = distToPolyline(trailXZ[i], oldXZ); mx = Math.max(mx, d); sum += d; n++; }
  say(`  ${(markOrder[m - 1] + ' -> ' + markOrder[m]).padEnd(40)} max ${mx.toFixed(0).padStart(5)}  mean ${(sum / n).toFixed(0).padStart(5)}`);
}
say(`buildings: ${buildings.length}  by kind ${JSON.stringify(bCount)}  by area ${JSON.stringify(bArea)}`);
say(`lifts: ${lifts.length} ${JSON.stringify(liftCount)}; rail polylines: ${rail.length}; pois: ${pois.length}; paths: ${paths.length}`);
const KNOWN = {
  'Kirche St. Mauritius': 1610, 'Zermatt (MGB station)': 1605, 'Matterhorn Express Zermatt (valley station)': 1620, 'Matterhorn Express Furi': 1864,
  'Matterhorn Express Schwarzsee': 2583, 'Hotel Schwarzsee': 2583, 'Hörnlihütte': 3260, 'Solvayhütte': 4003,
  'Gornergrat station': 3089, 'Hirli': 2890, 'Matterhorn': 4478,
};
say('verification (world x, z, terrain y, abs = y + 2537.8, known, diff):');
for (const p of pois) {
  const k = KNOWN[p.name] ?? p.ele;
  const abs = p.y + LAKE, flag = k != null && Math.abs(abs - k) > 25 ? '  <-- >25 m' : '';
  say(`  ${p.name.padEnd(46)} (${p.x.toFixed(0)}, ${p.z.toFixed(0)})  y ${p.y.toFixed(1).padStart(7)}  abs ${abs.toFixed(0)}${k != null ? `  known ${k}  diff ${(abs - k).toFixed(0)}` : ''}${flag}`);
}
const LAKES = { Stellisee: 2537.8, Grindjisee: 2334, 'Grünsee': 2300, Mosjesee: 2140, Leisee: 2232, Schwarzsee: 2552 };
for (const l of water.lakes) { const abs = l.y + LAKE, k = LAKES[l.name]; say(`  lake ${l.name.padEnd(41)} level y ${l.y}  abs ${abs.toFixed(0)}  known ${k}  diff ${(abs - k).toFixed(0)}${Math.abs(abs - k) > 25 ? '  <-- >25 m' : ''}`); }
say(`summit check: heightAt(summit) = ${heightAt(route.summit[0], route.summit[2]).toFixed(1)} (route.json ${route.summit[1]}); Stellisee camera ${heightAt(0, 0).toFixed(2)}`);
const [sE, sN] = world2lv(route.summit[0], route.summit[2]);
say(`georef check: summit world -> LV95 ${sE.toFixed(1)} / ${sN.toFixed(1)} (expect ~2617045 / 1091675)`);
say(`wrote ${path.relative(ROOT, OUT)}: ${(size / 1e6).toFixed(2)} MB`);
fs.writeFileSync(NOTES_DATA, log.join('\n') + '\n');

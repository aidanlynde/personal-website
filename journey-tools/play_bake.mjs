// Bakes Explore mode's rideable terrain (public/journey/play/) from swisstopo swissALTI3D 2 m tiles.
//   node journey-tools/play_bake.mjs            # from the repo root; downloads ~150 tiles on the first run
// See journey-tools/PLAY_TERRAIN.md for the format and how the runtime (src/game/terrain/) uses it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { fromFile } from 'geotiff';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/journey/play');
const CACHE = path.join(ROOT, 'journey-tools/cache/swissalti3d_2m');
const CSV = path.join(ROOT, 'journey-handoff/data/swisstopo/full_area_swissalti3d_0.5m.csv');
const JOURNEY = path.join(ROOT, 'public/journey');

// The play area in world metres: 17 x 30 chunks of 512 m on a 4 m grid, x -4200..4504, z -14100..1260
const PLAY = { minX: -4200, minZ: -14100, cols: 17, rows: 30, chunk: 512, cell: 4 };
const N = PLAY.chunk / PLAY.cell;        // cells per chunk side (128; 129 samples with shared edges)
const MARGIN = 64;                       // real data past the area's edge (normals at the edge, the apron)
const EDGE = 200;                        // metres over which the heights blend into the far tile at the area's edge
const FEATHER = 150;                     // ... and next to missing data (Italy keeps the far tile)
const PACK = { offset: 1800, scale: 16 }; // the same 16 bit packing as h_*.png: h = (R*256+G)/16 - 1800
const MASK_STEP = 2;                     // mask samples every 2 cells (8 m): 65 x 65 per chunk
const COARSE = 4;                        // the whole-area tile: heights every 4 cells (16 m) ...
const COARSE_MASK = 8;                   // ... masks every 8 cells (32 m)
const SHADOW_D = 6000, AO_R = [4, 400];

const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`, ...a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const route = JSON.parse(fs.readFileSync(path.join(JOURNEY, 'route.json'), 'utf8'));
const G = route.georef;
const YAW = (G.yawDeg_from_north * Math.PI) / 180, CY = Math.cos(YAW), SY = Math.sin(YAW);
const toE = (x, z) => G.C0_E + x * CY - z * SY;
const toN = (x, z) => G.C0_N - x * SY - z * CY;
const SUN = (() => { const s = route.sunDir, l = Math.hypot(...s); return s.map((v) => v / l); })();
const RECT = { minX: PLAY.minX, minZ: PLAY.minZ, maxX: PLAY.minX + PLAY.cols * PLAY.chunk, maxZ: PLAY.minZ + PLAY.rows * PLAY.chunk };

// ---------------------------------------------------------------- swissALTI3D tiles
function tilesFor(margin) {
  const years = new Map();
  for (const l of fs.readFileSync(CSV, 'utf8').split('\n')) {
    const m = l.match(/swissalti3d_(\d{4})_(\d{4})-(\d{4})\//);
    if (m) years.set(`${m[2]}-${m[3]}`, m[1]);
  }
  const need = new Set();
  for (let x = RECT.minX - margin; x <= RECT.maxX + margin; x += 25)
    for (let z = RECT.minZ - margin; z <= RECT.maxZ + margin; z += 25) need.add(`${Math.floor(toE(x, z) / 1000)}-${Math.floor(toN(x, z) / 1000)}`);
  return [...need].sort().map((k) => ({ key: k, e: +k.split('-')[0], n: +k.split('-')[1], year: years.get(k) ?? null }));
}
const tileFile = (t) => path.join(CACHE, `swissalti3d_${t.year}_${t.key}_2_2056_5728.tif`);

async function download(tiles) {
  fs.mkdirSync(CACHE, { recursive: true });
  const todo = tiles.filter((t) => t.year && !fs.existsSync(tileFile(t)));
  log(`swissALTI3D 2 m: ${tiles.filter((t) => t.year).length} tiles (${todo.length} to download), ${tiles.filter((t) => !t.year).length} without data`);
  let next = 0, done = 0;
  const worker = async () => {
    while (next < todo.length) {
      const t = todo[next++], name = `swissalti3d_${t.year}_${t.key}`;
      const url = `https://data.geo.admin.ch/ch.swisstopo.swissalti3d/${name}/${name}_2_2056_5728.tif`;
      for (let attempt = 0; ; attempt++) {
        try {
          const r = await fetch(url);
          if (!r.ok) throw new Error(String(r.status));
          fs.writeFileSync(tileFile(t) + '.part', Buffer.from(await r.arrayBuffer()));
          fs.renameSync(tileFile(t) + '.part', tileFile(t));
          break;
        } catch (e) {
          if (attempt >= 3) { log(`  failed ${url}: ${e.message}`); break; }
          await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
        }
      }
      if (++done % 25 === 0) log(`  ${done}/${todo.length}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

/** All tiles in one LV95 grid at 2 m (NaN where there is no data); pixel (c, r) is centred at E0 + 1 + 2c, N1 - 1 - 2r. */
async function mosaic(tiles) {
  const have = tiles.filter((t) => t.year && fs.existsSync(tileFile(t)));
  const e0 = Math.min(...have.map((t) => t.e)), e1 = Math.max(...have.map((t) => t.e)) + 1;
  const n0 = Math.min(...have.map((t) => t.n)), n1 = Math.max(...have.map((t) => t.n)) + 1;
  const W = (e1 - e0) * 500, H = (n1 - n0) * 500;
  const A = new Float32Array(W * H).fill(NaN);
  for (const t of have) {
    const im = await (await fromFile(tileFile(t))).getImage();
    const [ox, oy] = im.getOrigin(), [rx, ry] = im.getResolution();
    if (im.getWidth() !== 500 || rx !== 2 || ry !== -2 || ox !== t.e * 1000 || oy !== (t.n + 1) * 1000) throw new Error(`unexpected tile ${t.key}`);
    const nodata = im.getGDALNoData() ?? -9999;
    const [r] = await im.readRasters();
    const c0 = (t.e - e0) * 500, r0 = (n1 - t.n - 1) * 500;
    for (let j = 0; j < 500; j++) for (let i = 0; i < 500; i++) {
      const v = r[j * 500 + i];
      if (v > nodata + 1 && v > -100) A[(r0 + j) * W + c0 + i] = v;
    }
  }
  log(`mosaic ${W} x ${H} from ${have.length} tiles`);
  const E0 = e0 * 1000 + 1, N1 = n1 * 1000 - 1;
  return (E, Nn) => {
    const fc = (E - E0) / 2, fr = (N1 - Nn) / 2;
    const i = Math.floor(fc), j = Math.floor(fr);
    if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return NaN;
    const u = fc - i, v = fr - j, k = j * W + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + W] * (1 - u) + A[k + W + 1] * u) * v;
  };
}

// ---------------------------------------------------------------- the existing far tile (fallback and casters)
async function rawRGB(file) {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height, ch: info.channels };
}
/** Bilinear lookup with the runtime's sampleTile semantics (texel centres, clamped). */
function tileSampler(F, w, h, rect) {
  const sx = (rect.maxX - rect.minX) / w, sz = (rect.maxZ - rect.minZ) / h;
  const at = (x, z) => {
    const fx = clamp((x - rect.minX) / sx - 0.5, 0, w - 1), fz = clamp((z - rect.minZ) / sz - 0.5, 0, h - 1);
    const i = Math.min(w - 2, Math.floor(fx)), j = Math.min(h - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * w + i;
    return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + w] * (1 - u) + F[k + w + 1] * u) * v;
  };
  at.inside = (x, z) => x > rect.minX && x < rect.maxX && z > rect.minZ && z < rect.maxZ;
  return at;
}

// ---------------------------------------------------------------- forest
/** Forest polygons from game.json (OSM land cover) if it has been baked, rasterised onto a grid; else null. */
function forestFromGame(X0, Z0, step, nx, nz) {
  const f = path.join(JOURNEY, 'game.json');
  if (!fs.existsSync(f)) return null;
  const areas = (JSON.parse(fs.readFileSync(f, 'utf8')).areas ?? []).filter((a) => a.kind === 'forest' && a.ring?.length > 2);
  if (!areas.length) return null;
  const M = new Uint8Array(nx * nz);
  for (const { ring } of areas) {
    let zmin = Infinity, zmax = -Infinity;
    for (const p of ring) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
    for (let j = Math.max(0, Math.ceil((zmin - Z0) / step)); j <= Math.min(nz - 1, Math.floor((zmax - Z0) / step)); j++) {
      const z = Z0 + j * step, xs = [];
      for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
        const [xa, za] = ring[a], [xb, zb] = ring[b];
        if ((za > z) !== (zb > z)) xs.push(xa + ((z - za) / (zb - za)) * (xb - xa));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let i = Math.max(0, Math.ceil((xs[k] - X0) / step)); i <= Math.min(nx - 1, Math.floor((xs[k + 1] - X0) / step)); i++) M[j * nx + i] ^= 1;
    }
  }
  log(`forest: ${areas.length} OSM polygons from game.json`);
  return M;
}

// ---------------------------------------------------------------- output
async function savePng(file, w, h, rgb) {
  await sharp(Buffer.from(rgb.buffer, rgb.byteOffset, rgb.byteLength), { raw: { width: w, height: h, channels: 3 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true }).toFile(file);
  return fs.statSync(file).size;
}
function packHeights(w, h, get) {
  const rgb = new Uint8Array(w * h * 3);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const e = Math.round((get(i, j) + PACK.offset) * PACK.scale);
    if (e < 0 || e > 65535) throw new Error(`height out of packing range: ${get(i, j)}`);
    const k = (j * w + i) * 3;
    rgb[k] = e >> 8; rgb[k + 1] = e & 255;
  }
  return rgb;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const tiles = tilesFor(MARGIN);
  await download(tiles);
  const swiss = await mosaic(tiles);

  const far = await rawRGB(path.join(JOURNEY, 'h_far.png'));
  const fp = route.tilePacking?.far ?? route.heightPacking;
  const FH = new Float32Array(far.w * far.h);
  for (let k = 0; k < FH.length; k++) FH[k] = (far.data[k * far.ch] * 256 + far.data[k * far.ch + 1]) / fp.scale - fp.offset;
  const farAt = tileSampler(FH, far.w, far.h, route.tiles.far);
  const fm = await rawRGB(path.join(JOURNEY, 'm_far.png'));
  const FF = new Float32Array(fm.w * fm.h);
  for (let k = 0; k < FF.length; k++) FF[k] = fm.data[k * fm.ch + 2] / 255;
  const farForest = tileSampler(FF, fm.w, fm.h, route.tiles.far);

  // 1. heights on the 4 m grid over the area plus a margin: the 2 m data box-filtered to 4 m (rotated grid, so four
  //    bilinear taps 1 m either side), blended into the far tile at the area's edge and next to missing data
  const C = PLAY.cell, X0 = RECT.minX - MARGIN, Z0 = RECT.minZ - MARGIN;
  const NX = (RECT.maxX - RECT.minX + 2 * MARGIN) / C + 1, NZ = (RECT.maxZ - RECT.minZ + 2 * MARGIN) / C + 1;
  const real = new Float32Array(NX * NZ), farH = new Float32Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i * C, z = Z0 + j * C, k = j * NX + i;
    let s = 0;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s += swiss(toE(x + dx, z + dz), toN(x + dx, z + dz));
    real[k] = s / 4 - route.lakeAbs;      // swissALTI3D is metres above sea level; the world has the lake at 0
    farH[k] = farAt(x, z);
  }
  log(`resampled ${NX} x ${NZ} nodes`);
  // distance (m) to the nearest node without data: a two-pass chamfer transform
  const dist = new Float32Array(NX * NZ);
  for (let k = 0; k < dist.length; k++) dist[k] = Number.isNaN(real[k]) ? 0 : 1e9;
  const D = C, DD = C * Math.SQRT2;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i; let d = dist[k];
    if (i > 0) d = Math.min(d, dist[k - 1] + D);
    if (j > 0) { d = Math.min(d, dist[k - NX] + D); if (i > 0) d = Math.min(d, dist[k - NX - 1] + DD); if (i < NX - 1) d = Math.min(d, dist[k - NX + 1] + DD); }
    dist[k] = d;
  }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) {
    const k = j * NX + i; let d = dist[k];
    if (i < NX - 1) d = Math.min(d, dist[k + 1] + D);
    if (j < NZ - 1) { d = Math.min(d, dist[k + NX] + D); if (i < NX - 1) d = Math.min(d, dist[k + NX + 1] + DD); if (i > 0) d = Math.min(d, dist[k + NX - 1] + DD); }
    dist[k] = d;
  }
  const Hout = new Float32Array(NX * NZ), wgt = new Float32Array(NX * NZ);
  const diffs = [];
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = X0 + i * C, z = Z0 + j * C, k = j * NX + i;
    const ed = Math.min(x - RECT.minX, RECT.maxX - x, z - RECT.minZ, RECT.maxZ - z);
    const w = Number.isNaN(real[k]) ? 0 : sm(0, FEATHER, dist[k]) * sm(0, EDGE, ed);
    wgt[k] = w;
    Hout[k] = w > 0 ? farH[k] + (real[k] - farH[k]) * w : farH[k];
    if (ed >= 0) { lo = Math.min(lo, Hout[k]); hi = Math.max(hi, Hout[k]); }
    if (w > 0.99 && (i * 7 + j * 13) % 61 === 0) diffs.push(real[k] - farH[k]);
  }
  diffs.sort((a, b) => a - b);
  log(`heights ${lo.toFixed(1)}..${hi.toFixed(1)} m (local); swissALTI3D - far tile: median ${diffs[diffs.length >> 1].toFixed(2)} m, ` +
    `p5 ${diffs[(diffs.length * 0.05) | 0].toFixed(1)}, p95 ${diffs[(diffs.length * 0.95) | 0].toFixed(1)}`);

  // the surface for shadows and AO: the play heights inside the area, the far tile outside it
  const HS = (x, z) => {
    const fx = (x - X0) / C, fz = (z - Z0) / C;
    const i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return farAt.inside(x, z) ? farAt(x, z) : -500;
    const u = fx - i, v = fz - j, k = j * NX + i;
    return (Hout[k] * (1 - u) + Hout[k + 1] * u) * (1 - v) + (Hout[k + NX] * (1 - u) + Hout[k + NX + 1] * u) * v;
  };
  const node = (x, z) => Hout[Math.round((z - Z0) / C) * NX + Math.round((x - X0) / C)];

  // 2. masks every 8 m: R ambient occlusion, G sun visibility (cast shadow marched toward the sun), B forest
  const MS = C * MASK_STEP, MX = (RECT.maxX - RECT.minX) / MS + 1, MZ = (RECT.maxZ - RECT.minZ) / MS + 1;
  const AO = new Float32Array(MX * MZ), SH = new Float32Array(MX * MZ), FO = new Float32Array(MX * MZ);
  const ts = Array.from({ length: 72 }, (_, k) => 1.5 * Math.pow(SHADOW_D / 1.5, k / 71));
  const rs = Array.from({ length: 9 }, (_, k) => AO_R[0] * Math.pow(AO_R[1] / AO_R[0], k / 8));
  const dirs = Array.from({ length: 12 }, (_, k) => [Math.cos((2 * Math.PI * (k + 0.5)) / 12), Math.sin((2 * Math.PI * (k + 0.5)) / 12)]);
  const osmForest = forestFromGame(RECT.minX, RECT.minZ, MS, MX, MZ);
  for (let j = 0; j < MZ; j++) {
    for (let i = 0; i < MX; i++) {
      const x = RECT.minX + i * MS, z = RECT.minZ + j * MS, k = j * MX + i, Y = node(x, z);
      let lit = 1;
      const y0 = Y + 0.6;
      for (const t of ts) {
        const h = HS(x + SUN[0] * t, z + SUN[2] * t);
        lit = Math.min(lit, clamp((y0 + SUN[1] * t - h) / (0.035 * t + 0.5) + 0.5, 0, 1));
        if (lit <= 0) break;
      }
      let acc = 0;
      for (const [dx, dz] of dirs) {
        let best = 0;
        for (const r of rs) {
          const dh = HS(x + dx * r, z + dz * r) - Y;
          best = Math.max(best, dh / Math.hypot(dh, r));
        }
        acc += best;
      }
      SH[k] = lit; AO[k] = clamp(1 - (acc / dirs.length) * 1.4, 0, 1);
      // OSM forest where game.json has it, eased into the far tile's forest at the area's edge so the two meet
      const ff = farForest(x, z), ed = Math.min(x - RECT.minX, RECT.maxX - x, z - RECT.minZ, RECT.maxZ - z);
      FO[k] = osmForest ? ff + (osmForest[k] - ff) * sm(0, EDGE, ed) : ff;
    }
    if (j % 300 === 0) log(`  masks row ${j}/${MZ}`);
  }
  log('masks done');

  // 3. chunks: 131 x 131 heights (129 + a one-sample apron, so normals match across chunk edges) and 65 x 65 masks.
  //    Chunks with no swissALTI3D data at all (Italy) are left out: the far tile stays there.
  for (const f of fs.readdirSync(OUT)) if (/^[hm]_\d+_\d+\.png$/.test(f)) fs.unlinkSync(path.join(OUT, f));
  const HN = N + 3, MN = N / MASK_STEP + 1, m0 = MARGIN / C;
  const exists = [];
  let bytesH = 0, bytesM = 0, count = 0;
  for (let cz = 0; cz < PLAY.rows; cz++) {
    let row = '';
    for (let cx = 0; cx < PLAY.cols; cx++) {
      const i0 = m0 + cx * N, j0 = m0 + cz * N;
      let any = false;
      for (let j = 0; j <= N && !any; j++) for (let i = 0; i <= N; i++) if (wgt[(j0 + j) * NX + i0 + i] > 0.001) { any = true; break; }
      row += any ? '1' : '0';
      if (!any) continue;
      bytesH += await savePng(path.join(OUT, `h_${cx}_${cz}.png`), HN, HN, packHeights(HN, HN, (i, j) => Hout[(j0 + j - 1) * NX + i0 + i - 1]));
      const mrgb = new Uint8Array(MN * MN * 3), mi0 = cx * (MN - 1), mj0 = cz * (MN - 1);
      for (let j = 0; j < MN; j++) for (let i = 0; i < MN; i++) {
        const k = (mj0 + j) * MX + mi0 + i, o = (j * MN + i) * 3;
        mrgb[o] = Math.round(AO[k] * 255); mrgb[o + 1] = Math.round(SH[k] * 255); mrgb[o + 2] = Math.round(FO[k] * 255);
      }
      bytesM += await savePng(path.join(OUT, `m_${cx}_${cz}.png`), MN, MN, mrgb);
      count++;
    }
    exists.push(row);
  }
  log(`${count} chunks: heights ${(bytesH / 1e6).toFixed(2)} MB (${(bytesH / count / 1e3).toFixed(1)} KB each), masks ${(bytesM / 1e6).toFixed(2)} MB (${(bytesM / count / 1e3).toFixed(1)} KB each)`);

  // 4. the whole area, coarse: heights every 16 m (tent-filtered from the 4 m grid), masks every 32 m
  const CW = (RECT.maxX - RECT.minX) / (C * COARSE) + 1, CH = (RECT.maxZ - RECT.minZ) / (C * COARSE) + 1;
  // a triangle filter as wide as the coarse spacing, so the 16 m mesh is not aliased
  const tri = [1, 2, 3, 4, 3, 2, 1];
  const coarse = packHeights(CW, CH, (i, j) => {
    let s = 0, ws = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
      const w = tri[a + 3] * tri[b + 3], ii = m0 + i * COARSE + a, jj = m0 + j * COARSE + b;
      s += Hout[jj * NX + ii] * w; ws += w;
    }
    return s / ws;
  });
  const bytesCH = await savePng(path.join(OUT, 'h_coarse.png'), CW, CH, coarse);
  const CMs = COARSE_MASK / MASK_STEP, CMW = (MX - 1) / CMs + 1, CMH = (MZ - 1) / CMs + 1;
  const cm = new Uint8Array(CMW * CMH * 3);
  for (let j = 0; j < CMH; j++) for (let i = 0; i < CMW; i++) {
    const s = [0, 0, 0]; let ws = 0;
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
      const ii = clamp(i * CMs + a, 0, MX - 1), jj = clamp(j * CMs + b, 0, MZ - 1), k = jj * MX + ii, w = tri[a + 3] * tri[b + 3];
      s[0] += AO[k] * w; s[1] += SH[k] * w; s[2] += FO[k] * w; ws += w;
    }
    for (let c = 0; c < 3; c++) cm[(j * CMW + i) * 3 + c] = Math.round((s[c] / ws) * 255);
  }
  const bytesCM = await savePng(path.join(OUT, 'm_coarse.png'), CMW, CMH, cm);
  log(`coarse ${CW} x ${CH}: ${(bytesCH / 1e3).toFixed(0)} KB heights, ${CMW} x ${CMH}: ${(bytesCM / 1e3).toFixed(0)} KB masks`);

  const index = {
    note: 'Generated by journey-tools/play_bake.mjs from swissALTI3D 2 m (swisstopo, open data). World metres; see route.json georef.',
    rect: RECT, chunk: PLAY.chunk, cell: C, cols: PLAY.cols, rows: PLAY.rows,
    packing: PACK,
    // per chunk: h_<cx>_<cz>.png (n x n samples every `cell` m from the chunk's min corner minus `apron` samples)
    // and m_<cx>_<cz>.png (R ambient occlusion, G sun visibility, B forest; maskN x maskN from the min corner)
    heights: { n: HN, apron: 1 }, mask: { n: MN, step: MS },
    // exists[cz][cx] === '1' where the chunk was baked (no swissALTI3D data at all: not baked, the far tile stays)
    exists,
    coarse: { heights: 'h_coarse.png', w: CW, h: CH, step: C * COARSE, mask: 'm_coarse.png', mw: CMW, mh: CMH, maskStep: MS * CMs },
    bytes: { chunks: bytesH + bytesM, coarse: bytesCH + bytesCM },
  };
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));
  log(`total ${((bytesH + bytesM + bytesCH + bytesCM) / 1e6).toFixed(2)} MB in public/journey/play/`);
}

main().catch((e) => { console.error(e); process.exit(1); });

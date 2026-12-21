// Measures how clean the tour's drone line is: samples the journey camera every 10 m of trail (no rendering) and
// reports, per stretch, how much the camera's own path swings (sideways and vertically) and how much the view turns.
//   node journey-tools/drone-measure.mjs [--dump 9000,10000]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
await pg.goto(process.env.JOURNEY_URL || 'http://localhost:3001/journey');
await pg.waitForFunction(() => window.__journey?.ready, null, { timeout: 90000 });
const { a, out } = await pg.evaluate(() => {
  const h = window.__journey, a = h.info().anchors, out = [];
  for (let s = 0; s <= a.end; s += 10) { h.setS(s); const c = h.info().cam; out.push([s, c.pos[0], c.pos[1], c.pos[2], Math.atan2(c.dir[0], -c.dir[2])]); }
  return { a, out };
});
await b.close();
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
// travel heading of the camera's own path, and its turn per 100 m of flight; view yaw turn per 100 m; vertical bob
const rows = [];
for (let i = 2; i < out.length - 2; i++) {
  const [s, x, y, z, yaw] = out[i];
  const p0 = out[i - 2], p1 = out[i + 2];
  const h0 = Math.atan2(x - p0[1], -(z - p0[3])), h1 = Math.atan2(p1[1] - x, -(p1[3] - z));
  const d = Math.hypot(p1[1] - p0[1], p1[3] - p0[3]) || 1e-6;
  const travelTurn = Math.abs(wrap(h1 - h0)) * 180 / Math.PI / (d / 100);
  const viewTurn = Math.abs(wrap(out[i + 1][4] - out[i - 1][4])) * 180 / Math.PI / (20 / 100);
  const bob = Math.abs(p1[2] - 2 * y + p0[2]) / ((d / 2) ** 2) * 100; // vertical curvature, per 100 m
  rows.push({ s, travelTurn, viewTurn, bob, x, z, y, d });
}
// sideways wander: how far the camera strays from the straight chord over a 600 m window, and sign flips of that
const zones = [['opening', 0, a.shore + 400], ['5-Seenweg', a.shore + 400, 5859], ['Findeln→town', 5859, a.town0], ['town', a.town0, a.town1], ['town→Furi', a.town1, 13012], ['Furi→Schwarzsee', 13012, 16137], ['switchbacks', 16137, a.base - 300], ['hut', a.base - 300, a.base + 300], ['ridge', a.base + 300, a.end - 700], ['summit', a.end - 700, a.end]];
const q = (arr, f) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0; };
for (const [n, s0, s1] of zones) {
  const z = rows.filter((r) => r.s >= s0 && r.s < s1);
  if (!z.length) continue;
  let flips = 0, prev = 0;
  for (const r of z) { if (r.travelTurn > 3) { const sg = 1; void sg; } }
  // count left/right reversals of the camera's path heading
  for (let i = 1; i < z.length; i++) {
    const h0 = Math.atan2(z[i].x - z[i - 1].x, -(z[i].z - z[i - 1].z));
    const h1 = i + 1 < z.length ? Math.atan2(z[i + 1].x - z[i].x, -(z[i + 1].z - z[i].z)) : h0;
    const t = wrap(h1 - h0);
    if (Math.abs(t) > 0.01) { const sg = Math.sign(t); if (prev && sg !== prev) flips++; prev = sg; }
  }
  const km = (s1 - s0) / 1000;
  console.log(n.padEnd(16), `path turn p95 ${q(z.map((r) => r.travelTurn), 0.95).toFixed(0).padStart(4)}°/100m`,
    `view turn p95 ${q(z.map((r) => r.viewTurn), 0.95).toFixed(0).padStart(4)}°/100m`,
    `bob p95 ${q(z.map((r) => r.bob), 0.95).toFixed(2).padStart(6)}`, `L/R reversals ${(flips / km).toFixed(1)}/km`);
}
const dump = arg('dump');
if (dump) { const [d0, d1] = dump.split(',').map(Number); console.log(rows.filter((r) => r.s >= d0 && r.s <= d1 && r.s % 50 === 0).map((r) => `${r.s}: turn ${r.travelTurn.toFixed(0)} view ${r.viewTurn.toFixed(0)} y ${r.y.toFixed(0)}`).join('\n')); }

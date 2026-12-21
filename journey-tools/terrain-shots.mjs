// Play-terrain check: load /journey (headless), optionally screenshot the tour first, then enter Explore at --s,
// wait for the play terrain to settle, screenshot from a few camera angles near the ground, measure the frame rate,
// print the terrain's stats and console errors.
//   node journey-tools/terrain-shots.mjs --s 9300 [--name zermatt] [--tour] [--keys "KeyW:2000"] [--season winter]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes('--' + k);
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = arg('out', 'journey-shots/terrain');
const name = arg('name', 's' + arg('s', '0'));
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], bytes = { play: 0, n: 0 };
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(`console.${m.type()}: ` + m.text());
  else if (m.text().includes('re-seated') || m.text().includes('DEBUG')) console.log(m.text());
});
pg.on('response', async (r) => {
  if (!r.url().includes('/journey/play/')) return;
  try { bytes.play += (await r.body()).length; bytes.n++; } catch { /* aborted */ }
});
const s = arg('s', '9300');
// the first-time controls card would cover the view
await pg.addInitScript(() => { try { localStorage.setItem('journey-explore-help', '1'); } catch { /* */ } });
await pg.goto(URL + `?s=${s}` + (arg('season') === 'winter' ? '&season=winter' : ''));
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game && window.__journey.hornReady, null, { timeout: 90000 });
await pg.waitForTimeout(3000);
if (has('tour')) await pg.screenshot({ path: `${out}/${name}-tour.jpg`, quality: 80 });
// frame times through the hand-over (headless, so only indicative): the play terrain loads and attaches in here
await pg.evaluate(() => { const d = (window.__dts = []); let last = performance.now(); const f = (t) => { d.push(t - last); last = t; if (d.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
const t0 = Date.now();
await pg.keyboard.press('KeyE');
// the play terrain: attached and the chunk under the player at full detail
const settle = await pg.waitForFunction(() => {
  const g = window.__journey.game, p = g.play, pos = g.player.state.pos;
  return p && p.info().attached && p.settledAt(pos[0], pos[2]) ? 1 : 0;
}, null, { timeout: 20000, polling: 50 }).then(() => Date.now() - t0).catch(() => -1);
console.log('settled after', settle, 'ms');
// clean frames: no HUD
if (!has('hud')) await pg.addStyleTag({ content: '[data-hud]{visibility:hidden !important}' });
// --at x,z[,yawDeg]: put the player somewhere else (quick-travel style) and wait for the ground there
if (arg('at')) {
  const [x, z, deg] = arg('at').split(',').map(Number);
  await pg.evaluate(([x, z, deg]) => { const g = window.__journey.game; g.player.spawn([x, 0, z], ((deg || 0) * Math.PI) / 180, g.w3(0)); }, [x, z, deg]);
  await pg.waitForFunction(() => { const g = window.__journey.game, pos = g.player.state.pos; return g.play.settledAt(pos[0], pos[2]); }, null, { timeout: 20000, polling: 50 });
}
await pg.waitForTimeout(2500);
const state = () => pg.evaluate(() => {
  const g = window.__journey.game, p = g.player.state, t = window.__journey.game.play;
  return { mode: g.mode, pos: p.pos.map((v) => Math.round(v * 10) / 10), ground: +g.ground.groundAt(p.pos[0], p.pos[2]).toFixed(2), info: t?.info() };
});
console.log('entered', JSON.stringify(await state()), 'play bytes', bytes);
console.log('hand-over frames', JSON.stringify(await pg.evaluate(() => { const d = window.__dts.slice(1, 200).sort((a, b) => a - b); return { n: d.length, p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), max: +d[d.length - 1].toFixed(1) }; })));
await pg.screenshot({ path: `${out}/${name}-1.jpg`, quality: 80 });
// fixed views around the player (dist, height above the ground, degrees from the heading): the chase camera is swapped
// for a stand-in that looks at the player from there
const views = (arg('views', '14,4,150;60,25,250;400,160,20;1500,700,200')).split(';').map((v) => v.split(',').map(Number));
for (const [i, v] of views.entries()) {
  await pg.evaluate(([dist, h, deg]) => {
    const g = window.__journey.game, cam = g.camera;
    cam.__update ??= cam.update;
    cam.update = function () {
      const p = g.player.state.pos, a = g.player.state.yaw + (deg * Math.PI) / 180;
      const x = p[0] + Math.sin(a) * dist, z = p[2] - Math.cos(a) * dist, y = Math.max(p[1] + h, g.ground.groundAt(x, z) + 2);
      const d = [p[0] - x, p[1] + 1 - y, p[2] - z], l = Math.hypot(...d);
      return { pos: [x, y, z], dir: d.map((c) => c / l), up: [0, 1, 0], fovY: 1.0, near: 0.3, far: 90000 };
    };
  }, v);
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: `${out}/${name}-v${i}.jpg`, quality: 80 });
}
await pg.evaluate(() => { const c = window.__journey.game.camera; if (c.__update) c.update = c.__update; });
for (const step of arg('keys', '').split(',').filter(Boolean)) {
  const [codes, ms] = step.split(':'), ks = codes.split('+');
  for (const k of ks) await pg.keyboard.down(k);
  await pg.waitForTimeout(Number(ms));
  for (const k of ks) await pg.keyboard.up(k);
}
if (arg('keys')) { await pg.waitForTimeout(400); await pg.screenshot({ path: `${out}/${name}-driven.jpg`, quality: 80 }); console.log('driven', JSON.stringify(await state())); }
// frame rate over 3 s (headless: indicative only)
const fps = await pg.evaluate(() => new Promise((res) => {
  let n = 0; const t0 = performance.now(), dts = [];
  let last = t0;
  const f = (t) => { n++; dts.push(t - last); last = t; if (t - t0 < 3000) requestAnimationFrame(f); else { dts.sort((a, b) => a - b); res({ fps: +(n / ((t - t0) / 1000)).toFixed(1), p95ms: +dts[Math.floor(dts.length * 0.95)].toFixed(1) }); } };
  requestAnimationFrame(f);
}));
console.log('fps', JSON.stringify(fps), 'play bytes', bytes);
console.log('errors', errors.length ? errors.slice(0, 10) : 'none');
await b.close();

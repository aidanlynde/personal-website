// Explore-mode map layer checks: enter, teleport the player to named views, screenshot, and query the trails.
//   node journey-tools/trails-shots.mjs [--season winter] [--views rothorn,sunnegga] [--out journey-shots/game/trails] [--eval js] [--at x,z,yaw;...] [--keys KeyW:3000] [--face piste|bike]
// Each view spawns the player at (x, z) facing yaw, waits for the camera and the drape, and screenshots. Prints
// trails.nearest / surfaceAt at each spot and any console errors.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const season = arg('season', 'summer');
const out = arg('out', 'journey-shots/game/trails');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

// [x, z, yaw]: yaw 0 faces -z, growing to the right
const VIEWS = {
  zermatt: [3020, -3200, 2.2],           // the church square: the Zermatt checkpoint flag
  station: [3190, -2780, 3.6],           // Zermatt station: GGB and the Sunnegga funicular signs
  sunnegga: [1700, -1900, 4.0],          // Sunnegga: lift signs, Leisee, pistes / the Sunnegga trail below
  rothorn: [850, 120, 0.44],             // behind the Rothorn launch, looking down the valley
  blauherd: [960, -910, 0.73],
  riffelberg: [60, -4250, 1.83],
  schwarzsee: [1800, -7480, 0.2],        // the chapel checkpoint by the lake
  furi: [1700, -5330, 5.5],
  landing: [3120, -2520, 0.5],           // the Zermatt landing meadow
  overview: [1200, -2600, 3.9],          // above Findeln, looking at Sunnegga / Rothorn
};

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await pg.goto(URL + (season === 'winter' ? '?season=winter' : ''));
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 60000 });
await pg.waitForTimeout(2500);
await pg.evaluate(() => window.__journey.setS(9300));
await pg.waitForTimeout(800);
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(2200);
if (await pg.locator('dialog[open]').count()) await pg.keyboard.press('Escape');
await pg.waitForFunction(() => !!window.__journey.game.trails, null, { timeout: 20000 });
await pg.waitForTimeout(1500);
// --at x,z,yaw[;x,z,yaw...] adds ad-hoc views
(arg('at') ?? '').split(';').filter(Boolean).forEach((v, i) => { VIEWS['at' + i] = v.split(',').map(Number); });
const names = arg('views', Object.keys(VIEWS).join(',')).split(',');
for (const n of names) {
  const v = VIEWS[n];
  if (!v) { console.log('no view', n); continue; }
  // a hot reload elsewhere rebuilds the game (back in tour mode): enter again and wait for its trails
  if (await pg.evaluate(() => window.__journey.game?.mode !== 'explore')) {
    await pg.evaluate(() => window.__journey.setS(9300));
    await pg.waitForTimeout(800);
    await pg.keyboard.press('KeyE');
    await pg.waitForTimeout(2400);
  }
  await pg.waitForFunction(() => window.__journey.game?.trails && window.__journey.game.mode === 'explore', null, { timeout: 30000 }).catch(() => console.log('not in explore mode'));
  const r = await pg.evaluate(([x, z, yaw, season, face]) => {
    const g = window.__journey.game, w = g.w3(0);
    g.player.spawn([x, 0, z], yaw, w);
    if (face) {
      // stand on the nearest trail of that kind, a little back from it, looking along it
      const h = g.trails.nearest(x, z, [face], 2000);
      if (h) {
        const d = h.dir, l = Math.hypot(d[0], d[2]) || 1, fx = d[0] / l, fz = d[2] / l;
        g.player.spawn([h.point[0] - fx * 14 + fz * 4, 0, h.point[2] - fz * 14 - fx * 4], Math.atan2(fx, -fz), w);
      }
    }
    g.camera.snap(g.player.state, g.ground);
    const t = g.trails, p = g.player.state.pos;
    const near = (k) => { const h = t.nearest(p[0], p[2], k, 400); return h ? `${h.trail.kind}${h.trail.name ? ' ' + h.trail.name : ''}${h.trail.difficulty ? ' (' + h.trail.difficulty + ')' : ''} ${h.dist.toFixed(1)} m` : null; };
    return {
      pos: p.map((q) => Math.round(q)), surface: t.surfaceAt(p[0], p[2], season),
      piste: near(['piste']), bike: near(['bike']), path: near(['path', 'road']),
      station: t.stationsNear(p[0], p[2], 300).slice(0, 2).map((s) => `${s.lift.name} ${s.end} ${s.dist.toFixed(0)} m`),
      takeoff: t.takeoffNear(p[0], p[2], 200)?.name ?? null,
    };
  }, [...v, season, arg('face', '')]);
  // --pre "js": run in the page after the spawn, before the screenshot (debug toggles)
  if (arg('pre')) await pg.evaluate(arg('pre'));
  await pg.waitForTimeout(1800);
  // --keys "KeyW+ShiftLeft:3000": walk from the spawn, then report where the player ended up
  if (arg('keys')) {
    for (const step of arg('keys').split(',')) {
      const [codes, ms] = step.split(':');
      for (const k of codes.split('+')) await pg.keyboard.down(k);
      await pg.waitForTimeout(Number(ms));
      for (const k of codes.split('+')) await pg.keyboard.up(k);
    }
    r.after = await pg.evaluate(() => {
      const g = window.__journey.game, p = g.player.state.pos, o = g.obstacles;
      return { pos: p.map((q) => Math.round(q * 10) / 10), inBuilding: !!o.buildings.at(p[0], p[2]), inWater: o.inWater(p[0], p[2]), roof: o.roofAt(p[0], p[2]) };
    });
  }
  await pg.screenshot({ path: `${out}/${season}-${n}.jpg`, quality: 75 });
  // --variants "js|||js": debug toggles, one screenshot each; each returns a function that undoes it
  if (arg('variants')) {
    let i = 0;
    for (const js of arg('variants').split('|||')) {
      await pg.evaluate(`window.__undo = (${js})()`);
      await pg.waitForTimeout(700);
      await pg.screenshot({ path: `${out}/${season}-${n}-v${i++}.jpg`, quality: 75 });
      await pg.evaluate('window.__undo && window.__undo()');
    }
  }
  console.log(n, JSON.stringify(r));
}
if (arg('eval')) console.log('eval', JSON.stringify(await pg.evaluate(arg('eval'))));
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

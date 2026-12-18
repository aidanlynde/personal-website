// Explore-mode player traces: load /journey, enter Explore, optionally set the player up, hold keys, and log the
// player's state every frame (printed every --every ms), with screenshots along the way.
//   node journey-tools/player-trace.mjs [--s 9500] [--season winter] [--setup "js"] [--keys "KeyW+ShiftLeft:3000,KeyA:500"]
//        [--every 250] [--shots 3] [--name trace] [--wait 1500]
// --after "js" runs at the end the same way and prints its result.
// --setup runs in the page after entering, with `g` = window.__journey.game, `P` = g.player, `W` = the World3 helper
// (g.w3(t)); e.g. --setup "P.spawn([1636,-250,-1838], 2.4, W()); P.setActivity('bike', W())".
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = 'journey-shots/game';
const name = arg('name', 'trace');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
// the first-time controls card and the explore teaser would cover the player: mark them seen
await pg.addInitScript(() => { try { localStorage.setItem('journey-explore-help', '1'); localStorage.setItem('journey-explore-teased', '1'); } catch { /* */ } });
await pg.goto(URL + (arg('season') === 'winter' ? '?season=winter' : ''));
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 90000 });
await pg.waitForTimeout(2500);
if (arg('s')) { await pg.evaluate((m) => { window.__journey.setS(Number(m)); }, arg('s')); await pg.waitForTimeout(1500); }
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(2200);
if (await pg.locator('dialog[open]').count()) await pg.keyboard.press('Escape');
// wait for trails (lifts, takeoffs, the climb) to be indexed
await pg.waitForFunction(() => !!window.__journey.game.trails, null, { timeout: 20000 }).catch(() => console.log('trails not loaded'));
// and for the hand-over to finish: until then the terrain may set the player down again (which ends a ride)
await pg.waitForFunction(() => window.__journey.game.mode === 'explore', null, { timeout: 20000 }).catch(() => console.log('still entering'));
if (arg('setup')) {
  const r = await pg.evaluate((src) => {
    const g = window.__journey.game, P = g.player, W = () => g.w3(performance.now() / 1000);
    return new Function('g', 'P', 'W', src)(g, P, W) ?? null;
  }, arg('setup'));
  if (r !== null) console.log('setup ->', JSON.stringify(r));
  await pg.waitForTimeout(Number(arg('wait', 1500)));
}
// per-frame sampling in the page
await pg.evaluate(() => {
  const g = window.__journey.game, T = (window.__trace = []), t0 = performance.now();
  let last = t0;
  const f = (now) => {
    // a hot reload (another edit) replaces the Game: say so rather than trace a frozen player
    if (window.__journey.game !== g) { T.push({ t: (now - t0) / 1000, dt: 16, hmr: true }); window.__traceStop = true; return; }
    const p = g.player.state, q = p.pose;
    T.push({
      t: (now - t0) / 1000, dt: now - last, act: p.activity, pos: p.pos.map((v) => +v.toFixed(1)), sp: +p.speed.toFixed(2), vy: +p.vel[1].toFixed(2),
      yaw: +p.yaw.toFixed(2), gr: p.grounded, air: q.airborne, crash: +q.crash.toFixed(2), roll: +q.roll.toFixed(2), pitch: +q.pitch.toFixed(2),
      crouch: +q.crouch.toFixed(2), prompt: p.prompt?.label ?? null, can: Object.keys(p.can).filter((k) => p.can[k]).join(','),
      bank: q.wing ? +q.wing.bank.toFixed(2) : null, agl: +(p.pos[1] - g.ground.groundAt(p.pos[0], p.pos[2])).toFixed(1),
      cam: g.camera.yaw.toFixed(2), nan: !p.pos.every(Number.isFinite),
      trail: g.trails?.nearest(p.pos[0], p.pos[2], p.activity === 'ski' ? ['piste'] : ['bike', 'path', 'road'], 80)?.dist?.toFixed(1) ?? null,
      surf: g.trails?.surfaceAt(p.pos[0], p.pos[2], g.w3(0).season) ?? null,
    });
    last = now;
    if (!window.__traceStop) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const steps = arg('keys', 'KeyW:3000').split(',');
const shots = Number(arg('shots', 3));
const total = steps.reduce((a, s) => a + Number(s.split(':')[1]), 0);
// screenshots spread over the run, taken alongside the key presses
const shooting = (async () => {
  for (let i = 1; i <= shots; i++) {
    await pg.waitForTimeout(total / (shots + 1));
    await pg.screenshot({ path: `${out}/${name}-${i}.jpg`, quality: 70 });
  }
})();
for (const step of steps) {
  const [codes, ms] = step.split(':');
  const ks = codes === 'none' ? [] : codes.split('+');
  for (const k of ks) await pg.keyboard.down(k);
  await pg.waitForTimeout(Number(ms));
  for (const k of ks) await pg.keyboard.up(k);
}
await shooting;
await pg.screenshot({ path: `${out}/${name}-end.jpg`, quality: 70 });
if (arg('after')) {
  console.log('after ->', JSON.stringify(await pg.evaluate((src) => {
    const g = window.__journey.game, P = g.player, W = () => g.w3(performance.now() / 1000);
    try { return new Function('g', 'P', 'W', src)(g, P, W) ?? null; } catch (e) { return 'threw: ' + e.message + ' ' + e.stack; }
  }, arg('after'))));
}
const T = (await pg.evaluate(() => { window.__traceStop = true; return window.__trace; })) ?? [{ t: 0, dt: 16, hmr: true }];
const nan = T.some((r) => r.nan);
const every = Number(arg('every', 250)) / 1000;
let nextT = 0;
for (const r of T) if (r.t >= nextT) { nextT = r.t + every; console.log(JSON.stringify({ ...r, dt: undefined })); }
if (T.some((r) => r.hmr)) console.log('!! hot reload during the trace: the game was replaced at', T.find((r) => r.hmr).t.toFixed(1), 's');
const dts = T.map((r) => r.dt).slice(5).sort((a, c) => a - c);
const fps = dts.length ? 1000 / dts[Math.floor(dts.length / 2)] : 0;
console.log(`frames ${T.length}  median fps ${fps.toFixed(1)}  p95 frame ${dts[Math.floor(dts.length * 0.95)]?.toFixed(1)} ms  NaN ${nan}`);
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

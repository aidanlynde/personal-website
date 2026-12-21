// Explore HUD check: the tour's Explore entry, entering, the HUD (minimap, chips, controls card), the full map,
// quick travel to every checkpoint with its card, and leaving. Screenshots go to journey-shots/hud/.
//   node journey-tools/hud-explore.mjs [--season winter] [--out journey-shots/hud/explore] [--only stellisee,furi]
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const season = arg('season', 'summer');
const out = arg('out', `journey-shots/hud/explore-${season}`);
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = (n) => pg.screenshot({ path: `${out}/${n}.jpg`, quality: 75 });
// other work hot-reloads the page's modules now and then, which drops the game back to the tour: step back in
const ensure = async () => {
  for (let i = 0; i < 3; i++) {
    const m = await pg.evaluate(() => window.__journey?.game?.mode).catch(() => null);
    if (m === 'explore') return;
    await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 60000 });
    if (m !== 'entering') { console.log('  (re-entering: mode was ' + m + ')'); await pg.keyboard.press('KeyE'); }
    await pg.waitForTimeout(2400);
  }
};
const state = () => pg.evaluate(() => { const g = window.__journey.game; const p = g.player.state; return { mode: g.mode, act: p.activity, pos: p.pos.map((v) => Math.round(v)), card: document.querySelector('[aria-label*=":"]')?.getAttribute('aria-label') ?? null }; });

await pg.goto(URL + `?season=${season}`);
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 60000 });
await pg.waitForTimeout(4500);
await shot('0-tour-entry');
const s = arg('s');
if (s) { await pg.evaluate((m) => window.__journey.setS(Number(m)), s); await pg.waitForTimeout(1500); }
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(2600);
await shot('1-entered');
console.log('entered', JSON.stringify(await state()));
// the map art should be ready within a few seconds
const t0 = Date.now();
const reader = pg.locator('dialog[open]');
if (await reader.count()) await pg.keyboard.press('Escape');
await pg.waitForTimeout(1500);
await pg.keyboard.press('KeyH');
await pg.getByRole('dialog', { name: 'Controls' }).waitFor();
await pg.keyboard.press('Escape');
await pg.waitForTimeout(400);
for (const step of arg('keys', 'KeyW+ShiftLeft:2500,KeyA:400').split(',')) {
  const [codes, ms] = step.split(':'); const ks = codes.split('+');
  for (const k of ks) await pg.keyboard.down(k);
  await pg.waitForTimeout(Number(ms));
  for (const k of ks) await pg.keyboard.up(k);
}
await shot('2-hud');
await ensure();
await pg.keyboard.press('KeyM');
await pg.waitForTimeout(1500);
await shot('3-map');
console.log('map open', Date.now() - t0, 'ms after entering+1.5s');
// hover a marker for its tip
const ids = ['stellisee', 'zermatt', 'furi', 'schwarzsee', 'hut', 'summit'].filter((x) => !arg('only') || arg('only').split(',').includes(x));
const marker = pg.locator('button[aria-label^="Travel to Furi"]');
if (await marker.count()) { await marker.hover(); await pg.waitForTimeout(300); await shot('3b-map-hover'); }
// wheel zoom and a drag on the map
await pg.mouse.move(900, 450);
await pg.mouse.wheel(0, -500);
await pg.waitForTimeout(300);
await pg.mouse.down(); await pg.mouse.move(800, 400, { steps: 6 }); await pg.mouse.up();
await pg.waitForTimeout(300);
await shot('3c-map-zoomed');
await pg.keyboard.press('Escape');
await pg.waitForTimeout(500);
for (const id of ids) {
  await ensure();
  if (await reader.count()) await pg.keyboard.press('Escape');
  if (!(await pg.evaluate(() => window.__journey.game && document.querySelector('[role=dialog][aria-label^="Map"]')))) await pg.keyboard.press('KeyM');
  await pg.waitForTimeout(500);
  const name = await pg.evaluate((id) => window.__journey.game.checkpoints.find((c) => c.id === id)?.name, id);
  await pg.locator(`ol button:has-text("${name}")`).first().click({ timeout: 5000 }).catch((e) => console.log('  click failed', id, e.message.split('\n')[0]));
  await reader.waitFor({ state: 'visible' });
  assert.ok((await reader.getAttribute('aria-label')).startsWith(name + ':'));
  const before = await state();
  await pg.keyboard.press('KeyQ');
  await pg.keyboard.press('KeyM');
  await pg.waitForTimeout(500);
  assert.deepEqual(await state(), before);
  assert.equal(await reader.count(), 1);
  console.log('travel', id, JSON.stringify(await state()));
  await shot(`4-card-${id}`);
}
// the card closes with Esc, then Esc leaves
await pg.keyboard.press('Escape');
await pg.waitForTimeout(400);
await shot('5-card-closed');
await pg.keyboard.press('Escape');
await pg.waitForTimeout(2600);
await shot('6-left');
console.log('left', JSON.stringify(await state()));
console.log('errors', errors.length ? errors.slice(0, 10) : 'none');
await b.close();

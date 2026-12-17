// Plays Explore the way a visitor does: a fresh profile (first-time controls card and all), a real mouse click on
// Explore, real key presses, at a given window size. Checks the player actually moves. Screenshots in
// journey-shots/real-play/.
//   node journey-tools/real-play.mjs [--w 778] [--h 781]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL ?? 'http://localhost:3001/journey';
const out = path.resolve('journey-shots/real-play');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const W = +arg('w', 778), H = +arg('h', 781);
const pg = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const state = () => pg.evaluate(() => {
  const g = window.__journey?.game, p = g?.player.state;
  return { mode: g?.mode, act: p?.activity, pos: p?.pos.map((v) => Math.round(v * 10) / 10), focus: document.activeElement?.tagName + (document.activeElement?.textContent ? ':' + document.activeElement.textContent.slice(0, 20) : '') };
});
const hold = async (key, ms) => { await pg.keyboard.down(key); await pg.waitForTimeout(ms); await pg.keyboard.up(key); };

await pg.goto(URL);
await pg.waitForFunction(() => window.__journey?.ready, null, { timeout: 60000 });
await pg.waitForTimeout(2500);
await pg.screenshot({ path: `${out}/0-tour.jpg`, quality: 70 });
await pg.locator('button:has-text("Explore")').first().click();
await pg.waitForTimeout(2500);
await pg.screenshot({ path: `${out}/1-entered.jpg`, quality: 70 });
console.log('entered', JSON.stringify(await state()));
// the first-time controls card: dismiss it with its button, like a visitor would
const got = pg.locator('button:has-text("Got it")');
if (await got.count()) { await got.first().click(); await pg.waitForTimeout(300); console.log('dismissed controls card', JSON.stringify(await state())); }
const a = await state();
await hold('KeyW', 2000);
const b1 = await state();
console.log('after W 2s', JSON.stringify(b1), 'moved', Math.hypot(b1.pos[0] - a.pos[0], b1.pos[2] - a.pos[2]).toFixed(1), 'm');
// click a HUD control with the mouse (the season toggle), then keys must still drive
await pg.locator('button:has-text("Bike")').first().click().catch(() => {});
await pg.waitForTimeout(400);
const c = await state();
await hold('KeyW', 2500);
const d = await state();
console.log('after clicking Bike + W', JSON.stringify(d), 'moved', Math.hypot(d.pos[0] - c.pos[0], d.pos[2] - c.pos[2]).toFixed(1), 'm');
await pg.screenshot({ path: `${out}/2-riding.jpg`, quality: 70 });
await pg.keyboard.press('KeyM');
await pg.waitForTimeout(1500);
await pg.screenshot({ path: `${out}/3-map.jpg`, quality: 70 });
console.log('map', JSON.stringify(await state()));
await pg.keyboard.press('Escape');
await pg.waitForTimeout(500);
await pg.keyboard.press('Escape');
await pg.waitForTimeout(500);
await pg.keyboard.press('Escape');
await pg.waitForTimeout(2500);
console.log('left', JSON.stringify(await state()));
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

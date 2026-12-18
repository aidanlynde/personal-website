// Explore-mode smoke test: load /journey, optionally scroll, press E, drive with keys, screenshot, leave.
//   node journey-tools/game-smoke.mjs [--s 9500] [--keys "KeyW:3000,KeyA:500"] [--out dir] [--season winter] [--eval "js"]
// Prints console errors, the game state before/after and writes screenshots to journey-shots/game/.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = arg('out', 'journey-shots/game');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await pg.goto(URL + (arg('season') === 'winter' ? '?season=winter' : ''));
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 60000 });
await pg.waitForTimeout(2500);
const s = arg('s');
if (s) { await pg.evaluate((m) => { window.__journey.setS(Number(m)); }, s); await pg.waitForTimeout(1500); }
const state = () => pg.evaluate(() => { const g = window.__journey.game; const p = g.player.state; return { mode: g.mode, activity: p.activity, pos: p.pos.map((v) => Math.round(v * 10) / 10), speed: +p.speed.toFixed(2), scrollY: Math.round(scrollY) }; });
console.log('before', JSON.stringify(await state()));
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(2200);
if (await pg.locator('dialog[open]').count()) await pg.keyboard.press('Escape');
console.log('entered', JSON.stringify(await state()));
await pg.screenshot({ path: `${out}/1-entered.jpg`, quality: 70 });
if (arg('eval')) console.log('eval', JSON.stringify(await pg.evaluate(arg('eval'))));
for (const step of (arg('keys', 'KeyW:3000')).split(',')) {
  const [codes, ms] = step.split(':');
  const ks = codes.split('+');
  for (const k of ks) await pg.keyboard.down(k);
  await pg.waitForTimeout(Number(ms));
  for (const k of ks) await pg.keyboard.up(k);
}
console.log('driven', JSON.stringify(await state()));
await pg.screenshot({ path: `${out}/2-driven.jpg`, quality: 70 });
await pg.keyboard.press('Escape');
await pg.waitForTimeout(2400);
console.log('left', JSON.stringify(await state()));
await pg.screenshot({ path: `${out}/3-left.jpg`, quality: 70 });
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

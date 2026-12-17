// Small Explore probe: enter, run a list of JS snippets (each after a wait), print their results and console errors.
//   node journey-tools/hud-eval.mjs --steps "js1;;key:KeyM;;js2" [--wait 2500] [--shot name] [--season winter]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
await pg.goto(URL + (arg('season') ? `?season=${arg('season')}` : ''));
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 60000 });
await pg.waitForTimeout(3000);
await pg.evaluate(() => localStorage.setItem('journey-explore-help', '1'));
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(2500);
const wait = Number(arg('wait', 2500));
for (const [i, js] of arg('steps', '1').split(';;').entries()) {
  if (js.startsWith('key:')) { await pg.keyboard.press(js.slice(4)); await pg.waitForTimeout(wait); continue; }
  if (js.startsWith('shot:')) { fs.mkdirSync('journey-shots/hud', { recursive: true }); await pg.screenshot({ path: `journey-shots/hud/${js.slice(5)}.jpg`, quality: 75 }); continue; }
  const r = await pg.evaluate(js);
  await pg.waitForTimeout(wait);
  console.log(i, JSON.stringify(r));
}
console.log('errors', errors.length ? errors.slice(0, 10) : 'none');
await b.close();

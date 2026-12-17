// Tour regression shots for the HUD work: scrolls /journey to each chapter, screenshots it, and dumps the overlay's
// DOM so a card refactor can be checked for identical output.
//   node journey-tools/hud-tour.mjs [--out journey-shots/hud/tour] [--season winter] [--phone]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = (k) => process.argv.includes('--' + k);
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = arg('out', 'journey-shots/hud/tour');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = flag('phone')
  ? await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
  : await b.newContext({ viewport: { width: 1440, height: 900 } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await pg.goto(URL + '?t=0' + (arg('season') ? '&season=' + arg('season') : ''));
await pg.waitForFunction(() => window.__journey?.ready, null, { timeout: 60000 });
await pg.waitForTimeout(2500);
const ids = await pg.evaluate(() => [...document.querySelectorAll('[data-chapter]')].map((s) => s.dataset.chapter));
const only = arg('only');
for (const [i, id] of ids.entries()) {
  if (only && !only.split(',').includes(id)) continue;
  await pg.evaluate((id) => {
    const s = document.querySelector(`[data-chapter="${id}"]`);
    dispatchEvent(new CustomEvent('journey:scrollTo', { detail: s.offsetTop + innerHeight * 0.3 }));
  }, id);
  await pg.waitForTimeout(6000);
  await pg.screenshot({ path: `${out}/${String(i).padStart(2, '0')}-${id}.jpg`, quality: 72 });
}
// the overlay's markup, without the live bits (clock, hud label text, tone, shown state)
const dom = await pg.evaluate(() => {
  const el = document.querySelector('main[data-journey] > div[class*="overlay"]');
  const c = el.cloneNode(true);
  c.querySelectorAll('[data-tone]').forEach((e) => e.removeAttribute('data-tone'));
  c.querySelectorAll('[data-tone-next]').forEach((e) => e.removeAttribute('data-tone-next'));
  c.querySelectorAll('[data-shown]').forEach((e) => e.removeAttribute('data-shown'));
  return c.outerHTML.replace(/\d\d:\d\d:\d\d/g, 'HH:MM:SS').replace(/scaleY\([^)]*\)/g, 'scaleY()');
});
fs.writeFileSync(`${out}/overlay.html`, dom.replace(/></g, '>\n<'));
console.log('chapters', ids.join(' '));
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

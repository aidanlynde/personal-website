// Phone check: the tour on a 390x844 touch screen, the Explore control's "made for a keyboard" sheet, and a quick
// link from it that jumps the tour to a chapter. Screenshots in journey-shots/hud/phone/.
//   node journey-tools/hud-phone.mjs [--pick Furi]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = 'journey-shots/hud/phone';
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await pg.goto(URL);
await pg.waitForFunction(() => window.__journey?.ready, null, { timeout: 60000 });
await pg.waitForTimeout(4000);
await pg.screenshot({ path: `${out}/0-tour.jpg`, quality: 75 });
await pg.locator('button:has-text("Explore")').first().tap();
await pg.waitForTimeout(800);
await pg.screenshot({ path: `${out}/1-sheet.jpg`, quality: 75 });
const pick = arg('pick', 'Furi');
await pg.locator(`[role=dialog] button:has-text("${pick}")`).first().tap();
await pg.waitForTimeout(6000);
await pg.screenshot({ path: `${out}/2-jumped-${pick}.jpg`, quality: 75 });
console.log('after jump', JSON.stringify(await pg.evaluate(() => ({ scrollY: Math.round(scrollY), shown: [...document.querySelectorAll('[data-chapter][data-shown="1"]')].map((s) => s.dataset.chapter), mode: window.__journey.game?.mode }))));
// pressing E on a phone (a hardware keyboard) must not start the game
await pg.keyboard.press('KeyE');
await pg.waitForTimeout(500);
console.log('mode after E', await pg.evaluate(() => window.__journey.game?.mode));
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

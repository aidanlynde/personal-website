// Tour check for the play terrain: screenshot the scroll tour at a few distances before Explore was ever entered
// (no play terrain exists then), enter Explore and leave again, then shoot the same distances (play terrain kept)
// and print console errors.
//   node journey-tools/terrain-tour.mjs [--s 3000,9300,16100,20300] [--enter 13000]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = arg('out', 'journey-shots/terrain');
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`console.${m.type()}: ` + m.text()); });
await pg.addInitScript(() => { try { localStorage.setItem('journey-explore-help', '1'); } catch { /* */ } });

const ss = arg('s', '3000,9300,16100,20300').split(',').map(Number), enter = Number(arg('enter', '13000'));
await pg.goto(URL + `?s=${ss[0]}`);
await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game && window.__journey.hornReady, null, { timeout: 90000 });
const shoot = async (tag) => {
  for (const s of ss) {
    await pg.evaluate((s) => window.__journey.setS(s), s);
    await pg.waitForTimeout(2500);
    await pg.screenshot({ path: `${out}/tour-${tag}-${s}.jpg`, quality: 80 });
  }
};
await pg.waitForTimeout(2000);
await shoot('before');
console.log('before: play', await pg.evaluate(() => !!window.__journey.game.play));

await pg.evaluate((s) => window.__journey.setS(s), enter);
await pg.waitForTimeout(2000);
// a dev-server hot reload mid-run would remount the scene with a fresh Game; report it rather than misread it
await pg.evaluate(() => { window.__g0 = window.__journey.game; });
await pg.keyboard.press('KeyE');
await pg.waitForFunction(() => { const g = window.__journey.game, p = g.play, pos = g.player.state.pos; return p && p.info().attached && p.settledAt(pos[0], pos[2]) && g.mode === 'explore'; }, null, { timeout: 20000, polling: 50 });
await pg.keyboard.press('Escape');
await pg.waitForFunction(() => window.__journey.game.mode === 'tour', null, { timeout: 20000, polling: 50 });
await shoot('after');
console.log('after: same game', await pg.evaluate(() => window.__g0 === window.__journey.game), 'play', JSON.stringify(await pg.evaluate(() => window.__journey.game.play?.info())));
console.log('errors', errors.length ? '\n  ' + errors.join('\n  ') : 'none');
await b.close();

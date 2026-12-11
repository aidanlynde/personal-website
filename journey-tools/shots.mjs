#!/usr/bin/env node
// Re-runnable style-frame screenshots for /journey.
//
//   npm run dev                                   # in another terminal (or set JOURNEY_URL)
//   node journey-tools/shots.mjs                  # all 5 stops x 3 variants x phone + desktop
//   node journey-tools/shots.mjs --stops 0 --variants A --sizes phone --out journey-shots/test
//
// Output: journey-shots/<variant>/<size>/<n>-<stop>.png (git-ignored) plus contact sheets per variant.
// Renders through the browser's WebGL2 (software SwiftShader on a GPU-less machine): good for looks, not for fps.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []),
);
const URL_BASE = process.env.JOURNEY_URL ?? 'http://localhost:3000/journey';
const STOPS = [
  { p: 0, name: 'lake' }, { p: 0.25, name: 'shore' }, { p: 0.5, name: 'base' }, { p: 0.75, name: 'ridge' }, { p: 1, name: 'summit' },
];
const SIZES = {
  phone: { width: 390, height: 844, dpr: 3 },      // 1170 x 2532 device pixels (iPhone 13)
  desktop: { width: 1280, height: 720, dpr: 2 },   // 2560 x 1440
};
const pick = (s, all) => (s ? s.split(',') : all);
const stops = pick(args.stops, STOPS.map((_, i) => String(i))).map(Number);
const variants = pick(args.variants, ['A', 'B', 'C']);
const sizes = pick(args.sizes, Object.keys(SIZES));
const out = args.out ?? 'journey-shots';
const time = Number(args.t ?? 12);

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const size of sizes) {
    const s = SIZES[size];
    // the live page caps DPR at 1.5; screenshots render at the full device resolution via ?dpr
    const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: s.dpr });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error('[pageerror]', e.message));
    page.on('console', (m) => m.type() === 'error' && console.error('[console]', m.text()));
    await page.goto(`${URL_BASE}?t=${time}&tier=${args.tier ?? 'high'}&dpr=${s.dpr}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__journey && (window.__journey.ready || window.__journey.error), null, { timeout: 300_000 });
    // stage 2 (the peak tile and the outer ring) streams in after ready; wait for it so every frame is final
    await page.waitForFunction(() => window.__journey.hornReady || window.__journey.error, null, { timeout: 300_000 });
    const err = await page.evaluate(() => window.__journey.error);
    if (err) throw new Error(err);
    for (const v of variants) {
      for (const i of stops) {
        await page.evaluate(([p, v]) => { window.__journey.setVariant(v); window.__journey.setProgress(p); }, [STOPS[i].p, v]);
        await page.evaluate(() => window.__journey.frame());
        await page.evaluate(() => window.__journey.frame());
        const dir = path.join(out, v, size);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, `${i}-${STOPS[i].name}.png`);
        await page.screenshot({ path: file });
        console.log(file);
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}

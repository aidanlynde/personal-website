// Frame-stepped recording of the /journey scroll: deterministic, so it works without a GPU (headless Chromium
// renders WebGL in software, far below real-time). Each frame sets the clock, the print-run intro and the
// progress a smooth-scrolling reader would produce, renders, and screenshots; ffmpeg joins the frames.
//
//   npx next dev -p 3100                       # in another terminal (or set JOURNEY_URL)
//   JOURNEY_URL=http://localhost:3100/journey node journey-tools/film.mjs --size desktop
//   node journey-tools/film.mjs --size phone --fps 24 --out journey-shots/film
//
// The timeline: blank paper, the plates print, a pause at the lake, then one steady scroll to the summit
// through the real scroll-to-progress mapping (with its rests at each stop) and the page's camera easing.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, all) => (v.startsWith('--') ? [...a, [v.slice(2), all[i + 1]]] : a), []),
);
const URL_BASE = process.env.JOURNEY_URL ?? 'http://localhost:3000/journey';
const SIZES = {
  desktop: { width: 1280, height: 720, dpr: 1, mobile: false },
  phone: { width: 390, height: 844, dpr: 2, mobile: true },
};
const size = args.size ?? 'desktop';
const S = SIZES[size];
const fps = Number(args.fps ?? 24);
const out = path.resolve(args.out ?? 'journey-shots/film');
const frames = path.join(out, `${size}-frames`);
fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames, { recursive: true });

const T_BLANK = 0.6, T_INTRO = 2.6, T_HOLD = 1.2, T_SCROLL = Number(args.scroll ?? 17), T_END = 2.2;
const total = T_BLANK + T_INTRO + T_HOLD + T_SCROLL + T_END;
const easeInOut = (x) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

// ANGLE on SwiftShader is several times faster than the default software path when there is no GPU
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({
  viewport: { width: S.width, height: S.height }, deviceScaleFactor: S.dpr, isMobile: S.mobile, hasTouch: S.mobile,
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
await page.goto(`${URL_BASE}?tier=${args.tier ?? (S.mobile ? 'low' : 'high')}&dpr=${S.dpr}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__journey?.ready && window.__journey.hornReady, null, { timeout: 300_000 });
await page.evaluate(() => { window.__journey.manual = true; });

let p = 0;
const n = Math.round(total * fps);
const t0 = Date.now();
for (let f = 0; f < n; f++) {
  const t = f / fps;
  const intro = Math.min(1, Math.max(0, (t - T_BLANK) / T_INTRO));
  const us = Math.min(1, Math.max(0, (t - T_BLANK - T_INTRO - T_HOLD) / T_SCROLL));
  const target = await page.evaluate((u) => window.__journey.map(u), easeInOut(us));
  p += (target - p) * (1 - Math.exp(-4 / fps)); // the page's own camera easing, at the film's frame rate
  await page.evaluate(([t, intro, p]) => {
    const j = window.__journey;
    j.setTime(t); j.setIntro(intro); j.setProgress(p);
    return j.frame();
  }, [t + 3, intro, p]);
  await page.screenshot({ path: path.join(frames, `${String(f).padStart(5, '0')}.png`) });
  if (f % 48 === 0) console.log(`${size} frame ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
await browser.close();

const mp4 = path.join(out, `journey-${size}.mp4`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(frames, '%05d.png'),
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart',
  '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', mp4]);
console.log('wrote', mp4);

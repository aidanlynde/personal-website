// Real-time recording of the /journey scroll with real wheel / key / mouse input, for judging how it *feels*
// (pacing, smoothness, glitches). Unlike film.mjs (frame-stepped, deterministic, software GL) this runs headless
// Chromium on the GPU (ANGLE/Metal) at the display rate, drives Lenis with genuine wheel events, captures the
// screen with CDP Page.startScreencast (each frame carries its own timestamp, so uneven capture keeps true
// timing) and logs per-frame telemetry from window.__journey. See journey-tools/RECORDING.md.
//
//   node journey-tools/record.mjs --scenario opening           # steady | opening | flick | jump | drag | all
//   node journey-tools/record.mjs --scenario steady --from 0.5 --to 1
//   JOURNEY_URL=http://localhost:3001/journey node journey-tools/record.mjs --headed
//
// Writes journey-shots/rec/<scenario>.mp4 (30 fps CFR) and <scenario>.telemetry.json.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const args = {};
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const k = argv[i].slice(2);
  args[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
}
const URL_BASE = args.url ?? process.env.JOURNEY_URL ?? 'http://localhost:3001/journey';
const OUT = path.resolve(args.out ?? 'journey-shots/rec');
const FPS = Number(args.fps ?? 30);
const W = 1280, H = 720;
const FFMPEG = fs.existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const SCENARIOS = ['steady', 'opening', 'flick', 'jump', 'drag'];
const wanted = !args.scenario || args.scenario === 'all' ? SCENARIOS : String(args.scenario).split(',');
for (const s of wanted) if (!SCENARIOS.includes(s)) throw new Error(`unknown scenario ${s} (${SCENARIOS.join(', ')}, all)`);
fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// seeded so two runs of a scenario use the same cadence
let seed = Number(args.seed ?? 7);
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (a, b) => a + (b - a) * rand();

/** Playwright's pinned Chromium build may differ from the one in the cache; fall back to the newest cached one. */
function chromiumPath() {
  try { const p = chromium.executablePath(); if (fs.existsSync(p)) return p; } catch {}
  const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(cache) ? fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)) : [];
  dirs.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of dirs) {
    for (const rel of ['chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
      'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-linux/chrome']) {
      const p = path.join(cache, d, rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

const GPU_ARGS = ['--use-gl=angle', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];

async function openPage(headless) {
  const browser = await chromium.launch({
    headless, executablePath: chromiumPath(),
    args: [...GPU_ARGS, ...(headless ? [] : ['--window-position=2000,0', `--window-size=${W},${H + 90}`])],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await page.goto(`${URL_BASE}?tier=${args.tier ?? 'high'}&dpr=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__journey?.ready && window.__journey.info()?.hornReady, null, { timeout: 180_000 });
  const gpu = await page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    let n = 0; const t0 = performance.now();
    await new Promise((res) => { const f = () => { n++; performance.now() - t0 < 1000 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
    return { renderer, idleFps: n / ((performance.now() - t0) / 1000) };
  });
  return { browser, page, gpu };
}

async function launch() {
  if (!args.headed) {
    const r = await openPage(true);
    const soft = /swiftshader|llvmpipe|software/i.test(r.gpu.renderer);
    if (!soft && r.gpu.idleFps > 45) return { ...r, mode: 'headless' };
    console.warn(`headless: renderer "${r.gpu.renderer}", ${r.gpu.idleFps.toFixed(0)} fps; falling back to a headed window`);
    await r.browser.close();
  }
  return { ...(await openPage(false)), mode: 'headed (window at x=2000)' };
}

/** Telemetry: one record per animation frame, pushed into an array we pull at the end. */
function installTelemetry() {
  const T = (window.__telemetry = { on: false, rows: [] });
  const tick = () => {
    if (T.on) {
      const i = window.__journey.info();
      const c = i.cam;
      T.rows.push([performance.timeOrigin + performance.now(), scrollY, i.progress, c.s,
        c.pos[0], c.pos[1], c.pos[2], c.dir[0], c.dir[1], c.dir[2], i.alt]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const header = (page) => page.evaluate(() => ({
  innerHeight, innerWidth,
  scrollMax: document.documentElement.scrollHeight - innerHeight,
  chapters: [...document.querySelectorAll('[data-chapter]')].map((e) => ({
    id: e.dataset.chapter, top: Math.round(e.getBoundingClientRect().top + scrollY), height: e.offsetHeight })),
  anchors: window.__journey.info().anchors,
}));

/** Moves the page instantly (outside the recording) and lets the camera spring arrive. */
async function jumpTo(page, y, settle = 4000) {
  await page.evaluate((y) => { window.scrollTo(0, y); }, Math.round(y));
  await sleep(settle);
}

// ---------------------------------------------------------------- input patterns
async function notches(page, n, spacing, dy = 100) {
  for (let k = 0; k < n; k++) {
    const t = Date.now();
    await page.mouse.wheel(0, dy);
    const rest = spacing - (Date.now() - t);
    if (rest > 0) await sleep(rest);
  }
}
/** A reader's mouse wheel: a burst of 3-6 notches, a pause to look, repeat until `untilY` or `maxMs`. */
async function readUntil(page, untilY, maxMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const y = await page.evaluate(() => scrollY);
    if (y >= untilY - 2) break;
    await notches(page, Math.round(between(3, 6)), 60);
    await sleep(between(600, 1500));
  }
}

const SCRIPTS = {
  async steady(page, h) {
    const from = Number(args.from ?? 0), to = Number(args.to ?? 1);
    if (from > 0) await jumpTo(page, from * h.scrollMax);
    return async () => { await readUntil(page, to * h.scrollMax, Number(args.max ?? 240) * 1000); await sleep(2500); };
  },
  async opening(page, h) {
    return async () => { await readUntil(page, 0.15 * h.scrollMax, 240_000); await sleep(2500); };
  },
  async flick(page, h) {
    const z = h.chapters.find((c) => c.id === 'zermatt');
    if (!z) throw new Error('no [data-chapter=zermatt] on the page');
    await jumpTo(page, Math.max(0, z.top - 1.5 * h.innerHeight));
    return async () => {
      await sleep(1000);
      for (let k = 0; k < 3; k++) { await notches(page, 20, 16); await sleep(2000); }
      for (let k = 0; k < 2; k++) { await notches(page, 20, 16, -100); await sleep(2000); }
      await sleep(1000);
    };
  },
  async jump(page) {
    return async () => {
      await sleep(1000);
      await page.keyboard.press('End'); await sleep(5000);
      await page.keyboard.press('Home'); await sleep(5000);
    };
  },
  async drag(page, h) {
    // a gap with no card: the pointer-down target must not be a card, link or control (Stage.tsx's `blocked`)
    const pick = () => page.evaluate(({ W, H }) => {
      const blocked = (e) => !e || !!e.closest('a, button, input, textarea, select, label, article, [data-nodrag]');
      for (const fy of [0.5, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75]) {
        const y = Math.round(H * fy), xs = [0.2, 0.35, 0.5, 0.65, 0.8].map((f) => Math.round(W * f));
        if (xs.every((x) => !blocked(document.elementFromPoint(x, y)))) return y;
      }
      return null;
    }, { W, H });
    let y = await pick();
    for (let k = 0; y == null && k < 20; k++) { await jumpTo(page, (await page.evaluate(() => scrollY)) + h.innerHeight * 0.5, 1500); y = await pick(); }
    if (y == null) throw new Error('no card-free row found for the drag');
    await page.mouse.move(W * 0.8, y);
    await sleep(500);
    return async () => {
      await sleep(1000);
      const x0 = W * 0.8, x1 = W * 0.2, steps = 48, t0 = Date.now();
      await page.mouse.down();
      for (let k = 1; k <= steps; k++) {
        await page.mouse.move(x0 + ((x1 - x0) * k) / steps, y);
        const rest = t0 + (800 * k) / steps - Date.now();
        if (rest > 0) await sleep(rest);
      }
      await page.mouse.up();
      await sleep(2000);
      const t1 = Date.now();
      while (Date.now() - t1 < 3000) { await notches(page, Math.round(between(3, 6)), 60); await sleep(between(600, 1000)); }
      await sleep(2500);
    };
  },
};

// ---------------------------------------------------------------- recording
async function record(name, { page, gpu, mode }) {
  // fresh page state for each scenario
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__journey?.ready && window.__journey.info()?.hornReady, null, { timeout: 180_000 });
  await page.mouse.move(W / 2, H / 2);
  await sleep(3000); // the print-run intro
  await page.evaluate(installTelemetry);
  const h = await header(page);
  const run = await SCRIPTS[name](page, h);

  const framesDir = path.join(OUT, `${name}-frames`);
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const file = path.join(framesDir, `${String(frames.length).padStart(6, '0')}.jpg`);
    frames.push({ file, ts: metadata.timestamp });
    fs.writeFile(file, Buffer.from(data, 'base64'), () => {});
  });

  const t0 = await page.evaluate(() => { window.__telemetry.on = true; return (performance.timeOrigin + performance.now()) / 1000; });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  console.log(`[${name}] recording...`);
  const tStart = Date.now();
  await run();
  const tEnd = (await page.evaluate(() => { window.__telemetry.on = false; return (performance.timeOrigin + performance.now()) / 1000; }));
  await cdp.send('Page.stopScreencast');
  await sleep(300);
  await cdp.detach();
  const rows = await page.evaluate(() => { const r = window.__telemetry.rows; window.__telemetry.rows = []; return r; });
  console.log(`[${name}] ${((Date.now() - tStart) / 1000).toFixed(1)} s, ${frames.length} screencast frames, ${rows.length} rAF samples`);

  // page frame pacing
  const dts = rows.slice(1).map((r, i) => r[0] - rows[i][0]).sort((a, b) => a - b);
  const q = (f) => dts[Math.min(dts.length - 1, Math.floor(f * dts.length))] ?? 0;
  const pageFps = { mean: dts.length / (dts.reduce((a, b) => a + b, 0) / 1000), p50ms: q(0.5), p95ms: q(0.95), maxms: q(1),
    over33ms: dts.filter((d) => d > 33.4).length };
  const shotGaps = frames.slice(1).map((f, i) => f.ts - frames[i].ts);
  const capture = { frames: frames.length, meanFps: frames.length / Math.max(1e-3, tEnd - t0), maxGapMs: Math.max(0, ...shotGaps) * 1000 };

  const tel = {
    scenario: name, url: URL_BASE, mode, gpu, viewport: { width: W, height: H, dpr: 1 }, t0Epoch: t0, duration: tEnd - t0,
    ...h, pageFps, capture,
    columns: ['t', 'scrollY', 'progress', 's', 'x', 'y', 'z', 'dx', 'dy', 'dz', 'alt'],
    rows: rows.map((r) => [+(r[0] / 1000 - t0).toFixed(4), Math.round(r[1] * 10) / 10, +r[2].toFixed(7), +r[3].toFixed(2),
      +r[4].toFixed(2), +r[5].toFixed(2), +r[6].toFixed(2), +r[7].toFixed(5), +r[8].toFixed(5), +r[9].toFixed(5), Math.round(r[10])]),
  };
  fs.writeFileSync(path.join(OUT, `${name}.telemetry.json`), JSON.stringify(tel));

  // constant-frame-rate video from the timestamped frames: each frame is held until the next one arrived
  const list = [];
  const dur = tEnd - t0;
  for (let i = 0; i < frames.length; i++) {
    const start = i === 0 ? 0 : frames[i].ts - t0;
    const end = i + 1 < frames.length ? frames[i + 1].ts - t0 : dur;
    if (end - start <= 0) continue;
    list.push(`file '${frames[i].file}'`, `duration ${(end - start).toFixed(5)}`);
  }
  if (frames.length) list.push(`file '${frames[frames.length - 1].file}'`);
  const listFile = path.join(framesDir, 'list.txt');
  fs.writeFileSync(listFile, list.join('\n'));
  const mp4 = path.join(OUT, `${name}.mp4`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
    '-vf', `fps=${FPS},scale=${W}:${H}`, '-t', dur.toFixed(3), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20',
    '-preset', 'fast', '-movflags', '+faststart', mp4]);
  if (!args['keep-frames']) fs.rmSync(framesDir, { recursive: true, force: true });
  console.log(`[${name}] page ${pageFps.mean.toFixed(1)} fps (p95 ${pageFps.p95ms.toFixed(1)} ms, ${pageFps.over33ms} frames > 33 ms), ` +
    `capture ${capture.meanFps.toFixed(1)} fps (max gap ${capture.maxGapMs.toFixed(0)} ms)`);
  console.log(`[${name}] wrote ${mp4}`);
}

const ctx = await launch();
console.log(`browser: ${ctx.mode}; WebGL renderer: ${ctx.gpu.renderer}; idle ${ctx.gpu.idleFps.toFixed(1)} fps`);
try {
  for (const s of wanted) await record(s, ctx);
} finally {
  await ctx.browser.close();
}

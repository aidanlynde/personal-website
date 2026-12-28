// The first frame, shown until WebGL is up: a picture of the opening view in each season and shape, and the shape of its
// sky, which masks the HTML heading so the name stands behind the mountains from the start (tour.module.css, .opening).
//   JOURNEY_URL=http://localhost:3000/ node journey-tools/opening.mjs [outdir]
import { chromium } from 'playwright';
import sharp from 'sharp';

const URL = process.env.JOURNEY_URL || 'http://localhost:3000/', out = process.argv[2] ?? 'public/journey';
const SHAPES = { landscape: [1600, 1000], wide: [1760, 900], portrait: [490, 940] };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function shoot(shape, season) {
  const [width, height] = SHAPES[shape];
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${URL}?t=3&dpr=1&season=${season}`, { timeout: 60000 });
  await page.waitForFunction(() => window.__journey?.ready && window.__journey.hornReady, null, { timeout: 100000 });
  await page.waitForTimeout(1500); // the mist and the season settle
  await page.addStyleTag({ content: '[data-tour-only], footer, nextjs-portal { visibility: hidden !important; } [data-tour-only] * { visibility: hidden !important; }' });
  const frame = async (ink) => {
    await page.evaluate(async (ink) => {
      const w = window.__journey.game.world;
      if (ink) { const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8); w.setWord(c); }
      for (const [k, v] of [['wordInk', ink], ['wordDrop', 0], ['wordSpan', 1]]) Object.defineProperty(w, k, { get: () => v, set() {}, configurable: true });
      for (let i = 0; i < 3; i++) await window.__journey.frame();
    }, ink);
    return page.screenshot();
  };
  const plain = await frame(0);
  await sharp(plain).webp({ quality: 74 }).toFile(`${out}/${season}-${shape}.webp`);
  if (season === 'winter') {
    // where a word covering the whole view would show is sky
    const raw = (png) => sharp(png).removeAlpha().raw().toBuffer();
    const a = await raw(plain), b = await raw(await frame(1)), mask = Buffer.alloc(width * height * 4, 255);
    for (let i = 0; i < width * height; i++) mask[i * 4 + 3] = Math.abs(a[i * 3] - b[i * 3]) + Math.abs(a[i * 3 + 1] - b[i * 3 + 1]) > 30 ? 255 : 0;
    const alpha = await sharp(mask, { raw: { width, height, channels: 4 } }).extractChannel(3).median(3).raw().toBuffer();
    for (let i = 0; i < width * height; i++) mask[i * 4 + 3] = alpha[i];
    await sharp(mask, { raw: { width, height, channels: 4 } }).webp({ quality: 50, alphaQuality: 90 }).toFile(`${out}/sky-${shape}.webp`);
  }
  await page.close();
}
for (const shape of Object.keys(SHAPES)) await Promise.all(['winter', 'summer'].map((season) => shoot(shape, season)));
await browser.close();

import { chromium } from 'playwright';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const d = fs.readdirSync(cache).filter((x) => x.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe });
const pg = await b.newPage();
const [A, B] = process.argv.slice(2);
for (const f of fs.readdirSync(A).filter((f) => f.endsWith('.jpg')).sort()) {
  const a = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(A, f)).toString('base64');
  const c = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(B, f)).toString('base64');
  const r = await pg.evaluate(async ([a, c]) => {
    const load = (s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = s; });
    const [ia, ic] = await Promise.all([load(a), load(c)]);
    const w = ia.width, h = ia.height;
    const get = (i) => { const cv = new OffscreenCanvas(w, h); const g = cv.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, w, h).data; };
    const pa = get(ia), pc = get(ic);
    // the card column: left of x=900, under the top HUD row
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 70; y < h - 40; y++) for (let x = 0; x < 900; x++) {
      const k = (y * w + x) * 4;
      const dd = Math.abs(pa[k] - pc[k]) + Math.abs(pa[k + 1] - pc[k + 1]) + Math.abs(pa[k + 2] - pc[k + 2]);
      if (dd > 90) { n++; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    }
    return { n, box: n ? [x0, y0, x1, y1] : null };
  }, [a, c]);
  console.log(f, JSON.stringify(r));
}
await b.close();

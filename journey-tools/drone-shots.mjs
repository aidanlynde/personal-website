// Contact sheet of the tour camera at given trail distances: node journey-tools/drone-shots.mjs 3000,9500,... [out.jpg]
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const list = (process.argv[2] || '3000,9500,15000,19000,21000,22000').split(',').map(Number);
const out = process.argv[3] || 'journey-shots/drone-sheet.jpg';
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu'] });
const pg = await b.newPage({ viewport: { width: 1280, height: 800 } });
await pg.goto(process.env.JOURNEY_URL || 'http://localhost:3001/journey');
await pg.waitForFunction(() => window.__journey?.ready, null, { timeout: 90000 });
await pg.waitForFunction(() => window.__journey.hornReady, null, { timeout: 90000 }).catch(() => {});
fs.mkdirSync('journey-shots/drone', { recursive: true });
const files = [];
for (const s of list) {
  await pg.evaluate((m) => window.__journey.setS(m), s);
  await pg.waitForTimeout(1500);
  const f = `journey-shots/drone/s${s}.jpg`;
  await pg.screenshot({ path: f, quality: 60 });
  files.push(f);
}
await b.close();
const inputs = files.flatMap((f) => ['-i', f]);
const n = files.length, cols = 2, rows = Math.ceil(n / cols);
const layout = files.map((_, i) => `${(i % cols) ? 'w0' : '0'}_${Array.from({ length: Math.floor(i / cols) }, () => 'h0').join('+') || '0'}`).join('|');
if (n % cols) { inputs.push('-i', files[n - 1]); }
const m = n + (n % cols);
execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', `${Array.from({ length: m }, (_, i) => `[${i}]scale=640:-1[v${i}]`).join(';')};${Array.from({ length: m }, (_, i) => `[v${i}]`).join('')}xstack=inputs=${m}:layout=${layout}${n % cols ? `|w0_${Array.from({ length: rows - 1 }, () => 'h0').join('+') || '0'}` : ''}`, out]);
console.log('wrote', out);

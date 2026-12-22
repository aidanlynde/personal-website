// Screenshots of the live app at chosen moments: node scripts/shots.mjs [url]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://localhost:3100/';
const out = new URL('../shots/', import.meta.url).pathname;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
async function open(viewport, opts = {}) {
  const p = await browser.newPage({ viewport, deviceScaleFactor: 1, ...opts });
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto(url);
  await p.waitForFunction(() => window.__snowbunny, null, { timeout: 30000 });
  await p.waitForTimeout(3000);
  return p;
}
const shot = async (p, name, wait = 900) => { await p.waitForTimeout(wait); await p.screenshot({ path: out + name + '.png' }); };
const only = process.argv[3];
const sizes0 = { desktop: [{ width: 1280, height: 800 }, {}], phone: [{ width: 390, height: 844 }, { isMobile: true, hasTouch: true }] };
const sizes = Object.fromEntries(Object.entries(sizes0).filter(([k]) => !only || k === only));
for (const [name, [vp, o]] of Object.entries(sizes)) {
  const p = await open(vp, o);
  await shot(p, `${name}-1-title`, 0);
  await (name === 'phone' ? p.tap('text=Drop in') : p.click('text=Drop in'));
  await p.evaluate(() => window.__snowbunny.autopilot(6));
  await shot(p, `${name}-2-glide`);
  await p.evaluate(() => window.__snowbunny.autopilotUntil(r => r.phase === 'ski' && r.k.pos[2] < -60));
  await shot(p, `${name}-3-ski`);
  await p.evaluate(() => window.__snowbunny.autopilotUntil(r => !!r.k.takeoff && r.k.air > 0.45, true));
  await shot(p, `${name}-4-air`, 300);
  await p.evaluate(() => window.__snowbunny.autopilotUntil(r => r.k.pos[2] < -r.course.length + 25));
  // the last metres through the real frame loop, so the results card opens
  await p.evaluate(() => { const g = window.__snowbunny; const { pilot } = g; g.input.state.boost = true; });
  await p.waitForFunction(() => window.__snowbunny.run.phase === 'finished', null, { timeout: 60000 });
  await shot(p, `${name}-5-finish`, 600);
  await p.waitForSelector('.results', { timeout: 20000 });
  await shot(p, `${name}-6-results`, 1500);
  console.log(name, await p.evaluate(() => { const r = window.__snowbunny.run; return { phase: r.phase, t: r.time.toFixed(1), score: r.score }; }));
}
console.log('errors', errors.slice(0, 10));
await browser.close();

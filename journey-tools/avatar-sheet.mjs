// Avatar contact sheet: every activity and key pose, close up, in the print.
//   node journey-tools/avatar-sheet.mjs [--s 9300] [--season winter] [--only bike,ski] [--out journey-shots/avatar]
// Enters Explore mode, freezes the player where it spawned, and for each pose sets avatar.debugPose and a fixed
// camera around the figure, then composes the tiles into one sheet (sheet-<season>.png) and prints console errors.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const URL = process.env.JOURNEY_URL || 'http://localhost:3001/journey';
const out = arg('out', 'journey-shots/avatar');
const season = arg('season', 'summer');
const only = arg('only') ? arg('only').split(',') : null;
fs.mkdirSync(out, { recursive: true });
const cache = path.join(os.homedir(), 'Library/Caches/ms-playwright');
const chromeDir = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().pop();
const exe = path.join(cache, chromeDir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');

// [name, debugPose (dy lifts pos above the spawn point; back puts the rope partner below), camera {az from the
// figure's front, el, dist, h target height}, settle ms]
const W = season === 'winter';
const poses = [
  ['idle', { activity: 'foot', speed: 0 }, {}],
  ['walk', { activity: 'foot', speed: 1.8, phase: 1.1 }, {}],
  ['run', { activity: 'foot', speed: 6, phase: 0.9, roll: 0.15 }, {}],
  ['hop', { activity: 'foot', speed: 2, airborne: true, dy: 0.6 }, {}],
  ...(W ? [
    ['ski', { activity: 'ski', speed: 9, crouch: 0.25 }, { az: 0.7 }],
    ['carve', { activity: 'ski', speed: 12, crouch: 0.35, steer: 0.8, roll: 0.65 }, { az: 0.5 }],
    ['tuck', { activity: 'ski', speed: 18, crouch: 1 }, { az: 1.3 }],
    ['skid', { activity: 'ski', speed: 6, crouch: 0.5, brake: 1, steer: 0.6 }, { az: 0.5 }],
    ['ski air', { activity: 'ski', speed: 10, crouch: 0.3, airborne: true, dy: 0.9, pitch: -0.2 }, { az: 1.2 }],
    ['ski back', { activity: 'ski', speed: 10, crouch: 0.3, steer: -0.5, roll: -0.4 }, { az: 3.0, el: 0.3, dist: 6 }],
  ] : [
    ['bike', { activity: 'bike', speed: 5, phase: 0.8, crouch: 0.15 }, { az: 1.45 }],
    ['bike stand', { activity: 'bike', speed: 10, phase: Math.PI, crouch: 0.45, roll: 0.35, steer: 0.25 }, { az: 0.8 }],
    ['bike brake', { activity: 'bike', speed: 6, phase: Math.PI, crouch: 0.45, brake: 1 }, { az: 1.6 }],
    ['bike tuck', { activity: 'bike', speed: 14, phase: Math.PI, crouch: 0.95 }, { az: 2.4, el: 0.25 }],
    ['bike chase', { activity: 'bike', speed: 8, phase: 0.5, crouch: 0.2, roll: -0.3, steer: -0.3 }, { az: 3.0, el: 0.25, dist: 6.5 }],
  ]),
  ['glide run', { activity: 'glide', speed: 4, phase: 0.7, airborne: false, wing: { bank: 0, brakeL: 0, brakeR: 0, open: 0.45 } }, { az: 1.5, dist: 15, h: 2.5, el: 0.15 }],
  ['glide', { activity: 'glide', speed: 10, airborne: true, dy: 40, roll: 0.25, wing: { bank: 0.28, brakeL: 0, brakeR: 0.5, open: 1 } }, { az: 2.7, dist: 21, h: 4.2, el: 0.08 }],
  ['glide pilot', { activity: 'glide', speed: 10, airborne: true, dy: 40, roll: 0.15, wing: { bank: 0.15, brakeL: 0.1, brakeR: 0.5, open: 1 } }, { az: 0.8, dist: 4, h: 1.0, el: 0.1 }],
  ['flare', { activity: 'glide', speed: 6, airborne: true, dy: 1.4, wing: { bank: 0, brakeL: 1, brakeR: 1, open: 1 } }, { az: 1.6, dist: 6, h: 1.2 }],
  ['climb', { activity: 'climb', reach: 1.0, back: 6, uphill: true, steep: 0.75 }, { az: 2.2, dist: 6, h: 0.6, el: 0.35 }],
  ['climb side', { activity: 'climb', reach: 2.6, back: 6, uphill: true, steep: 0.75 }, { az: 1.5, dist: 5.5, h: 0.6, el: 0.15 }],
  ['roped', { activity: 'climb', reach: 4.0, back: 6, uphill: true, steep: 0.75 }, { az: 1.6, dist: 11, h: 0.8, el: 0.15, mid: true }],
  ['chair', { activity: 'lift', dy: 3, lift: { kind: 'chair_lift' } }, { az: 0.6, dist: 6, h: 0.6 }],
  ['gondola', { activity: 'lift', dy: 6, lift: { kind: 'gondola' } }, { az: 0.7, dist: 6.5, h: 1.6 }],
  ['t-bar', { activity: 'lift', lift: { kind: 't-bar' } }, { az: 1.0, dist: 6, h: 1.6 }],
  ['crash', { activity: W ? 'ski' : 'bike', speed: 6, crash: 0.3 }, { az: 1.5, dist: 6 }, 330],
  ['crashed', { activity: W ? 'ski' : 'bike', speed: 0, crash: 0.8 }, { az: 1.5, dist: 6 }, 1600],
  ['far', { activity: 'foot', speed: 1.8, phase: 1.1 }, { az: 2.8, dist: 40, el: 0.2, h: 1 }],
].filter(([n]) => !only || only.some((o) => n.startsWith(o)));

const b = await chromium.launch({ executablePath: exe, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
// the first-run controls card would cover the tiles
await pg.addInitScript(() => { localStorage.setItem('journey-explore-help', '1'); localStorage.setItem('journey-explore-teased', '1'); });
await pg.goto(URL + (W ? '?season=winter' : ''));
// (re)enter Explore at the spot and freeze the player there; the camera is ours. Other edits hot-reload the page
// (the Stage remounts in tour mode), so this runs again whenever the game is not ours any more.
async function ensure() {
  const ok = await pg.evaluate(() => { const g = window.__journey?.game; return !!g && g.mode === 'explore' && g.__av === true; }).catch(() => false);
  if (ok) return;
  await pg.waitForFunction(() => window.__journey?.ready && window.__journey.game, null, { timeout: 90000 });
  await pg.waitForTimeout(1500);
  await pg.evaluate((m) => window.__journey.setS(Number(m)), arg('s', W ? '1500' : '9300'));
  await pg.waitForTimeout(1500);
  await pg.keyboard.press('KeyE');
  await pg.waitForFunction(() => window.__journey.game.mode === 'explore', null, { timeout: 15000 });
  await pg.waitForTimeout(400);
  await pg.evaluate(() => {
    const g = window.__journey.game, cam = g.camera.update.bind(g.camera);
    g.player.update = () => {};
    g.camera.update = (...a) => window.__avCam || cam(...a);
    g.__av = true;
  });
  // tiles show the print only: hide the HUD, cards and maps (visibility is inherited, the canvas opts back in)
  await pg.addStyleTag({ content: '* { visibility: hidden !important } canvas { visibility: visible !important }' });
  // optionally hop to a checkpoint (e.g. --travel hut for the climb on real rock)
  if (arg('travel')) { await pg.evaluate((id) => window.__journey.game.travel(id, performance.now() / 1000), arg('travel')); await pg.waitForTimeout(3800); }
}
const tiles = [];
const ours = () => pg.evaluate(() => { const g = window.__journey?.game; return !!g && g.mode === 'explore' && g.__av === true; }).catch(() => false);
for (const [name, dp, cam, settle] of poses) for (let attempt = 0; attempt < 3; attempt++) {
  await ensure();
  await pg.evaluate(({ dp, cam }) => {
    const g = window.__journey.game, ps = g.player.state, base = ps.pose;
    let p0 = ps.pos;
    // the climb wants real ridge steepness: the spot within 200 m nearest to dp.steep radians of slope
    if (dp.steep) {
      let best = null, bd = Infinity;
      for (let i = -20; i <= 20; i++) for (let j = -20; j <= 20; j++) {
        const x = p0[0] + i * 10, z = p0[2] + j * 10, nn = g.ground.normalAt(x, z);
        const d = Math.abs(Math.atan(Math.hypot(nn[0], nn[2]) / nn[1]) - dp.steep) + Math.hypot(i, j) * 0.002;
        if (d < bd) { bd = d; best = [x, g.ground.groundAt(x, z), z]; }
      }
      p0 = best;
    }
    let yaw = base.yaw, pitch = dp.pitch ?? 0;
    // up the fall line here (the climb), at the slope's own steepness
    const n = g.ground.normalAt(p0[0], p0[2]);
    if (dp.uphill) { yaw = Math.atan2(-n[0], n[2]); pitch = Math.atan(Math.hypot(n[0], n[2]) / n[1]); }
    const pos = [p0[0], p0[1] + (dp.dy || 0), p0[2]];
    const f = [Math.sin(yaw), 0, -Math.cos(yaw)];
    const pose = { ...dp, pos, yaw, pitch };
    delete pose.dy; delete pose.back; delete pose.uphill; delete pose.steep;
    if (dp.lift) pose.lift = { ...dp.lift, yaw };
    if (dp.activity === 'climb') {
      const bx = pos[0] - f[0] * dp.back * Math.cos(pitch), bz = pos[2] - f[2] * dp.back * Math.cos(pitch);
      pose.climb = { reach: dp.reach, partner: [bx, g.ground.groundAt(bx, bz), bz] };
    }
    pose.crash = dp.crash || 0;
    for (const k of ['airborne']) if (!(k in pose)) pose[k] = false;
    for (const k of ['speed', 'phase', 'crouch', 'steer', 'brake', 'roll']) if (!(k in pose)) pose[k] = 0;
    if (!pose.wing) pose.wing = undefined;
    g.avatar.debugPose = pose;
    // camera: az from the figure's front, turning toward its right
    const az = cam.az ?? 0.6, el = cam.el ?? 0.12, dist = cam.dist ?? 5, h = cam.h ?? 0.95;
    const a = yaw + Math.PI + az;
    const back = [Math.sin(a), 0, -Math.cos(a)];
    const c = cam.mid && pose.climb ? pose.climb.partner.map((v, i) => (v + pos[i]) / 2) : pos;
    const t = [c[0], c[1] + h, c[2]];
    const cp = [t[0] - back[0] * dist * Math.cos(el), t[1] + dist * Math.sin(el), t[2] - back[2] * dist * Math.cos(el)];
    const d = [t[0] - cp[0], t[1] - cp[1], t[2] - cp[2]], l = Math.hypot(...d);
    window.__avCam = { pos: cp, dir: d.map((v) => v / l), up: [0, 1, 0], fovY: (40 * Math.PI) / 180, near: 0.1, far: 90000 };
  }, { dp, cam });
  // a crash starts its tumble timer when crash goes positive: clear it first so each crash shot starts fresh
  await pg.waitForTimeout(settle ?? 900);
  const buf = await pg.screenshot({ clip: { x: 420, y: 150, width: 600, height: 600 }, type: 'jpeg', quality: 82 });
  if (!(await ours())) { console.log('reloaded during', name, '- again'); continue; }
  fs.writeFileSync(`${out}/${season}-${name.replace(/ /g, '-')}.jpg`, buf);
  tiles.push([name, buf.toString('base64')]);
  if (dp.crash) { await pg.evaluate(() => { window.__journey.game.avatar.debugPose = { crash: 0 }; }); await pg.waitForTimeout(600); }
  break;
}

// triangles per avatar mesh (whether shown or not), to keep an eye on the budget
const tri = await pg.evaluate(() => {
  const r = [];
  window.__journey.game.avatar.object.traverse((o) => { if (o.isMesh && !o.isLineSegments) { const g = o.geometry; r.push(Math.round((g.index ? g.index.count : g.attributes.position.count) / 3)); } });
  return r.join(' ');
});
const cols = 4;
const html = `<body style="margin:0;background:#222;font:14px monospace;color:#eee">
<div style="display:grid;grid-template-columns:repeat(${cols},300px);gap:4px;padding:4px">
${tiles.map(([n, d]) => `<div><img src="data:image/jpeg;base64,${d}" width=300 height=300 style="display:block"><div style="padding:2px 4px">${n}</div></div>`).join('')}
</div></body>`;
const sheet = await b.newPage({ viewport: { width: cols * 304 + 4, height: 400 } });
await sheet.setContent(html);
await sheet.waitForTimeout(300);
await sheet.screenshot({ path: `${out}/sheet-${season}.png`, fullPage: true });
console.log('tiles', tiles.length, '->', `${out}/sheet-${season}.png`, ' triangles per mesh:', tri);
console.log('errors', errors.length ? errors.slice(0, 8) : 'none');
await b.close();

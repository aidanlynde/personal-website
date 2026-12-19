// Analyses a /journey recording (from record.mjs) for pacing and glitches.
//
//   node journey-tools/motion.mjs journey-shots/rec/opening.mp4 [--telemetry path.json] [--top 10]
//
// Writes next to the video: <name>.motion.csv (per video frame: t, motion energy, scroll velocity, camera speed,
// camera angular speed, scrollY, chapter), <name>.chart.png (motion / camera speed / scroll velocity over time,
// chapter and camera-stretch boundaries, glitch marks) and <name>.sheet[-N].png (a frame every 0.5 s with its
// time and chapter burnt in). Prints a summary with the top glitch candidates.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const argv = process.argv.slice(2);
const args = { _: [] };
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  else args._.push(argv[i]);
}
const video = args._[0];
if (!video) { console.error('usage: node journey-tools/motion.mjs <video.mp4> [--telemetry file.json] [--top 10]'); process.exit(1); }
const FFMPEG = fs.existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const base = video.replace(/\.mp4$/i, '');
const name = path.basename(base);
const telFile = args.telemetry ?? `${base}.telemetry.json`;
const tel = fs.existsSync(telFile) ? JSON.parse(fs.readFileSync(telFile, 'utf8')) : null;
const TOP = Number(args.top ?? 10);

// ---------------------------------------------------------------- video: motion energy per frame
const probe = execFileSync(FFMPEG.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0',
  '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', video]).toString().trim();
const [fn, fd] = probe.split('/').map(Number);
const vfps = fn / (fd || 1);
const MW = 160, MH = 90;
const gray = execFileSync(FFMPEG, ['-v', 'error', '-i', video, '-vf', `scale=${MW}:${MH}:flags=area,format=gray`,
  '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
const nF = Math.floor(gray.length / (MW * MH));
const motion = new Float64Array(nF);
for (let f = 1; f < nF; f++) {
  const a = (f - 1) * MW * MH, b = f * MW * MH;
  let sum = 0;
  for (let k = 0; k < MW * MH; k++) sum += Math.abs(gray[b + k] - gray[a + k]);
  motion[f] = sum / (MW * MH);
}
// a 30 fps frame that repeats its predecessor (the screencast delivered nothing new in that 33 ms) reads as ~0
// between two moving frames; for spike statistics, fill those from their neighbours
const motionA = Float64Array.from(motion);
let dupFrames = 0;
for (let f = 2; f < nF - 1; f++) {
  if (motion[f] < 0.4 && motion[f - 1] > 2 && motion[f + 1] > 2) { motionA[f] = (motion[f - 1] + motion[f + 1]) / 2; dupFrames++; }
}
const duration = nF / vfps;
const tOf = (f) => f / vfps;

// ---------------------------------------------------------------- telemetry
const median = (xs) => { const s = xs.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const rows = tel?.rows ?? [];
const C = tel ? Object.fromEntries(tel.columns.map((c, i) => [c, i])) : {};
const chapters = tel?.chapters ?? [];
const chapterAt = (y) => {
  if (!tel) return '';
  const probeY = y + tel.innerHeight * 0.5;
  let id = chapters[0]?.id ?? '';
  for (const c of chapters) if (c.top <= probeY) id = c.id;
  return id;
};
const anchors = tel?.anchors ?? {};
const STRETCHES = [['lake', 0], ['shore', anchors.shore], ['town', anchors.town0], ['valley', anchors.town1],
  ['base', anchors.base], ['ridge', anchors.ridge]].filter(([, s]) => Number.isFinite(s));
const stretchAt = (s) => { let id = 'lake'; for (const [n, a] of STRETCHES) if (s >= a) id = n; return id; };
const angle = (r0, r1) => {
  const d = r0[C.dx] * r1[C.dx] + r0[C.dy] * r1[C.dy] + r0[C.dz] * r1[C.dz];
  const n = Math.hypot(r0[C.dx], r0[C.dy], r0[C.dz]) * Math.hypot(r1[C.dx], r1[C.dy], r1[C.dz]);
  return (Math.acos(Math.max(-1, Math.min(1, d / (n || 1)))) * 180) / Math.PI;
};
/** index of the last telemetry row with t <= x */
const rowAt = (x) => { let lo = 0, hi = rows.length - 1; if (!rows.length || rows[0][0] > x) return -1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (rows[m][0] <= x) lo = m; else hi = m - 1; } return lo; };

// per video frame: velocities over the telemetry samples inside that frame's interval
const per = [];
for (let f = 0; f < nF; f++) {
  const t = tOf(f);
  const rec = { t, motion: motion[f], scrollVel: NaN, camSpeed: NaN, camAng: NaN, scrollY: NaN, s: NaN, chapter: '', stretch: '' };
  if (rows.length) {
    const i1 = rowAt(t), i0 = rowAt(t - 1 / vfps);
    if (i1 >= 0) {
      const r1 = rows[i1];
      rec.scrollY = r1[C.scrollY]; rec.s = r1[C.s]; rec.chapter = chapterAt(r1[C.scrollY]); rec.stretch = stretchAt(r1[C.s]);
      const r0 = rows[Math.max(0, i0 === i1 ? i1 - 1 : i0)];
      const dt = r1[C.t] - r0[C.t];
      if (dt > 1e-4) {
        rec.scrollVel = (r1[C.scrollY] - r0[C.scrollY]) / dt;
        rec.camSpeed = (r1[C.s] - r0[C.s]) / dt;
        rec.camAng = angle(r0, r1) / dt;
        for (let k = Math.max(1, i0); k <= i1; k++) if (Math.abs(rows[k][C.s] - rows[k - 1][C.s]) > 150) rec.teleport = true;
      }
    }
  }
  per.push(rec);
}

// ---------------------------------------------------------------- glitch candidates
const events = [];
const where = (t) => {
  const i = rowAt(t);
  if (i < 0) return { scrollY: NaN, chapter: '', s: NaN, stretch: '' };
  const r = rows[i];
  return { scrollY: r[C.scrollY], chapter: chapterAt(r[C.scrollY]), s: r[C.s], stretch: stretchAt(r[C.s]) };
};
// 1) motion spikes: > 4x the median of the surrounding second (and visibly above the noise floor)
const half = Math.round(vfps / 2);
for (let f = 2; f < nF; f++) {
  const win = Array.from(motionA.slice(Math.max(1, f - half), Math.min(nF, f + half + 1)));
  const med = median(win);
  const ratio = motionA[f] / Math.max(med, 0.15);
  if (ratio > 4 && motionA[f] > 1.5) events.push({ t: tOf(f), kind: 'motion spike', score: ratio, detail: `motion ${motionA[f].toFixed(1)} vs local median ${med.toFixed(2)} (${ratio.toFixed(1)}x)` });
}
if (rows.length > 2) {
  const v = rows.map((r, i) => (i ? (r[C.s] - rows[i - 1][C.s]) / Math.max(1e-3, r[C.t] - rows[i - 1][C.t]) : 0));
  const dv = v.map((x, i) => (i > 1 ? Math.abs(x - v[i - 1]) : 0));
  for (let i = 1; i < rows.length; i++) {
    const dt = rows[i][C.t] - rows[i - 1][C.t];
    const ds = rows[i][C.s] - rows[i - 1][C.s];
    // 2) teleports
    if (Math.abs(ds) > 150) events.push({ t: rows[i][C.t], kind: 'camera teleport', score: 10 + Math.abs(ds) / 50, detail: `s jumped ${ds.toFixed(0)} m in one frame (${(dt * 1000).toFixed(0)} ms)` });
    // 3) frame stalls
    if (dt > 0.05) events.push({ t: rows[i][C.t], kind: 'frame stall', score: dt / 0.0167, detail: `${(dt * 1000).toFixed(0)} ms between frames (camera moved ${ds.toFixed(1)} m)` });
    // 4) jerk: camera speed changes abruptly relative to how it has been changing
    const afterTeleport = i > 1 && Math.abs(rows[i - 1][C.s] - rows[i - 2][C.s]) > 150;
    if (i > 1 && Math.abs(ds) <= 150 && dt <= 0.05 && !afterTeleport) {
      const lo = rows.length ? rowAt(rows[i][C.t] - 0.5) : 0, hi = rowAt(rows[i][C.t] + 0.5);
      const med = median(dv.slice(Math.max(2, lo), hi + 1));
      const lim = Math.max(30, 6 * med);
      if (dv[i] > lim) events.push({ t: rows[i][C.t], kind: 'camera jerk', score: dv[i] / lim * 4, detail: `speed ${v[i - 1].toFixed(0)} -> ${v[i].toFixed(0)} m/s in one frame (local median change ${med.toFixed(1)})` });
    }
  }
  // 5) freezes: the camera's progress holds exactly still for >= 8 frames while the page is scrolling
  for (let i = 1; i < rows.length; ) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1][C.progress] === rows[i][C.progress]) j++;
    const dy = Math.abs(rows[j][C.scrollY] - rows[i][C.scrollY]), dur = rows[j][C.t] - rows[i][C.t];
    if (j - i >= 7 && dy > 40) {
      const nextDs = j + 1 < rows.length ? rows[j + 1][C.s] - rows[j][C.s] : 0;
      events.push({ t: rows[i][C.t], kind: 'camera freeze', score: 4 + dur * 10,
        detail: `camera held still ${(dur * 1000).toFixed(0)} ms (${j - i + 1} frames) while the page scrolled ${dy.toFixed(0)} px; then moved ${nextDs.toFixed(0)} m` });
    }
    i = j + 1;
  }
}
// merge clusters of the same kind (within 0.15 s), keeping the strongest
events.sort((a, b) => a.t - b.t);
const merged = [];
for (const e of events) {
  const prev = merged.findLast((m) => m.kind === e.kind && e.t - m.tEnd < 0.15);
  if (prev) { prev.tEnd = e.t; prev.n++; if (e.score > prev.score) Object.assign(prev, { score: e.score, detail: e.detail, t: e.t }); }
  else merged.push({ ...e, tStart: e.t, tEnd: e.t, n: 1 });
}
for (const m of merged) Object.assign(m, where(m.t));
const ranked = [...merged].sort((a, b) => b.score - a.score);

// ---------------------------------------------------------------- CSV
const csv = ['t,motion,scroll_px_s,cam_m_s,cam_deg_s,scrollY,s,chapter,stretch']
  .concat(per.map((r) => [r.t.toFixed(3), r.motion.toFixed(3), fmt(r.scrollVel, 0), fmt(r.camSpeed, 1), fmt(r.camAng, 2),
    fmt(r.scrollY, 0), fmt(r.s, 1), r.chapter, r.stretch].join(',')));
function fmt(x, d) { return Number.isFinite(x) ? x.toFixed(d) : ''; }
fs.writeFileSync(`${base}.motion.csv`, csv.join('\n'));

// ---------------------------------------------------------------- chart
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
async function chart() {
  const CW = 1800, L = 90, R = 30, top = 70, PH = 210, GAP = 46;
  const panels = [
    { key: 'motion', label: 'motion energy (mean |frame diff| at 160x90, 0-255; repeated capture frames filled)', color: '#1f6feb' },
    { key: 'camSpeed', label: 'camera speed along trail (m/s; clipped, ▲ = true value)', color: '#c2410c' },
    { key: 'scrollVel', label: 'scroll velocity (px/s; clipped, ▲ = true value)', color: '#15803d' },
  ];
  const CH = top + panels.length * (PH + GAP) + 30;
  const x = (t) => L + (t / duration) * (CW - L - R);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CW}" height="${CH}" font-family="Helvetica, Arial, sans-serif">
<rect width="100%" height="100%" fill="#fff"/>
<text x="${L}" y="28" font-size="20" font-weight="bold" fill="#111">${esc(name)} — ${duration.toFixed(1)} s` +
    (tel ? ` · page ${tel.pageFps.mean.toFixed(0)} fps · ${esc(tel.gpu.renderer.replace(/^ANGLE \(|\)$/g, ''))}` : '') + `</text>
<text x="${L}" y="50" font-size="13" fill="#555">grey lines: chapter (scroll) boundaries · dashed brown: camera reaches a trail stretch · red marks: glitch candidates (top ${TOP} numbered)</text>`;
  // boundaries over time
  const chapterMarks = [], stretchMarks = [];
  for (let f = 1; f < per.length; f++) {
    if (per[f].chapter && per[f].chapter !== per[f - 1].chapter) chapterMarks.push([per[f].t, per[f].chapter]);
    if (per[f].stretch && per[f].stretch !== per[f - 1].stretch) stretchMarks.push([per[f].t, per[f].stretch]);
  }
  panels.forEach((p, pi) => {
    const y0 = top + pi * (PH + GAP);
    const vals = per.map((r) => (p.key === 'motion' ? motionA[Math.round(r.t * vfps)] : r[p.key]));
    // robust range: teleports and stalls would flatten everything else, so clip at the 0.5/99.5 percentiles
    // (teleport frames excluded) and label the clipped excursions with their true value
    const fin = vals.filter((v, i) => Number.isFinite(v) && !per[i].teleport).sort((a, b) => a - b);
    const pq = (f) => fin[Math.min(fin.length - 1, Math.max(0, Math.floor(f * fin.length)))] ?? 0;
    let lo = Math.min(0, pq(0.005) * 1.15), hi = Math.max(1e-6, pq(0.995) * 1.15);
    if (p.key === 'motion') { lo = 0; hi = Math.max(2, Math.max(...fin) * 1.05); }
    if (lo === hi) hi = lo + 1;
    const clip = (v) => Math.max(lo, Math.min(hi, v));
    const y = (v) => y0 + PH - ((clip(v) - lo) / (hi - lo)) * PH;
    svg += `<rect x="${L}" y="${y0}" width="${CW - L - R}" height="${PH}" fill="#fafafa" stroke="#ccc"/>`;
    svg += `<text x="${L + 6}" y="${y0 - 8}" font-size="14" fill="${p.color}" font-weight="bold">${esc(p.label)}</text>`;
    for (let k = 0; k <= 4; k++) {
      const v = lo + ((hi - lo) * k) / 4;
      svg += `<line x1="${L}" x2="${CW - R}" y1="${y(v)}" y2="${y(v)}" stroke="#e5e5e5"/><text x="${L - 6}" y="${y(v) + 4}" font-size="11" text-anchor="end" fill="#666">${Math.abs(hi - lo) >= 50 ? v.toFixed(0) : v.toFixed(1)}</text>`;
    }
    if (lo < 0) svg += `<line x1="${L}" x2="${CW - R}" y1="${y(0)}" y2="${y(0)}" stroke="#999"/>`;
    for (const [t] of chapterMarks) svg += `<line x1="${x(t)}" x2="${x(t)}" y1="${y0}" y2="${y0 + PH}" stroke="#888" stroke-width="1.2"/>`;
    for (const [t] of stretchMarks) svg += `<line x1="${x(t)}" x2="${x(t)}" y1="${y0}" y2="${y0 + PH}" stroke="#a16207" stroke-dasharray="5 4"/>`;
    if (pi === 0) {
      for (const [t, id] of chapterMarks) svg += `<text x="${x(t) + 3}" y="${y0 + 13}" font-size="12" fill="#444">${esc(id)}</text>`;
      for (const [t, id] of stretchMarks) svg += `<text x="${x(t) + 3}" y="${y0 + PH - 6}" font-size="12" fill="#a16207">cam: ${esc(id)}</text>`;
    }
    let d = '', pen = false;
    vals.forEach((v, i) => {
      if (!Number.isFinite(v)) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(per[i].t).toFixed(1)},${y(v).toFixed(1)}`; pen = true;
    });
    svg += `<path d="${d}" fill="none" stroke="${p.color}" stroke-width="1.4"/>`;
    let lastLab = -1e9;
    vals.forEach((v, i) => {
      if (!Number.isFinite(v) || (v <= hi && v >= lo)) return;
      const peak = (i === 0 || Math.abs(v) >= Math.abs(vals[i - 1] ?? 0)) && (i + 1 >= vals.length || Math.abs(v) >= Math.abs(vals[i + 1] ?? 0));
      const px = x(per[i].t);
      if (!peak || px - lastLab < 40) return;
      lastLab = px;
      const up = v > hi;
      svg += `<text x="${px + 3}" y="${up ? y0 + 24 : y0 + PH - 16}" font-size="11" fill="${p.color}" font-weight="bold">${up ? '▲' : '▼'} ${Math.round(v)}</text>`;
    });
    ranked.slice(0, 40).forEach((e) => {
      svg += `<line x1="${x(e.t)}" x2="${x(e.t)}" y1="${y0 + PH - 10}" y2="${y0 + PH}" stroke="#dc2626" stroke-width="2"/>`;
    });
    if (pi === 0) ranked.slice(0, TOP).forEach((e, k) => { svg += `<text x="${x(e.t)}" y="${y0 + PH - 13}" font-size="11" fill="#dc2626" text-anchor="middle">${k + 1}</text>`; });
  });
  const yAxis = top + panels.length * (PH + GAP) - GAP + 18;
  const step = duration > 120 ? 10 : duration > 40 ? 5 : duration > 15 ? 2 : 1;
  for (let t = 0; t <= duration; t += step) svg += `<text x="${x(t)}" y="${yAxis}" font-size="11" text-anchor="middle" fill="#444">${t}s</text>`;
  svg += '</svg>';
  const out = `${base}.chart.png`;
  await sharp(Buffer.from(svg)).png().toFile(out);
  return out;
}

// ---------------------------------------------------------------- contact sheet
async function sheets() {
  const TW = 256, TH = 144, COLS = 8, PER = 96, LAB = 20, PAD = 4;
  const raw = execFileSync(FFMPEG, ['-v', 'error', '-i', video, '-vf', `fps=2,scale=${TW}:${TH}:flags=area,format=rgb24`,
    '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
  const n = Math.floor(raw.length / (TW * TH * 3));
  const outs = [];
  for (let p = 0; p * PER < n; p++) {
    const k0 = p * PER, k1 = Math.min(n, k0 + PER), cnt = k1 - k0;
    const rowsN = Math.ceil(cnt / COLS);
    const SW = COLS * (TW + PAD) + PAD, SH = rowsN * (TH + LAB + PAD) + PAD;
    const comps = [];
    let labels = `<svg xmlns="http://www.w3.org/2000/svg" width="${SW}" height="${SH}" font-family="Helvetica, Arial, sans-serif">`;
    for (let k = k0; k < k1; k++) {
      const i = k - k0, cx = PAD + (i % COLS) * (TW + PAD), cy = PAD + Math.floor(i / COLS) * (TH + LAB + PAD);
      comps.push({ input: raw.subarray(k * TW * TH * 3, (k + 1) * TW * TH * 3), raw: { width: TW, height: TH, channels: 3 }, left: cx, top: cy + LAB });
      const t = k * 0.5, w = where(t);
      const flag = ranked.slice(0, TOP).some((e) => Math.abs(e.t - t) < 0.25);
      labels += `<text x="${cx + 2}" y="${cy + 15}" font-size="13" fill="${flag ? '#dc2626' : '#111'}" font-weight="bold">${t.toFixed(1)}s</text>`;
      if (Number.isFinite(w.scrollY)) labels += `<text x="${cx + TW - 2}" y="${cy + 15}" font-size="11" fill="#555" text-anchor="end">${esc(w.chapter)} · y ${Math.round(w.scrollY)} · s ${Math.round(w.s)}</text>`;
      if (flag) labels += `<rect x="${cx - 1}" y="${cy + LAB - 1}" width="${TW + 2}" height="${TH + 2}" fill="none" stroke="#dc2626" stroke-width="3"/>`;
    }
    labels += '</svg>';
    comps.push({ input: Buffer.from(labels), left: 0, top: 0 });
    const out = n > PER ? `${base}.sheet-${p + 1}.png` : `${base}.sheet.png`;
    await sharp({ create: { width: SW, height: SH, channels: 3, background: '#fff' } }).composite(comps).png().toFile(out);
    outs.push(out);
  }
  return outs;
}

const chartFile = await chart();
const sheetFiles = await sheets();

// ---------------------------------------------------------------- summary
const pad = (s, n) => String(s).padEnd(n);
console.log(`\n== ${name}: ${duration.toFixed(1)} s, ${nF} frames @ ${vfps} fps`);
if (tel) {
  console.log(`   ${tel.mode}; ${tel.gpu.renderer}; page ${tel.pageFps.mean.toFixed(1)} fps (p50 ${tel.pageFps.p50ms.toFixed(1)} ms, p95 ${tel.pageFps.p95ms.toFixed(1)} ms, max ${tel.pageFps.maxms.toFixed(0)} ms, ${tel.pageFps.over33ms} frames > 33 ms); capture ${tel.capture.meanFps.toFixed(1)} fps, ${dupFrames} repeated video frames`);
  const sY = rows.map((r) => r[C.scrollY]), sS = rows.map((r) => r[C.s]);
  console.log(`   scroll ${Math.min(...sY).toFixed(0)}..${Math.max(...sY).toFixed(0)} of ${tel.scrollMax} px; camera s ${Math.min(...sS).toFixed(0)}..${Math.max(...sS).toFixed(0)} of ${Math.round(anchors.end ?? 0)} m`);
  for (const [label, key] of [['chapter (by scroll)', 'chapter'], ['camera stretch (by s)', 'stretch']]) {
    const groups = new Map();
    for (const r of per) if (r[key] && Number.isFinite(r.camSpeed)) {
      const g = groups.get(r[key]) ?? { n: 0, sum: 0, peak: 0, ang: 0, sec: 0 };
      g.n++; if (!r.teleport) { g.sum += Math.abs(r.camSpeed); g.peak = Math.max(g.peak, Math.abs(r.camSpeed)); g.ang = Math.max(g.ang, r.camAng || 0); } else g.tp = (g.tp ?? 0) + 1;
      groups.set(r[key], g);
    }
    console.log(`   camera speed per ${label} (teleport frames excluded):`);
    for (const [k, g] of groups) if (g.n >= 6) console.log(`     ${pad(k, 10)} ${pad((g.n / vfps).toFixed(1) + ' s', 8)} avg ${pad(Math.round(g.sum / Math.max(1, g.n - (g.tp ?? 0))) + ' m/s', 10)} peak ${pad(Math.round(g.peak) + ' m/s', 10)} peak turn ${g.ang.toFixed(0)} deg/s${g.tp ? `  (+${g.tp} teleport frame${g.tp > 1 ? 's' : ''})` : ''}`);
  }
}
console.log(`   glitch candidates: ${merged.length} (${['motion spike', 'camera teleport', 'camera freeze', 'camera jerk', 'frame stall'].map((k) => `${merged.filter((e) => e.kind === k).length} ${k}`).join(', ')})`);
ranked.slice(0, TOP).forEach((e, k) => console.log(`   ${pad(k + 1 + '.', 4)}${pad(e.t.toFixed(2) + 's', 9)}${pad(e.kind, 16)}${pad(e.chapter || '-', 9)} y ${pad(Number.isFinite(e.scrollY) ? Math.round(e.scrollY) : '-', 6)} s ${pad(Number.isFinite(e.s) ? Math.round(e.s) + ' m (' + e.stretch + ')' : '-', 18)} ${e.detail}${e.n > 1 ? ` [${e.n} in ${(e.tEnd - e.tStart).toFixed(2)}s cluster]` : ''}`));
console.log(`   wrote ${path.resolve(`${base}.motion.csv`)}\n         ${path.resolve(chartFile)}\n         ${sheetFiles.map((f) => path.resolve(f)).join('\n         ')}`);

'use client';
// The minimap, top right: heading-up (the camera's view points up), the player in the middle a little below
// centre so more of the way ahead shows, checkpoints (and pointers at the rim for ones out of view), a north tick.
// It reads `live` in its own requestAnimationFrame and only redraws when something moved: no React render per frame.
import { useEffect, useRef } from 'react';
import { HORNLI } from '../hornli';
import { JUMPS } from '../jumps';
import { SHORE } from '../lakeshore';
import { live } from '../store';
import type { Activity, Checkpoint, Season } from '../types';
import { bearingOf, drawCheckpoint, drawMap, drawPlayer, INK, mono, toMap, toScreen, type MapArt, type View } from './mapArt';
import styles from './hud.module.css';

const SIZE = 196;
/** metres across the minimap, by activity (it eases between them) */
const SPAN: Record<Activity, number> = { foot: 950, bike: 1500, ski: 1600, glide: 3000, climb: 800, lift: 2400 };

export default function Minimap({ art, season, discovered, shore, checkpoints, onOpen }: {

  shore: boolean; art: MapArt | null; season: Season; discovered: string[]; checkpoints: Checkpoint[]; onOpen: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const props = useRef({ art, season, discovered, shore, checkpoints });
  props.current = { art, season, discovered, shore, checkpoints };
  const dirty = useRef(true);
  useEffect(() => { dirty.current = true; }, [art, season, discovered, shore, checkpoints]);

  useEffect(() => {
    const cv = canvas.current!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = SIZE * dpr; cv.height = SIZE * dpr;
    const g = cv.getContext('2d')!;
    let raf = 0, k = 0, last = '';
    // The map scans buildings and trails. Keep that work independent of display refresh.
    let lastDraw = -Infinity;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!dirty.current && now - lastDraw < 1000 / 24) return;
      const elapsed = Math.min(0.15, (now - lastDraw) / 1000);
      lastDraw = now;
      const { art: a, season: s, discovered: found, checkpoints: cps } = props.current;
      if (!a) {
        if (last === 'empty') return;
        last = 'empty';
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = INK.paper; g.fillRect(0, 0, SIZE, SIZE);
        g.fillStyle = INK.ink; g.globalAlpha = 0.5; g.font = `500 9px ${mono()}, monospace`; g.textAlign = 'center';
        (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '1.4px';
        g.fillText('DRAWING THE MAP', SIZE / 2, SIZE / 2); g.globalAlpha = 1;
        return;
      }
      const nearby = JUMPS.some(j => Math.hypot(j.x-live.pos[0], j.z-live.pos[2]) < 130);
      const descent = live.summitRun && s === 'winter' && live.activity === 'ski';
      const want = SIZE / (descent ? (live.pos[2] < -5500 ? 520 : 310) : nearby ? 185 : props.current.shore ? 210 : SPAN[live.activity] ?? 1200);
      k = k ? k + (want - k) * (1 - Math.exp(-elapsed * 5)) : want;
      const [pu, pv] = toMap(a.frame, live.pos[0], live.pos[2]);
      const camB = bearingOf(a.frame, live.camYaw);
      const key = `${pu.toFixed(1)},${pv.toFixed(1)},${camB.toFixed(3)},${k.toFixed(5)},${live.yaw.toFixed(3)}`;
      if (key === last && !dirty.current) return;
      last = key; dirty.current = false;
      const vw: View = { cu: pu, cv: pv, k, rot: -camB, ox: SIZE / 2, oy: SIZE * 0.58, w: SIZE, h: SIZE };
      drawMap(g, a, vw, { season: s, dpr });
      if (descent) {
        g.save();
        g.beginPath();
        for (const [x,z] of HORNLI) g.lineTo(...toScreen(vw, ...toMap(a.frame, x, z)));
        g.lineJoin = 'round';
        g.strokeStyle = INK.paper; g.lineWidth = 5; g.stroke();
        g.strokeStyle = '#12607b'; g.lineWidth = 2.5; g.stroke();
        g.restore();
      }
      // checkpoints, and a pointer on the rim toward each one out of view
      if (!nearby) for (const c of cps) {
        const [cu, cv2] = toMap(a.frame, c.pos[0], c.pos[2]);
        const [x, y] = toScreen(vw, cu, cv2), got = found.includes(c.id);
        const m = 10;
        if (x > m && y > m && x < SIZE - m && y < SIZE - m) { drawCheckpoint(g, x, y, got, 4.5); continue; }
        if (descent && c.id !== 'zermatt') continue;
        const dx = x - vw.ox, dy = y - vw.oy;
        const t = Math.min(Math.abs((dx > 0 ? SIZE - 7 - vw.ox : 7 - vw.ox) / (dx || 1e-6)), Math.abs((dy > 0 ? SIZE - 7 - vw.oy : 7 - vw.oy) / (dy || 1e-6)));
        const ex = vw.ox + dx * t, ey = vw.oy + dy * t, an = Math.atan2(dy, dx);
        g.save(); g.translate(ex, ey); g.rotate(an);
        g.beginPath(); g.moveTo(4, 0); g.lineTo(-3, -3.5); g.lineTo(-3, 3.5); g.closePath();
        g.fillStyle = got ? INK.ink : INK.paper; g.strokeStyle = INK.ink; g.lineWidth = 1.2; g.fill(); g.stroke();
        g.restore();
      }
      if (props.current.shore) {
        const [x, y] = toScreen(vw, ...toMap(a.frame, SHORE.x, SHORE.z));
        g.save();
        g.strokeStyle = INK.ink; g.lineWidth = 1.5; g.setLineDash([3, 3]);
        g.beginPath(); g.moveTo(vw.ox, vw.oy); g.lineTo(x, y); g.stroke();
        g.setLineDash([]); g.fillStyle = INK.paper;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 14); g.lineTo(x + 11, y - 10); g.lineTo(x, y - 6);
        g.fill(); g.stroke(); g.restore();
      }
      if (nearby || props.current.shore) for (const lip of JUMPS) {
        const [x, y] = toScreen(vw, ...toMap(a.frame, lip.x, lip.z));
        if (x < -8 || y < -8 || x > SIZE + 8 || y > SIZE + 8) continue;
        g.save();
        g.translate(x, y);
        g.rotate(bearingOf(a.frame, lip.yaw) - camB);
        g.beginPath();
        const width = lip.width * k;
        for (let i = 0; i < (lip.pop >= 7.5 ? 2 : 1); i++) {
          g.moveTo(-width, i*4); g.lineTo(0, i*4-2); g.lineTo(width, i*4);
        }
        g.strokeStyle = INK.paper; g.lineWidth = 4; g.stroke();
        g.strokeStyle = INK.ink; g.lineWidth = 2; g.stroke();
        g.restore();
      }
      drawPlayer(g, vw.ox, vw.oy, bearingOf(a.frame, live.yaw) - camB, 8);
      // north: a tick and an N where north meets the rim
      const nx = Math.sin(-camB), ny = -Math.cos(-camB);
      const tn = Math.min(Math.abs((nx > 0 ? SIZE - 11 - vw.ox : 11 - vw.ox) / (nx || 1e-6)), Math.abs((ny > 0 ? SIZE - 11 - vw.oy : 11 - vw.oy) / (ny || 1e-6)));
      const qx = vw.ox + nx * tn, qy = vw.oy + ny * tn;
      g.fillStyle = INK.ink; g.beginPath(); g.arc(qx, qy, 7, 0, Math.PI * 2); g.fill();
      g.fillStyle = INK.paper; g.font = `600 9px ${mono()}, monospace`; g.textAlign = 'center'; g.textBaseline = 'middle';
      (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
      g.fillText('N', qx, qy + 0.5);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <button type="button" className={styles.minimap} onClick={onOpen} aria-label="Open the map (M)" title="Map (M)">
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} aria-hidden />
    </button>
  );
}

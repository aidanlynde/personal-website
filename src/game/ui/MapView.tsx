'use client';
// The full map (M): the whole play area north-up, drag to pan, wheel or buttons to zoom, every checkpoint with its
// name and line; clicking one quick-travels there (the camera hops over the map). Esc or M closes it (the game
// handles those keys). The canvas only redraws when the view changes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { personalBest } from '../downhill/Run';
import { timeLabel } from '../downhill/course';
import { LINES } from '../jumps';
import { bestLine } from '../freestyle';
import { CHECKPOINTS } from '../checkpoints';
import { commands, live } from '../store';
import type { Checkpoint, Season } from '../types';
import { bearingOf, drawCheckpoint, drawMap, drawPlayer, fromScreen, INK, pisteStyle, toMap, toScreen, type MapArt, type View } from './mapArt';
import styles from './hud.module.css';

const listWidth = (width: number) => width <= 600 ? 258 : 316;

export default function MapView({ art, season, discovered, checkpoints, startLines }: {
  startLines: boolean;
  art: MapArt | null; season: Season; discovered: string[]; checkpoints: Checkpoint[];
}) {
  const [lines, setLines] = useState(startLines);
  const root = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const markers = useRef<Record<string, HTMLButtonElement | null>>({});
  const scaleBar = useRef<HTMLSpanElement>(null);
  const scaleText = useRef<HTMLSpanElement>(null);
  const view = useRef<View | null>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const raf = useRef(0);
  const [hot, setHot] = useState<string | null>(null);
  const hotRef = useRef<string | null>(null);
  hotRef.current = hot;
  const props = useRef({ art, season, discovered, checkpoints, lines });
  props.current = { art, season, discovered, checkpoints, lines };

  const fitK = useCallback(() => {
    const a = props.current.art, { w, h } = size.current;
    if (!a) return 0.05;
    const bw = a.playBox[2] - a.playBox[0], bh = a.playBox[3] - a.playBox[1];
    return Math.max(0.001, Math.min((w - listWidth(w) - 80) / bw, (h - 120) / bh));
  }, []);

  const draw = useCallback(() => {
    raf.current = 0;
    const a = props.current.art, cv = canvas.current, vw = view.current;
    if (!a || !cv || !vw) return;
    const g = cv.getContext('2d')!;
    const { dpr } = size.current;
    // the checkpoints' names (DOM buttons) sit right of their diamonds; map names keep clear of them
    const avoid = props.current.checkpoints.map((c): [number, number, number, number] => {
      const [x, y] = toScreen(vw, ...toMap(a.frame, c.pos[0], c.pos[2]));
      return [x - 12, y - 12, x + 34 + c.name.length * 8.6, y + 14];
    });
    drawMap(g, a, vw, { season: props.current.season, dpr, labels: true, boundary: true, avoid });
    // checkpoints: canvas diamonds under DOM buttons (which carry the names and the clicks)
    if (props.current.lines) for (const line of LINES) {
      const [x, y] = toScreen(vw, ...toMap(a.frame, line.x, line.z));
      const el = markers.current[line.name];
      if (el) el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      drawCheckpoint(g, x, y, true, 6.5, hotRef.current === line.name);
    }
    else for (const c of props.current.checkpoints) {
      const [cu, cv2] = toMap(a.frame, c.pos[0], c.pos[2]);
      const [x, y] = toScreen(vw, cu, cv2);
      drawCheckpoint(g, x, y, props.current.discovered.includes(c.id), 6.5, hotRef.current === c.id);
      const el = markers.current[c.id];
      if (el) el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    // the player, over everything
    const [pu, pv] = toMap(a.frame, live.pos[0], live.pos[2]);
    const [px, py] = toScreen(vw, pu, pv);
    drawPlayer(g, px, py, bearingOf(a.frame, live.yaw), 10);
    // scale bar: a round length between 60 and 150 px
    const steps = [50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
    const m = steps.find((s) => s * vw.k >= 60) ?? 5000;
    if (scaleBar.current) scaleBar.current.style.width = `${(m * vw.k).toFixed(1)}px`;
    if (scaleText.current) scaleText.current.textContent = m >= 1000 ? `${m / 1000} km` : `${m} m`;
  }, []);
  const redraw = useCallback(() => { if (!raf.current) raf.current = requestAnimationFrame(draw); }, [draw]);

  // size the canvas to the screen; fit the play area the first time
  useEffect(() => {
    const el = wrap.current!, cv = canvas.current!;
    const resize = () => {
      const dpr = Math.min(2, devicePixelRatio || 1), w = el.clientWidth, h = el.clientHeight;
      size.current = { w, h, dpr };
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = `${w}px`; cv.style.height = `${h}px`;
      const a = props.current.art;
      const ox = (w + listWidth(w)) / 2, oy = h / 2 + 10;
      if (!view.current) {
        // every opening shows the whole play area
        const k = fitK();
        const cu = a ? (a.playBox[0] + a.playBox[2]) / 2 : 0, cv2 = a ? (a.playBox[1] + a.playBox[3]) / 2 : 0;
        view.current = { cu, cv: cv2, k, rot: 0, ox, oy, w, h };
      } else Object.assign(view.current, { ox, oy, w, h });
      redraw();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    return () => { ro.disconnect(); if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; };
  }, [fitK, redraw]);

  // the art may arrive after the map opened
  const fitted = useRef(false);
  useEffect(() => {
    if (art && view.current && !fitted.current) {
      fitted.current = true;
      const v = view.current;
      v.k = fitK(); v.cu = (art.playBox[0] + art.playBox[2]) / 2; v.cv = (art.playBox[1] + art.playBox[3]) / 2;
    }
    redraw();
  }, [art, season, discovered, checkpoints, hot, lines, fitK, redraw]);

  const zoomAt = useCallback((f: number, x?: number, y?: number) => {
    const v = view.current;
    if (!v) return;
    const sx = x ?? v.ox, sy = y ?? v.oy;
    const [mu, mv] = fromScreen(v, sx, sy);
    const kMin = fitK() * 0.7, kMax = 1.4;
    v.k = Math.min(kMax, Math.max(kMin, v.k * f));
    // keep the point under the cursor where it is
    const [nu, nv] = fromScreen(v, sx, sy);
    v.cu += mu - nu; v.cv += mv - nv;
    redraw();
  }, [fitK, redraw]);

  const centre = useCallback((u: number, v2: number) => { const v = view.current; if (!v) return; v.cu = u; v.cv = v2; redraw(); }, [redraw]);

  // wheel zoom (non-passive, so the page never scrolls under the map), drag to pan
  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    };
    let drag: { id: number; x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest('button')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.dataset.dragging = '1';
    };
    const onMove = (e: PointerEvent) => {
      const v = view.current;
      if (!drag || e.pointerId !== drag.id || !v) return;
      v.cu -= (e.clientX - drag.x) / v.k; v.cv -= (e.clientY - drag.y) / v.k;
      drag.x = e.clientX; drag.y = e.clientY;
      redraw();
    };
    const onUp = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) { drag = null; delete el.dataset.dragging; } };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [zoomAt, redraw]);

  // keys while the map is open: + and - zoom, 0 fits, arrows pan (M and Esc close it: the game owns those)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const v = view.current;
      if (!v) return;
      const step = 120 / v.k;
      if (e.key === '+' || e.key === '=') zoomAt(1.35);
      else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.35);
      else if (e.key === '0') { v.k = fitK(); const a = props.current.art; if (a) centre((a.playBox[0] + a.playBox[2]) / 2, (a.playBox[1] + a.playBox[3]) / 2); }
      else if (e.code === 'ArrowLeft') centre(v.cu - step, v.cv);
      else if (e.code === 'ArrowRight') centre(v.cu + step, v.cv);
      else if (e.code === 'ArrowUp') centre(v.cu, v.cv - step);
      else if (e.code === 'ArrowDown') centre(v.cu, v.cv + step);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [zoomAt, centre, fitK]);

  // focus moves into the map when it opens (and back to the page when it closes)
  useEffect(() => {
    root.current?.focus();
    return () => { (document.activeElement as HTMLElement | null)?.blur?.(); };
  }, []);

  const travel = (id: string) => commands.send({ type: 'travel', checkpoint: id });
  const close = () => commands.send({ type: 'map', open: false });
  const meOnMap = () => { const a = props.current.art; if (!a) return; const [u, v] = toMap(a.frame, live.pos[0], live.pos[2]); centre(u, v); };
  const [best] = useState(personalBest);
  const byId = Object.fromEntries(checkpoints.map((c) => [c.id, c]));
  const winter = season === 'winter';
  const pr = live.pos;
  const dist = (c?: Checkpoint) => (c ? Math.hypot(c.pos[0] - pr[0], c.pos[2] - pr[2]) : NaN);
  const fmtDist = (d: number) => (!Number.isFinite(d) ? '' : d < 950 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);

  return (
    <div ref={root} className={styles.map} role="dialog" aria-modal="true" aria-label="Map and quick travel" tabIndex={-1} data-hud data-nodrag data-lenis-prevent>
      <div ref={wrap} className={styles.mapCanvas}>
        <canvas ref={canvas} aria-hidden />
        {lines && art && LINES.map(l => <button key={l.name} ref={el => { markers.current[l.name] = el; }}
          className={styles.marker} type="button" aria-label={'Drop at ' + l.name}
          onClick={() => commands.send({ type: 'line', name: l.name })}>
          <span className={styles.markerName}>{l.name}</span>
        </button>)}
        {!lines && checkpoints.map((c) => {
          const info = CHECKPOINTS.find((x) => x.id === c.id);
          const found = discovered.includes(c.id);
          return (
            <button
              key={c.id}
              ref={(el) => { markers.current[c.id] = el; }}
              type="button"
              className={`${styles.marker} ${hot === c.id ? styles.markerHot : ''}`}
              onClick={() => travel(c.id)}
              onMouseEnter={() => setHot(c.id)}
              onMouseLeave={() => setHot((h) => (h === c.id ? null : h))}
              onFocus={() => setHot(c.id)}
              onBlur={() => setHot((h) => (h === c.id ? null : h))}
              aria-label={`Travel to ${c.name}${found ? '' : ' (not yet discovered)'}`}
            >
              <span className={styles.markerName}>{c.name}</span>
              <span className={styles.markerTip} aria-hidden>
                <span className={styles.markerPlace}>{info?.place}</span>
                <span>{c.blurb}</span>
                <span className={styles.markerGo}>{found ? 'Travel here →' : 'Undiscovered · travel here →'}</span>
              </span>
            </button>
          );
        })}
        {!art && <p className={styles.mapWait}>Drawing the map…</p>}
      </div>

      <aside className={styles.mapSide}>
        <p className={styles.kicker}><span className={styles.dash} aria-hidden />Map · Zermatt</p>
        <h2 className={styles.mapTitle}>Quick travel</h2>
        <div className={styles.mapModes}>
          <button className={styles.chip} aria-pressed={!lines} onClick={() => setLines(false)}>Sections</button>
          <button className={styles.chip} aria-pressed={lines} onClick={() => setLines(true)}>Jump lines</button>
        </div>
        {lines ? <>
          <p className={styles.mapHint}>{season === 'winter' ? 'Ski' : 'Bike'} between the flags. Two stripes mean big air. Hold Space on the ramp for extra pop. Tap J / K or hold to chain.</p>
          <ol className={styles.mapList}>
            {LINES.map(l => {
              const pb = bestLine(l.name, season);
              return <li key={l.name}><button type="button" onMouseEnter={() => setHot(l.name)} onMouseLeave={() => setHot(null)}
                onFocus={() => setHot(l.name)} onBlur={() => setHot(null)}
                onClick={() => commands.send({ type: 'line', name: l.name })}>
                <span aria-hidden>↘</span>
                <span className={styles.itemName}>{l.name}</span>
                <span className={styles.itemMeta}>{pb ? 'Best ' + pb : l.jumps.length + ' jumps'}</span>
                <span className={styles.itemBlurb}>{l.hint}</span>
              </button></li>;
            })}
          </ol>
          <button className={styles.chip} onClick={() => commands.send({ type: 'station' })}>Kumme gondola · Tuftern ↗</button>
          <p className={styles.mapCount}>T to retry · Keep riding past the flags</p>
        </> : <>
        <p className={styles.mapHint}>Choose a section to read it at its mountain stop.</p>
        <ol className={styles.mapList}>
          {CHECKPOINTS.map((info) => {
            const c = byId[info.id];
            if (!c) return null;
            const found = discovered.includes(info.id);
            return (
              <li key={info.id}>
                <button
                  type="button"
                  className={hot === info.id ? styles.mapItemHot : ''}
                  onClick={() => travel(info.id)}
                  onMouseEnter={() => setHot(info.id)}
                  onMouseLeave={() => setHot((h) => (h === info.id ? null : h))}
                  onFocus={() => setHot(info.id)}
                  onBlur={() => setHot((h) => (h === info.id ? null : h))}
                >
                  <span className={`${styles.diamond} ${found ? styles.diamondOn : ''}`} aria-hidden />
                  <span className={styles.itemName}>{info.section}</span>
                  <span className={styles.itemMeta}>{fmtDist(dist(c))}</span>
                  <span className={styles.itemBlurb}>{info.name}{info.id === 'schwarzsee' && best && ' · ⚑ ' + timeLabel(best.time)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className={styles.mapCount}>{discovered.length} of {checkpoints.length} discovered</p>
        </>}
      </aside>

      <div className={styles.mapTools}>
        <div className={styles.compass} aria-label="North is up" role="img">
          <svg viewBox="-20 -20 40 40" aria-hidden>
            <circle r="17" fill="none" stroke="currentColor" strokeOpacity="0.3" />
            <path d="M0 -15 L4 0 L0 3 L-4 0 Z" fill="currentColor" />
            <path d="M0 15 L4 0 L0 -3 L-4 0 Z" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          <span>N</span>
        </div>
        <button type="button" className={styles.chip} onClick={close}>Close <kbd>M</kbd></button>
      </div>

      <div className={styles.mapZoom}>
        <button type="button" onClick={() => zoomAt(1.4)} aria-label="Zoom in">+</button>
        <button type="button" onClick={() => zoomAt(1 / 1.4)} aria-label="Zoom out">−</button>
        <button type="button" onClick={meOnMap} aria-label="Centre on you" title="Centre on you">◎</button>
      </div>

      <div className={styles.mapFoot}>
        <span className={styles.scale}><span ref={scaleBar} className={styles.scaleBar} /><span ref={scaleText}>1 km</span></span>
        <ul className={styles.legend}>
          <li><i className={styles.lgPlayer} />You</li>
          <li><i className={`${styles.diamond} ${styles.diamondOn}`} />Discovered</li>
          <li><i className={styles.diamond} />Not yet</li>
          {winter ? (
            <>
              <li><i className={styles.lgLine} style={{ background: pisteStyle('easy').c }} />Easy piste</li>
              <li><i className={styles.lgLine} style={{ background: pisteStyle('intermediate').c }} />Intermediate</li>
              <li><i className={styles.lgLine} style={{ background: INK.ink }} />Difficult</li>
            </>
          ) : (
            <li><i className={styles.lgLine} style={{ background: INK.pine }} />Bike trail</li>
          )}
          <li><i className={styles.lgPath} />Footpath</li>
          <li><i className={styles.lgLift} />Lift · dashed when closed</li>
          <li><i className={styles.lgWing} />Paraglider takeoff</li>
          <li><i className={styles.lgBound} />Play area</li>
        </ul>
        <span className={styles.attrib}>Contours 100 m · relief swisstopo · © OpenStreetMap contributors</span>
      </div>
    </div>
  );
}

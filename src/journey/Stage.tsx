'use client';
// The /journey canvas. R3F owns the WebGL context, resizing and the frame loop; World renders the passes itself
// (useFrame with priority 1 takes over R3F's default render). The overlay owns smooth scrolling; the scroll
// position is the one value that drives the camera, the inks and the overlay.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { loadRoute, loadStage1, loadStage2, type Assets, type Stage2 } from './data';
import { World, type Tier } from './world';
import type { VariantKey } from './palette';
import { buildTimeline, type Timeline } from './progress';
import { CHAPTERS } from './chapters';
import { initialSeason, scrollUnit, SEASON_EVENT, type Season } from './Overlay';
import styles from './stage.module.css';

type Hook = {
  ready: boolean; error: string | null; progress: number; variant: VariantKey; hornReady: boolean;
  /** recordings: render only when frame() asks, so a slow software renderer is not kept busy between captures */
  manual: boolean;
  setProgress(p: number): void; setVariant(v: VariantKey): void; setTime(t: number | null): void;
  setIntro(v: number | null): void; map(u: number): number; frame(): Promise<void>; info(): unknown;
};
declare global { interface Window { __journey?: Hook } }

/** Shared between the loader, the scroll listener and the frame loop without re-rendering React. */
type Live = {
  target: number; stage2: number; horn: Stage2 | null; scrolled: boolean; pinned: boolean;
  /** scroll offset in viewport-height percent; the timeline maps it to camera progress */
  x: number; tl: Timeline | null;
  /** camera velocity in progress units per second (the camera is a critically damped spring) */
  vel: number;
  /** pointer position, -1..1 each way, for a slight look-around */
  mx: number; my: number;
  winter: number;
  /** 1 when the camera is where the scroll says, falling toward 0 while it is still flying to catch up */
  sync: number;
};
type Overlay = { alt: HTMLElement | null; hint: HTMLElement | null };

function detectTier(): Tier {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return (coarse && small) || mem <= 4 ? 'low' : 'high';
}

const fmtAlt = (m: number) => {
  const r = Math.round(m);
  return r >= 1000 ? `${Math.floor(r / 1000)} ${String(r % 1000).padStart(3, '0')}` : String(r);
};

function Scene({ assets, tier, hook, live, overlay }: {
  assets: Assets; tier: Tier; hook: Hook; live: MutableRefObject<Live>; overlay: MutableRefObject<Overlay>;
}) {
  const gl = useThree((s) => s.gl);
  const world = useRef<World | null>(null);
  const fixedTime = useRef<number | null>(null);
  const introFixed = useRef<number | null>(null);
  const waiters = useRef<(() => void)[]>([]);
  const t0 = useRef(performance.now());
  const last = useRef(performance.now());
  const lastSync = useRef('');

  // created and disposed in an effect so StrictMode's mount/unmount/mount never reuses a disposed world
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = new World(assets, tier, reduce);
    world.current = w;
    hook.hornReady = false;
    w.plates.set(0, 0, 0, 0);
    const params = new URLSearchParams(location.search);
    if (params.has('p')) { live.current.pinned = true; w.progress = live.current.target = Math.min(1, Math.max(0, Number(params.get('p')))); }
    const v = params.get('variant');
    if (v === 'A' || v === 'B' || v === 'C') w.variant = v;
    if (params.has('t')) { fixedTime.current = Number(params.get('t')); introFixed.current = 1; }
    if (reduce) introFixed.current = 1;
    const tl = buildTimeline(CHAPTERS, w.jc);
    live.current.tl = tl;
    hook.map = (u) => tl.p(Math.min(1, Math.max(0, u)) * tl.max);
    hook.setProgress = (p) => { live.current.pinned = true; w.progress = live.current.target = p; hook.progress = p; };
    hook.setVariant = (v) => { w.variant = v; hook.variant = v; };
    hook.setTime = (t) => { fixedTime.current = t; };
    hook.setIntro = (x) => { introFixed.current = x; };
    hook.frame = () => new Promise((r) => waiters.current.push(r));
    hook.info = () => ({
      cam: w.jc.at(w.progress, fixedTime.current ?? 0, gl.domElement.width / gl.domElement.height),
      alt: w.jc.altitudeAt(w.progress), progress: w.progress, plates: w.plates.toArray(), hornReady: hook.hornReady, life: w.life.info(),
    });
    w.winter = live.current.winter;
    hook.ready = true;
    return () => { hook.ready = false; world.current = null; w.dispose(); };
  }, [assets, tier, hook, gl, live]);

  useFrame((state) => {
    const w = world.current;
    if (!w || (hook.manual && !waiters.current.length)) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last.current) / 1000);
    last.current = now;
    const L = live.current;
    // the scroll position (the overlay owns Lenis; reading scrollY each frame keeps this side independent of it)
    if (scrollY > 4) L.scrolled = true;
    L.x = (Math.max(0, scrollY) / scrollUnit()) * 100;
    if (L.horn && !hook.hornReady) { w.addStage2(L.horn.horn, L.horn.outer); hook.hornReady = true; }

    // print-run intro: the plates print light -> mid -> shade -> key, each waiting on real loading progress of the
    // peak tile; scrolling hurries it along
    if (introFixed.current != null) {
      // fixed intro position (tests and recordings): plates stagger the way the live intro prints them
      const x = introFixed.current;
      const pl = (i: number) => Math.min(1, Math.max(0, (x - i * 0.22) / 0.34));
      w.plates.set(pl(0), pl(1), pl(2), pl(3));
    } else if (w.plates.w < 1) {
      const P = [w.plates.x, w.plates.y, w.plates.z, w.plates.w];
      const gate = [0, 0.34, 0.67, 1];
      const speed = L.scrolled ? 5 : 1.6;
      for (let i = 0; i < 4; i++) {
        const prevOk = i === 0 || P[i - 1] > 0.6;
        const loaded = L.stage2 >= gate[i] && (i < 3 || hook.hornReady);
        if (prevOk && (loaded || L.scrolled)) P[i] = Math.min(1, P[i] + dt * speed);
      }
      w.plates.set(P[0], P[1], P[2], P[3]);
    }

    // the camera follows the scroll on a critically damped spring: it accelerates gently out of a hold and settles
    // without overshoot. Small moves are capped at a walking-pace glide; a big jump (dragging the scrollbar, Home,
    // End) lifts the cap with the distance, so the camera always arrives within about two seconds and is never
    // left far behind the cards.
    let gap = 0;
    if (!L.pinned) {
      if (L.tl) L.target = L.tl.p(L.x);
      gap = Math.abs(w.jc.arcAt(L.target) - w.jc.arcAt(w.progress));
      // the spring stiffens for long jumps so they resolve in about a second; reading-pace moves keep the soft one
      const om = 2.4 * (1 + Math.min(1.3, Math.max(0, gap - 600) / 3500));
      L.vel += (om * om * (L.target - w.progress) - 2 * om * L.vel) * dt;
      const ds = Math.max(1e-6, (w.jc.arcAt(Math.min(1, w.progress + 1e-3)) - w.jc.arcAt(Math.max(0, w.progress - 1e-3))) / 2e-3);
      const vmax = Math.max(520, gap * 2.6) / ds; // metres per second along the trail
      L.vel = Math.max(-vmax, Math.min(vmax, L.vel));
      w.progress = Math.min(1, Math.max(0, w.progress + L.vel * dt));
      if (Math.abs(L.target - w.progress) < 1e-6 && Math.abs(L.vel) < 1e-6) { w.progress = L.target; L.vel = 0; }
    }
    // while the camera is still far from where the scroll put it, the overlay steps back, so a card never sits
    // over the wrong place; it fades out quickly and returns once the scene has arrived
    const syncTo = 1 - Math.min(1, Math.max(0, (gap - 900) / 1500));
    L.sync += (syncTo - L.sync) * (1 - Math.exp(-dt * (syncTo < L.sync ? 8 : 3)));
    if (Math.abs(L.sync - syncTo) < 0.002) L.sync = syncTo;
    const sv = L.sync.toFixed(3);
    if (sv !== lastSync.current) { lastSync.current = sv; document.documentElement.style.setProperty('--jsync', sv); }

    // alive while you read: a slow breathing sway that fades in once the camera has settled, and a slight
    // look-around toward the pointer
    const settled = Math.exp(-Math.abs(L.vel) * 400);
    w.idle += (settled - w.idle) * (1 - Math.exp(-dt * 0.8));
    const tt = (now - t0.current) / 1000;
    const breathe = hook.manual || fixedTime.current != null ? 0 : w.idle;
    w.lookYaw += ((0.012 * Math.sin(tt * 0.21) + 0.006 * Math.sin(tt * 0.53 + 1.3)) * breathe - L.mx * 0.035 - w.lookYaw) * (1 - Math.exp(-dt * 2));
    w.lookPitch += ((0.006 * Math.sin(tt * 0.29 + 0.7)) * breathe - L.my * 0.018 - w.lookPitch) * (1 - Math.exp(-dt * 2));
    w.winter += (L.winter - w.winter) * (1 - Math.exp(-dt * 1.1));

    const c = state.gl.domElement;
    const time = fixedTime.current ?? (now - t0.current) / 1000;
    w.render(state.gl, c.width, c.height, state.viewport.dpr, time);

    const o = overlay.current;
    if (o.alt) {
      const t = fmtAlt(w.jc.altitudeAt(w.progress));
      if (o.alt.textContent !== t) o.alt.textContent = t;
    }
    if (o.hint) {
      const op = w.plates.w > 0.98 && L.x < 3 ? '1' : '0';
      if (o.hint.style.opacity !== op) o.hint.style.opacity = op;
    }

    if (waiters.current.length) {
      const ws = waiters.current;
      waiters.current = [];
      requestAnimationFrame(() => ws.forEach((r) => r()));
    }
  }, 1);
  return null;
}

export default function Stage() {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [loaded, setLoaded] = useState(0);
  // client-only (dynamic import with ssr: false), so window exists; ?tier=low|high overrides for testing
  const [tier] = useState<Tier>(() => {
    const t = new URLSearchParams(location.search).get('tier');
    return t === 'low' || t === 'high' ? t : detectTier();
  });
  // ?dpr=N renders at a fixed device-pixel ratio (screenshots); live pages cap it at 1.5
  const [dprSetting] = useState<number | [number, number]>(() => {
    const d = Number(new URLSearchParams(location.search).get('dpr'));
    return d > 0 ? d : [1, 1.5];
  });
  const [hook] = useState<Hook>(() => ({
    ready: false, error: null, progress: 0, variant: 'A', hornReady: false, manual: false,
    setProgress() {}, setVariant() {}, setTime() {}, setIntro() {}, map: () => 0, frame: async () => {}, info: () => null,
  }));
  const live = useRef<Live>({ target: 0, stage2: 0, horn: null, scrolled: false, pinned: false, x: 0, tl: null, vel: 0, mx: 0, my: 0, winter: 0, sync: 1 });
  const overlay = useRef<Overlay>({ alt: null, hint: null });

  useEffect(() => {
    window.__journey = hook;
    return () => { if (window.__journey === hook) delete window.__journey; };
  }, [hook]);

  // stage 1 is everything frame 0 needs; the peak tile then streams in behind the print-run intro
  useEffect(() => {
    let alive = true;
    const low = tier === 'low';
    (async () => {
      const route = await loadRoute();
      const a = await loadStage1(route, low, (f) => { if (alive) setLoaded(f); });
      if (!alive) return;
      setAssets(a);
      const horn = await loadStage2(route, low, (f) => { live.current.stage2 = f; });
      if (alive) live.current.horn = horn;
    })().catch((e) => { hook.error = String(e); console.error(e); });
    return () => { alive = false; };
  }, [tier, hook]);

  useEffect(() => () => { document.documentElement.style.removeProperty('--jsync'); }, []);

  // season (the toggle lives in the overlay) and pointer look-around
  useEffect(() => {
    live.current.winter = initialSeason() === 'winter' ? 1 : 0;
    const onSeason = (e: Event) => { live.current.winter = (e as CustomEvent<Season>).detail === 'winter' ? 1 : 0; };
    const fine = matchMedia('(pointer: fine)').matches;
    const onMove = (e: PointerEvent) => {
      if (!fine) return;
      live.current.mx = (e.clientX / innerWidth) * 2 - 1;
      live.current.my = (e.clientY / innerHeight) * 2 - 1;
    };
    addEventListener(SEASON_EVENT, onSeason);
    addEventListener('pointermove', onMove, { passive: true });
    return () => { removeEventListener(SEASON_EVENT, onSeason); removeEventListener('pointermove', onMove); };
  }, []);

  return (
    <>
      {assets ? (
        <Canvas
          aria-hidden
          className={styles.canvas}
          dpr={dprSetting}
          flat
          linear
          gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        >
          <Scene assets={assets} tier={tier} hook={hook} live={live} overlay={overlay} />
        </Canvas>
      ) : (
        <div className={styles.paper} aria-hidden>
          <span className={styles.loadLine} style={{ transform: `scaleX(${loaded})` }} />
        </div>
      )}
      <div className={styles.altimeter} data-tone="light" aria-hidden>
        <span className={styles.stopName}>Elevation</span>
        <span className={styles.alt}>
          <span ref={(e) => { overlay.current.alt = e; }}>2{'\u2009'}539</span>
          <span className={styles.unit}> m</span>
        </span>
      </div>
      <div ref={(e) => { overlay.current.hint = e; }} className={styles.hint} data-tone="light" aria-hidden>
        Scroll to climb
      </div>
    </>
  );
}

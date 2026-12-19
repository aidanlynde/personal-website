'use client';
// The /journey canvas. R3F owns the WebGL context, resizing and the frame loop; World renders the passes itself
// (useFrame with priority 1 takes over R3F's default render). The overlay owns smooth scrolling; the scroll
// position is the one value that drives the camera, the inks and the overlay.
import { frameMeter } from './frameMeter';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { loadRoute, loadStage1, loadStage2, type Assets, type Stage2 } from './data';
import { World, type Tier } from './world';
import type { VariantKey } from './palette';
import { buildTimeline, cruiseAt, type Timeline } from './progress';
import { CHAPTERS } from './chapters';
import { initialSeason, scrollUnit, SEASON_EVENT, type Season } from './Overlay';
import styles from './stage.module.css';
import { Game } from '../game/Game';
import { live as gameLive } from '../game/store';

type Hook = {
  ready: boolean; error: string | null; progress: number; variant: VariantKey; hornReady: boolean;
  /** recordings: render only when frame() asks, so a slow software renderer is not kept busy between captures */
  manual: boolean;
  setProgress(p: number): void; setS(m: number): void; setVariant(v: VariantKey): void; setTime(t: number | null): void;
  setIntro(v: number | null): void; map(u: number): number; frame(): Promise<void>; info(): unknown;
  /** Explore mode (tests and agents drive it through this) */
  game: Game | null;
};
declare global { interface Window { __journey?: Hook } }

/** Shared between the loader, the scroll listener and the frame loop without re-rendering React. */
type Live = {
  target: number; stage2: number; horn: Stage2 | null; scrolled: boolean; pinned: boolean;
  /** scroll offset in viewport-height percent; the timeline maps it to camera progress */
  x: number; tl: Timeline | null;
  /** the camera's distance along the trail (m) and its velocity (m/s): a critically damped spring in metres, so
   *  its speed is continuous everywhere (progress p is stop-space, whose metres-per-unit jumps at each stop) */
  sCam: number; vel: number;
  /** pointer position, -1..1 each way, for a slight look-around */
  mx: number; my: number;
  winter: number;
  /** 1 when the camera is where the scroll says, falling toward 0 while it is still flying to catch up */
  sync: number;
  /** look-around by dragging: where the drag put the view (radians), its momentum after release, and whether a
   *  drag is under way. Scrolling eases it back to the trail. */
  look: { yaw: number; pitch: number; vYaw: number; vPitch: number; dragging: boolean; lastX: number };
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
  const game = useRef<Game | null>(null);
  const fixedTime = useRef<number | null>(null);
  const introFixed = useRef<number | null>(null);
  const waiters = useRef<(() => void)[]>([]);
  const t0 = useRef(performance.now());
  const last = useRef(performance.now());
  const reducedMotion = useRef(false);
  const meter = useRef<ReturnType<typeof frameMeter> | null>(null);
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('profile')) return;
    const m = meter.current = frameMeter();
    return () => { m.dispose(); meter.current = null; };
  }, []);
  const lastSync = useRef('');

  // created and disposed in an effect so StrictMode's mount/unmount/mount never reuses a disposed world
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = new World(assets, tier, reduce);
    world.current = w;
    hook.hornReady = false;
    w.plates.set(0, 0, 0, 0);
    const params = new URLSearchParams(location.search);
    if (params.has('s')) params.set('p', String(w.jc.pAt(Number(params.get('s')))));
    if (params.has('p')) { live.current.pinned = true; w.progress = live.current.target = Math.min(1, Math.max(0, Number(params.get('p')))); live.current.sCam = w.jc.arcAt(w.progress); }
    const v = params.get('variant');
    if (v === 'A' || v === 'B' || v === 'C') w.variant = v;
    if (params.has('t')) { fixedTime.current = Number(params.get('t')); introFixed.current = 1; }
    if (reduce) introFixed.current = 1;
    reducedMotion.current = reduce;
    const tl = buildTimeline(CHAPTERS, w.jc, reduce);
    live.current.tl = tl;
    hook.map = (u) => tl.p(Math.min(1, Math.max(0, u)) * tl.max);
    hook.setS = (m) => hook.setProgress(w.jc.pAt(m));
    hook.setProgress = (p) => { live.current.pinned = true; w.progress = live.current.target = p; live.current.sCam = w.jc.arcAt(p); hook.progress = p; };
    hook.setVariant = (v) => { w.variant = v; hook.variant = v; };
    hook.setTime = (t) => { fixedTime.current = t; };
    hook.setIntro = (x) => { introFixed.current = x; };
    hook.frame = () => new Promise((r) => waiters.current.push(r));
    hook.info = () => ({
      cam: w.jc.at(w.progress, fixedTime.current ?? 0, gl.domElement.width / gl.domElement.height),
      alt: w.jc.altitudeAt(w.progress), progress: w.progress, plates: w.plates.toArray(), hornReady: hook.hornReady, life: w.life.info(),
      anchors: { shore: w.jc.stopF[1] * w.jc.LEN, town0: w.jc.sTown0, town1: w.jc.sTown1, base: w.jc.stopF[2] * w.jc.LEN, ridge: w.jc.stopF[3] * w.jc.LEN, end: w.jc.LEN },
    });
    w.winter = live.current.winter;
    const g = new Game(w, assets, () => live.current.winter ? 'winter' : 'summer');
    game.current = g;
    hook.game = g;
    // The timeline is in viewport units, so this survives resizing while exploring.
    let bookmark = 0;
    g.onEnter = () => {
      bookmark = live.current.x;
      if (live.current.pinned) return undefined;
      const visible = document.querySelector<HTMLElement>('[data-chapter][data-shown="1"]:not([inert])');
      return visible?.dataset.chapter;
    };
    const seek = (chapter?: string) => {
      const L = live.current;
      const i = CHAPTERS.findIndex(c => c.id === chapter);
      L.x = i < 0 ? bookmark : tl.starts[i] + 4;
      L.sCam = tl.s(L.x);
      L.vel = 0;
      L.pinned = false;
      L.look.lastX = L.x;
      w.progress = L.target = w.jc.pAt(L.sCam);
      dispatchEvent(new CustomEvent('journey:scrollTo', { detail: (L.x / 100) * scrollUnit() }));
      return w.jc.at(w.progress, 0, gl.domElement.width / gl.domElement.height).pos;
    };
    g.onLeave = seek;
    // Explicit navigation selects a chapter immediately. Wheel scrolling still flies.
    const onChapter = (event: Event) => {
      if (g.mode !== 'tour') return;
      const id = (event as CustomEvent<string>).detail;
      if (!CHAPTERS.some(c => c.id === id)) return;
      seek(id);
      const L = live.current;
      L.look.yaw = L.look.pitch = L.look.vYaw = L.look.vPitch = 0;
      L.sync = 1;
      event.preventDefault();
    };
    addEventListener('journey:chapter', onChapter);
    hook.ready = true;
    return () => { removeEventListener('journey:chapter', onChapter); hook.ready = false; world.current = null; game.current = null; hook.game = null; g.dispose(); w.dispose(); };
  }, [assets, tier, hook, gl, live]);

  useFrame((state) => {
    const w = world.current;
    if (!w || (hook.manual && !waiters.current.length)) return;
    const now = performance.now();
    meter.current?.frame(now, state.gl.domElement);
    const dt = Math.min(0.1, (now - last.current) / 1000);
    last.current = now;
    const L = live.current;
    // the scroll position (the overlay owns Lenis; reading scrollY each frame keeps this side independent of it)
    const g = game.current;
    const exploring = !!g && g.mode !== 'tour';
    if (scrollY > 4) L.scrolled = true;
    if (!exploring) L.x = (Math.max(0, scrollY) / scrollUnit()) * 100;
    if (L.horn && !hook.hornReady) { hook.hornReady = w.addStage2(L.horn.horn, L.horn.outer); }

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
    // without overshoot. It is always one continuous flight, never a cut: a normal flick is capped at the cruising
    // pace of that stretch times a brisk scroll rate, and a long jump (End, Home, the scrollbar) raises the cap just
    // enough to arrive within a few seconds. Acceleration is limited too, so even a long jump eases in and out.
    let gap = 0;
    // never let a bad value (a hot reload keeping older state, a NaN from anywhere) wedge the loop: start again
    // from wherever the camera is
    if (!Number.isFinite(L.sCam)) L.sCam = Number.isFinite(w.progress) ? w.jc.arcAt(w.progress) : 0;
    if (!Number.isFinite(L.vel)) L.vel = 0;
    if (!L.pinned && !exploring) {
      const sTo = L.tl ? L.tl.s(L.x) : w.jc.arcAt(L.target);
      if (reducedMotion.current) { L.sCam = sTo; L.vel = 0; }
      gap = Math.abs(sTo - L.sCam);
      // the camera never falls far behind the scroll: the cap grows with the gap, so any jump closes in about a second
      const vcap = Math.max(45, cruiseAt(L.sCam) * 95, gap * 3.6); // metres per second
      const amax = Math.max(120, vcap * 6);                       // metres per second squared
      const om = 6.5;
      const want = L.vel + (om * om * (sTo - L.sCam) - 2 * om * L.vel) * dt;
      L.vel += Math.max(-amax * dt, Math.min(amax * dt, want - L.vel));
      // never carry more speed than can be shed before the target
      const stop = Math.sqrt(2 * amax * gap);
      L.vel = Math.max(-Math.min(vcap, stop), Math.min(Math.min(vcap, stop), L.vel));
      L.sCam = Math.min(w.jc.LEN, Math.max(0, L.sCam + L.vel * dt));
      if (Math.abs(sTo - L.sCam) < 0.01 && Math.abs(L.vel) < 0.01) { L.sCam = sTo; L.vel = 0; }
      w.progress = w.jc.pAt(L.sCam);
      L.target = w.jc.pAt(sTo);
      gap = Math.abs(sTo - L.sCam);
    }
    // while the camera is still far from where the scroll put it, the overlay steps back, so a card never sits
    // over the wrong place; it fades out quickly and returns once the scene has arrived
    const syncTo = 1 - Math.min(1, Math.max(0, (gap - 900) / 1500));
    L.sync += (syncTo - L.sync) * (1 - Math.exp(-dt * (syncTo < L.sync ? 14 : 9)));
    if (Math.abs(L.sync - syncTo) < 0.002) L.sync = syncTo;
    const blocked = L.sync < 0.45;
    if (blocked !== document.documentElement.hasAttribute('data-jcatchup')) {
      document.documentElement.toggleAttribute('data-jcatchup', blocked);
      dispatchEvent(new Event('journey:visibility'));
    }
    const sv = L.sync.toFixed(3);
    if (sv !== lastSync.current) { lastSync.current = sv; document.documentElement.style.setProperty('--jsync', sv); }

    // looking around: a drag turns the view (with a little momentum after release); scrolling eases it back toward
    // the trail, quicker the faster you scroll, so moving on always brings your eyes back to the way ahead
    const lk = L.look;
    const scrollSpeed = Math.abs(L.x - lk.lastX) / Math.max(1e-3, dt); // vh per second
    lk.lastX = L.x;
    if (!lk.dragging) {
      lk.yaw += lk.vYaw * dt; lk.pitch += lk.vPitch * dt;
      const fr = Math.exp(-dt * 3.5);
      lk.vYaw *= fr; lk.vPitch *= fr;
      if (scrollSpeed > 1.5) {
        const back = 1 - Math.exp(-dt * Math.min(2.6, scrollSpeed * 0.045));
        lk.yaw *= 1 - back; lk.pitch *= 1 - back; lk.vYaw *= 1 - back; lk.vPitch *= 1 - back;
      }
    }
    lk.yaw = Math.max(-2.6, Math.min(2.6, lk.yaw));
    lk.pitch = Math.max(-0.4, Math.min(0.35, lk.pitch));

    // alive while you read: a slow breathing sway that fades in once the camera has settled, and a slight
    // look-around toward the pointer (which fades while you have dragged the view elsewhere)
    const settled = Math.exp(-Math.abs(L.vel) / 2.5);
    w.idle += (settled - w.idle) * (1 - Math.exp(-dt * 0.8));
    const tt = (now - t0.current) / 1000;
    const breathe = hook.manual || fixedTime.current != null ? 0 : w.idle;
    const hover = Math.max(0, 1 - Math.abs(lk.yaw) * 3) * (lk.dragging ? 0 : 1);
    const yawTo = (0.012 * Math.sin(tt * 0.21) + 0.006 * Math.sin(tt * 0.53 + 1.3)) * breathe + L.mx * 0.03 * hover + lk.yaw;
    const pitchTo = 0.006 * Math.sin(tt * 0.29 + 0.7) * breathe - L.my * 0.018 * hover + lk.pitch;
    const ease = 1 - Math.exp(-dt * (lk.dragging ? 14 : 4));
    w.lookYaw += (yawTo - w.lookYaw) * ease;
    w.lookPitch += (pitchTo - w.lookPitch) * ease;
    w.winter += (L.winter - w.winter) * (1 - Math.exp(-dt * 1.1));
    // the overlay marks when a card is being read (html[data-jread]); the print softens behind it
    const reading = exploring ? 0 : document.documentElement.dataset.jread === '1' ? 1 : 0;
    w.blur += (reading - w.blur) * (1 - Math.exp(-dt * 6));

    const c = state.gl.domElement;
    const time = fixedTime.current ?? (now - t0.current) / 1000;
    const gf = g ? g.update(dt, time, () => w.jc.at(w.progress, time, c.width / c.height)) : null;
    const opacity = gf && gf.opacity < 1 ? gf.opacity.toFixed(3) : '';
    if (c.style.opacity !== opacity) c.style.opacity = opacity;
    w.render(state.gl, c.width, c.height, state.viewport.dpr, time, gf);

    const o = overlay.current;
    if (o.alt) {
      const t = fmtAlt(gf && gf.k > 0.5 ? gameLive.alt : w.jc.altitudeAt(w.progress));
      if (o.alt.textContent !== t) o.alt.textContent = t;
    }
    if (o.hint) {
      const op = w.plates.w > 0.98 && L.x < 55 && !exploring ? '1' : '0';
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
    setProgress() {}, setS() {}, setVariant() {}, setTime() {}, setIntro() {}, map: () => 0, frame: async () => {}, info: () => null,
    game: null,
  }));
  const live = useRef<Live>({ target: 0, stage2: 0, horn: null, scrolled: false, pinned: false, x: 0, tl: null, sCam: 0, vel: 0, mx: 0, my: 0, winter: 0, sync: 1,
    look: { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, dragging: false, lastX: 0 } });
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

  useEffect(() => () => { document.documentElement.style.removeProperty('--jsync'); document.documentElement.removeAttribute('data-jcatchup'); }, []);

  // season (the toggle lives in the overlay) and pointer look-around
  useEffect(() => {
    live.current.winter = initialSeason() === 'winter' ? 1 : 0;
    const onSeason = (e: Event) => { live.current.winter = (e as CustomEvent<Season>).detail === 'winter' ? 1 : 0; };
    const fine = matchMedia('(pointer: fine)').matches;
    const onMove = (e: PointerEvent) => {
      if (!fine || document.documentElement.dataset.jmode) return;
      live.current.mx = (e.clientX / innerWidth) * 2 - 1;
      live.current.my = (e.clientY / innerHeight) * 2 - 1;
    };
    // drag to look: anywhere on the scene (not on a card, link, button or field). A mouse drags right away; a
    // finger only once it moves sideways, so vertical swipes still scroll.
    const lk = live.current.look;
    const root = document.documentElement;
    let drag: { id: number; x: number; y: number; t: number; touch: boolean; live: boolean } | null = null;
    const blocked = (t: EventTarget | null) =>
      t instanceof Element && !!t.closest('a, button, input, textarea, select, label, article, [data-nodrag]');
    const onDown = (e: PointerEvent) => {
      if (root.dataset.jmode || e.button !== 0 || blocked(e.target)) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), touch: e.pointerType === 'touch', live: e.pointerType !== 'touch' };
      if (drag.live) { lk.dragging = true; lk.vYaw = lk.vPitch = 0; root.dataset.jdrag = '1'; e.preventDefault(); }
    };
    const onDrag = (e: PointerEvent) => {
      if (root.dataset.jmode || !drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.live) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) { if (Math.abs(dy) > 12) drag = null; return; }
        drag.live = true; lk.dragging = true; lk.vYaw = lk.vPitch = 0; root.dataset.jdrag = '1';
      }
      // grab the world: a full-width drag turns the view about 100 degrees
      const kx = 1.75 / innerWidth, ky = 0.9 / innerHeight;
      const now2 = performance.now(), ddt = Math.max(1, now2 - drag.t) / 1000;
      const dYaw = -dx * kx, dPitch = dy * ky;
      lk.yaw += dYaw; lk.pitch += dPitch;
      lk.vYaw = lk.vYaw * 0.6 + (dYaw / ddt) * 0.4; lk.vPitch = lk.vPitch * 0.6 + (dPitch / ddt) * 0.4;
      drag.x = e.clientX; drag.y = e.clientY; drag.t = now2;
    };
    const cancelDrag = () => {
      drag = null;
      lk.dragging = false;
      lk.vYaw = lk.vPitch = 0;
      delete root.dataset.jdrag;
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      // a pause before letting go means no fling
      if (performance.now() - drag.t > 90) lk.vYaw = lk.vPitch = 0;
      drag = null; lk.dragging = false; delete root.dataset.jdrag;
    };
    addEventListener('journey:mode', cancelDrag);
    addEventListener(SEASON_EVENT, onSeason);
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', onDown);
    addEventListener('pointermove', onDrag, { passive: true });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
    return () => {
      removeEventListener('journey:mode', cancelDrag);
      removeEventListener(SEASON_EVENT, onSeason); removeEventListener('pointermove', onMove);
      removeEventListener('pointerdown', onDown); removeEventListener('pointermove', onDrag);
      removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp);
      delete root.dataset.jdrag;
    };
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
        Scroll to continue ↓
      </div>
    </>
  );
}

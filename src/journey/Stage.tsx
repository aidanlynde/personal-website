'use client';
// The /journey canvas. R3F owns the WebGL context, resizing and the frame loop; World renders the passes itself
// (useFrame with priority 1 takes over R3F's default render). Lenis smooths native scroll; the scroll position is
// the one progress value that drives the camera, the inks and the overlay.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import Lenis from 'lenis';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { loadRoute, loadStage1, loadStage2, type Assets, type Stage2 } from './data';
import { World, type Tier } from './world';
import type { VariantKey } from './palette';
import { scrollToStop, STOP_NAMES } from './progress';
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
type Live = { target: number; stage2: number; horn: Stage2 | null; scrolled: boolean; pinned: boolean };
type Overlay = { alt: HTMLElement | null; stop: HTMLElement | null; hint: HTMLElement | null };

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
    hook.setProgress = (p) => { live.current.pinned = true; w.progress = live.current.target = p; hook.progress = p; };
    hook.setVariant = (v) => { w.variant = v; hook.variant = v; };
    hook.setTime = (t) => { fixedTime.current = t; };
    hook.setIntro = (x) => { introFixed.current = x; };
    hook.frame = () => new Promise((r) => waiters.current.push(r));
    hook.info = () => ({
      cam: w.jc.at(w.progress, fixedTime.current ?? 0, gl.domElement.width / gl.domElement.height),
      alt: w.jc.altitudeAt(w.progress), progress: w.progress, plates: w.plates.toArray(), hornReady: hook.hornReady,
    });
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

    // the camera eases toward the scroll position (frame-rate independent exponential chase)
    if (!L.pinned) {
      w.progress += (L.target - w.progress) * (1 - Math.exp(-dt * 4));
      if (Math.abs(L.target - w.progress) < 1e-5) w.progress = L.target;
    }

    const c = state.gl.domElement;
    const time = fixedTime.current ?? (now - t0.current) / 1000;
    w.render(state.gl, c.width, c.height, state.viewport.dpr, time);

    const o = overlay.current;
    if (o.alt) {
      const t = fmtAlt(w.jc.altitudeAt(w.progress));
      if (o.alt.textContent !== t) o.alt.textContent = t;
    }
    if (o.stop) {
      const name = STOP_NAMES[Math.min(4, Math.round(w.progress * 4))];
      if (o.stop.textContent !== name) o.stop.textContent = name;
    }
    if (o.hint) {
      const op = w.plates.w > 0.98 && L.target < 0.003 ? '1' : '0';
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
    setProgress() {}, setVariant() {}, setTime() {}, setIntro() {}, map: scrollToStop, frame: async () => {}, info: () => null,
  }));
  const live = useRef<Live>({ target: 0, stage2: 0, horn: null, scrolled: false, pinned: false });
  const overlay = useRef<Overlay>({ alt: null, stop: null, hint: null });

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

  // scroll -> progress. Lenis smooths wheel and trackpad input; touch keeps native momentum.
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    history.scrollRestoration = 'manual';
    scrollTo(0, 0);
    const lenis = reduce ? null : new Lenis({ autoRaf: true, lerp: 0.1 });
    const read = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      if (scrollY > 4) live.current.scrolled = true;
      if (max > 0 && !live.current.pinned) live.current.target = scrollToStop(scrollY / max);
    };
    addEventListener('scroll', read, { passive: true });
    addEventListener('resize', read);
    read();
    return () => {
      removeEventListener('scroll', read);
      removeEventListener('resize', read);
      lenis?.destroy();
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
      <div className={styles.altimeter} aria-hidden>
        <span ref={(e) => { overlay.current.stop = e; }} className={styles.stopName}>Lake</span>
        <span className={styles.alt}>
          <span ref={(e) => { overlay.current.alt = e; }}>2{'\u2009'}539</span>
          <span className={styles.unit}> m</span>
        </span>
      </div>
      <div ref={(e) => { overlay.current.hint = e; }} className={styles.hint} aria-hidden>
        Scroll to climb
      </div>
    </>
  );
}

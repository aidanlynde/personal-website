'use client';
// The /journey canvas. R3F owns the WebGL context, resizing and the frame loop; World renders the passes itself
// (useFrame with priority 1 takes over R3F's default render). The shared tour (chapters.ts) says where the camera is;
// the overlay turns scrolling, keys and taps into flights between its stops.
import { frameMeter } from './frameMeter';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { loadRoute, loadStage1, loadStage2, type Assets, type Stage2 } from './data';
import { World, type Tier } from './world';
import type { VariantKey } from './palette';
import { trailAt } from './progress';
import { CHAPTERS, tour } from './chapters';
import { initialSeason, SEASON_EVENT, type Season } from './Overlay';
import { mist, ROUTE, routeMarks, word } from './words';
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

/** Shared between the loader, the pointer listeners and the frame loop without re-rendering React. */
type Live = {
  horn: Stage2 | null;
  /** a recording or a test holds the camera at a set place (?p, ?s, setProgress) */
  pinned: boolean;
  /** pointer position, -1..1 each way, for a slight look-around */
  mx: number; my: number;
  winter: number;
  /** look-around by dragging: where the drag put the view (radians), its momentum after release, and whether a
   *  drag is under way. Moving on eases it back to the trail. */
  look: { yaw: number; pitch: number; vYaw: number; vPitch: number; dragging: boolean };
};
type Overlay = { alt: HTMLElement | null };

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
  const bearings = useRef<ReturnType<World['bearings']> | null>(null);
  const wordSeen = useRef(-1);

  // created and disposed in an effect so StrictMode's mount/unmount/mount never reuses a disposed world
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = new World(assets, tier, reduce);
    world.current = w;
    hook.hornReady = false;
    w.plates.set(1, 1, 1, 1);
    const params = new URLSearchParams(location.search);
    if (params.has('s')) params.set('p', String(w.jc.pAt(Number(params.get('s')))));
    if (params.has('p')) { live.current.pinned = true; w.progress = Math.min(1, Math.max(0, Number(params.get('p')))); }
    const v = params.get('variant');
    if (v === 'A' || v === 'B' || v === 'C') w.variant = v;
    if (params.has('t')) { fixedTime.current = Number(params.get('t')); introFixed.current = 1; }
    if (reduce) introFixed.current = 1;
    reducedMotion.current = reduce;
    wordSeen.current = -1;
    // start wherever the reader already is: the page works while the terrain streams
    if (!live.current.pinned) w.progress = w.jc.pAt(trailAt(CHAPTERS, tour.at(performance.now()).pos));
    hook.map = (u) => w.jc.pAt(trailAt(CHAPTERS, Math.min(1, Math.max(0, u)) * tour.last));
    hook.setS = (m) => hook.setProgress(w.jc.pAt(m));
    hook.setProgress = (p) => { live.current.pinned = true; w.progress = p; hook.progress = p; };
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
    let bookmark = 0;
    g.onEnter = () => {
      bookmark = tour.target;
      return live.current.pinned ? undefined : CHAPTERS[bookmark].id;
    };
    g.onLeave = (chapter) => {
      const i = CHAPTERS.findIndex(c => c.id === chapter);
      tour.jump(i < 0 ? bookmark : i);
      live.current.pinned = false;
      w.progress = w.jc.pAt(CHAPTERS[tour.target].at);
      return w.jc.at(w.progress, 0, gl.domElement.width / gl.domElement.height).pos;
    };
    hook.ready = true;
    return () => { hook.ready = false; world.current = null; game.current = null; hook.game = null; g.dispose(); w.dispose(); };
  }, [assets, tier, hook, gl, live]);

  const drawn = useRef('');
  useFrame((state) => {
    // someone is using a tool over the landscape: leave the last picture standing and the machine to them
    const size = `${state.gl.domElement.width} ${state.gl.domElement.height}`;
    if (document.documentElement.dataset.busy && size === drawn.current) return;
    drawn.current = size;
    const w = world.current;
    if (!w || (hook.manual && !waiters.current.length)) return;
    const now = performance.now();
    meter.current?.frame(now, state.gl.domElement);
    const dt = Math.min(0.1, (now - last.current) / 1000);
    last.current = now;
    const L = live.current;
    const g = game.current;
    const exploring = !!g && g.mode !== 'tour';
    if (L.horn && !hook.hornReady) { hook.hornReady = w.addStage2(L.horn.horn, L.horn.outer); }

    // Recordings can still scrub the individual ink plates.
    if (introFixed.current != null) {
      const x = introFixed.current;
      const pl = (i: number) => Math.min(1, Math.max(0, (x - i * 0.22) / 0.34));
      w.plates.set(pl(0), pl(1), pl(2), pl(3));
    } else if (w.plates.w < 1) w.plates.set(1, 1, 1, 1);

    const at = tour.at(now);
    if (!L.pinned && !exploring) w.progress = w.jc.pAt(trailAt(CHAPTERS, at.pos));

    // looking around: a drag turns the view (with a little momentum after release); moving on eases it back toward
    // the trail, quicker the faster you go, so a flight always brings your eyes back to the way ahead
    const lk = L.look;
    const speed = Math.abs(at.vel); // stops per second
    if (!lk.dragging) {
      lk.yaw += lk.vYaw * dt; lk.pitch += lk.vPitch * dt;
      const fr = Math.exp(-dt * 3.5);
      lk.vYaw *= fr; lk.vPitch *= fr;
      if (speed > 0.02) {
        const back = 1 - Math.exp(-dt * Math.min(5, speed * 6));
        lk.yaw *= 1 - back; lk.pitch *= 1 - back; lk.vYaw *= 1 - back; lk.vPitch *= 1 - back;
      }
    }
    lk.yaw = Math.max(-2.6, Math.min(2.6, lk.yaw));
    lk.pitch = Math.max(-0.4, Math.min(0.35, lk.pitch));

    // alive while you read: a slow breathing sway that fades in once the camera has settled, and a slight
    // look-around toward the pointer (which fades while you have dragged the view elsewhere)
    const settled = Math.exp(-speed * 40);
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
    // the overlay marks when a sheet is open (html[data-jread]); the print softens behind it
    const reading = exploring ? 0 : document.documentElement.dataset.jread === '1' ? 1 : 0;
    w.blur += (reading - w.blur) * (1 - Math.exp(-dt * 6));

    const c = state.gl.domElement;
    const time = fixedTime.current ?? (now - t0.current) / 1000;
    // the big word rises from behind the ridge and the mist gathers as its stop comes up; both go as you leave
    if (wordSeen.current !== word.version && word.canvas) { wordSeen.current = word.version; w.setWord(word.canvas); }
    {
      const v = tour.view(now), here = exploring || L.pinned ? 0 : v.here;
      // new lettering at the same stop (another project) rises on its own clock
      const fresh = reducedMotion.current ? 1 : Math.min(1, (now - word.at) / 900);
      w.wordInk = word.stop === v.stop ? here * Math.min(1, fresh * 3) : 0;
      w.wordDrop = word.rise * Math.max(1 - here, Math.pow(1 - fresh, 3));
      w.wordSpan = word.span;
      w.mist = here;
      w.mistWide = mist.wide;
      w.mistTop += (mist.top - w.mistTop) * (here < 0.05 ? 1 : 1 - Math.exp(-dt * 5));
      const pace = exploring ? 0 : Math.min(1, speed / 0.8);
      w.rush += (pace - w.rush) * (1 - Math.exp(-dt * 3.5));
      if (reducedMotion.current || fixedTime.current != null) w.rush = 0;
    }
    const gf = g ? g.update(dt, time, () => w.jc.at(w.progress, time, c.width / c.height)) : null;
    const opacity = gf && gf.opacity < 1 ? gf.opacity.toFixed(3) : '';
    if (c.style.opacity !== opacity) c.style.opacity = opacity;
    w.render(state.gl, c.width, c.height, state.viewport.dpr, time, gf);

    // the route up the Matterhorn is drawn by the page, so keep it on the mountain while the view sways
    if (routeMarks.draw && !exploring) {
      bearings.current ??= w.bearings(CHAPTERS.find(ch => ch.id === 'hut')!.at, ROUTE);
      routeMarks.draw(bearings.current.map(d => w.pinned(d)));
    }

    // Reveal only after the renderer has drawn an actual landscape.
    if (!document.documentElement.hasAttribute('data-jready')) document.documentElement.setAttribute('data-jready', '');

    const o = overlay.current;
    if (o.alt) {
      const t = fmtAlt(gf && gf.k > 0.5 ? gameLive.alt : w.jc.altitudeAt(w.progress));
      if (o.alt.textContent !== t) o.alt.textContent = t;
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
  // client-only (dynamic import with ssr: false), so window exists; ?tier=low|high overrides for testing
  const [tier] = useState<Tier>(() => {
    const t = new URLSearchParams(location.search).get('tier');
    return t === 'low' || t === 'high' ? t : detectTier();
  });
  // ?dpr=N renders at a fixed device-pixel ratio (screenshots); reduce fill cost on small or memory-constrained devices
  const [dprSetting] = useState<number | [number, number]>(() => {
    const d = Number(new URLSearchParams(location.search).get('dpr'));
    return d > 0 ? d : [1, tier === 'low' ? 1.15 : 1.5];
  });
  const [hook] = useState<Hook>(() => ({
    ready: false, error: null, progress: 0, variant: 'A', hornReady: false, manual: false,
    setProgress() {}, setS() {}, setVariant() {}, setTime() {}, setIntro() {}, map: () => 0, frame: async () => {}, info: () => null,
    game: null,
  }));
  const live = useRef<Live>({ horn: null, pinned: false, mx: 0, my: 0, winter: 0,
    look: { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, dragging: false } });
  const overlay = useRef<Overlay>({ alt: null });

  useEffect(() => {
    window.__journey = hook;
    return () => { if (window.__journey === hook) delete window.__journey; };
  }, [hook]);

  // Reuse the route request when Strict Mode replays the loader effect.
  const routeRequest = useRef<ReturnType<typeof loadRoute> | null>(null);
  // Render the lake first, then stream the distant peak.
  useEffect(() => {
    let alive = true;
    const low = tier === 'low';
    (async () => {
      const route = await (routeRequest.current ??= loadRoute());
      if (!alive) return;
      const a = await loadStage1(route, low);
      if (!alive) return;
      setAssets(a);
      const horn = await loadStage2(route, low);
      if (alive) live.current.horn = horn;
    })().catch((e) => { hook.error = String(e); console.error(e); });
    return () => { alive = false; };
  }, [tier, hook]);

  useEffect(() => () => {
    document.documentElement.removeAttribute('data-jready');
  }, []);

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
    // drag to look: anywhere on the scene (not on text, a link, button or field). A mouse drags right away; a
    // finger only once it moves sideways, so vertical swipes still move between stops.
    const lk = live.current.look;
    const root = document.documentElement;
    let drag: { id: number; x: number; y: number; t: number; touch: boolean; live: boolean } | null = null;
    const blocked = (t: EventTarget | null) =>
      t instanceof Element && !!t.closest('a, button, input, textarea, select, label, dialog, [data-nodrag]');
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
      {assets && (
        <Canvas
          aria-hidden
          data-terrain
          className={styles.canvas}
          dpr={dprSetting}
          flat
          linear
          gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        >
          <Scene assets={assets} tier={tier} hook={hook} live={live} overlay={overlay} />
        </Canvas>
      )}
      <div className={styles.altimeter} data-tone="light" aria-hidden>
        <span className={styles.stopName}>Elevation</span>
        <span className={styles.alt}>
          <span ref={(e) => { overlay.current.alt = e; }}>2{'\u2009'}539</span>
          <span className={styles.unit}> m</span>
        </span>
      </div>
    </>
  );
}

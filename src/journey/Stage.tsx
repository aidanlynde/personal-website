'use client';
// The /journey canvas. R3F owns the WebGL context, resizing and the frame loop; World renders the
// passes itself (useFrame with priority 1 takes over R3F's default render).
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { loadAssets, type Assets } from './data';
import { World, type Tier } from './world';
import type { VariantKey } from './palette';

type Hook = {
  ready: boolean; error: string | null; progress: number; variant: VariantKey;
  setProgress(p: number): void; setVariant(v: VariantKey): void; setTime(t: number | null): void; frame(): Promise<void>;
  info(): unknown;
};
declare global { interface Window { __journey?: Hook } }

function detectTier(): Tier {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return (coarse && small) || mem <= 4 ? 'low' : 'high';
}

function Scene({ assets, tier, hook }: { assets: Assets; tier: Tier; hook: Hook }) {
  const gl = useThree((s) => s.gl);
  const world = useRef<World | null>(null);
  const fixedTime = useRef<number | null>(null);
  const waiters = useRef<(() => void)[]>([]);
  const t0 = useRef(performance.now());

  // created and disposed in an effect so StrictMode's mount/unmount/mount never reuses a disposed world
  useEffect(() => {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const w = new World(assets, tier, reduce);
    world.current = w;
    const params = new URLSearchParams(location.search);
    if (params.has('p')) w.progress = Math.min(1, Math.max(0, Number(params.get('p'))));
    const v = params.get('variant');
    if (v === 'A' || v === 'B' || v === 'C') w.variant = v;
    if (params.has('t')) fixedTime.current = Number(params.get('t'));
    hook.setProgress = (p) => { w.progress = p; hook.progress = p; };
    hook.setVariant = (v) => { w.variant = v; hook.variant = v; };
    hook.setTime = (t) => { fixedTime.current = t; };
    hook.frame = () => new Promise((r) => waiters.current.push(r));
    hook.info = () => ({ cam: w.jc.at(w.progress, fixedTime.current ?? 0, gl.domElement.width / gl.domElement.height), alt: w.jc.altitudeAt(w.progress) });
    hook.ready = true;
    return () => { hook.ready = false; world.current = null; w.dispose(); };
  }, [assets, tier, hook, gl]);

  useFrame((state) => {
    const w = world.current;
    if (!w) return;
    const c = state.gl.domElement;
    const time = fixedTime.current ?? (performance.now() - t0.current) / 1000;
    w.render(state.gl, c.width, c.height, state.viewport.dpr, time);
    if (waiters.current.length) {
      const ws = waiters.current; waiters.current = [];
      requestAnimationFrame(() => ws.forEach((r) => r()));
    }
  }, 1);
  return null;
}

export default function Stage() {
  const [assets, setAssets] = useState<Assets | null>(null);
  const [progress, setProgress] = useState(0);
  // client-only (dynamic import with ssr: false), so window exists; ?tier=low|high overrides for testing
  const [tier] = useState<Tier>(() => {
    const t = new URLSearchParams(location.search).get('tier');
    return t === 'low' || t === 'high' ? t : detectTier();
  });
  const [hook] = useState<Hook>(() => ({
    ready: false, error: null, progress: 0, variant: 'A',
    setProgress() {}, setVariant() {}, setTime() {}, frame: async () => {}, info: () => null,
  }));
  useEffect(() => {
    window.__journey = hook;
    return () => { if (window.__journey === hook) delete window.__journey; };
  }, [hook]);

  // ?dpr=N renders at a fixed device-pixel ratio (screenshots); live pages cap it at 1.5
  const [dprSetting] = useState<number | [number, number]>(() => {
    const d = Number(new URLSearchParams(location.search).get('dpr'));
    return d > 0 ? d : [1, 1.5];
  });

  useEffect(() => {
    loadAssets(tier === 'low', setProgress).then(setAssets).catch((e) => { hook.error = String(e); console.error(e); });
  }, [tier, hook]);

  return (
    <>
      {assets && (
        <Canvas
          aria-hidden
          style={{ position: 'fixed', inset: 0, width: '100%', height: '100%' }}
          dpr={dprSetting}
          flat
          linear
          gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
        >
          <Scene assets={assets} tier={tier} hook={hook} />
        </Canvas>
      )}
      {!assets && <div data-loading={Math.round(progress * 100)} style={{ position: 'fixed', inset: 0, background: '#EFE6D2' }} />}
    </>
  );
}

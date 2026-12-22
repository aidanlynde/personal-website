// The loop: input -> run (fixed 120 Hz inside) -> camera -> print. The HUD reads `hud` (a tiny store) and never
// touches the world; it calls start() / restart() and the touch overlay feeds `input`.
import { pilot } from './autopilot';
import { ChaseCam } from './camera';
import type { Course } from './course';
import { Input } from './input';
import type { Vec3 } from './math';
import { World } from './render/world';
import { Run, type RunEvent } from './sim/run';
import type { RunSummary } from './scoring';

export type Toast = { id: number; text: string; points: number; kind: RunEvent['kind']; at: number };
export type Hud = {
  phase: Run['phase']; score: number; time: number; speed: number; progress: number; airborne: boolean;
  trick: string; toasts: Toast[]; chain: number; rings: number; carrots: number; crashed: boolean;
  launching: boolean; gliding: boolean; agl: number; finished: RunSummary | null; finalScore: number;
};

type Listener = (h: Hud) => void;

export class Game {
  readonly input = new Input();
  world: World;
  run: Run;
  private cam: ChaseCam;
  private raf = 0;
  private last = 0;
  private time = 0;
  private introT = 0;
  private focus: Vec3 = [0, 0, 0];
  private listeners = new Set<Listener>();
  private toastId = 0;
  private lastPublish = 0;
  onEvent?: (e: RunEvent) => void;
  onFinish?: (summary: RunSummary, score: number) => void;
  hud: Hud;
  practice = false;

  constructor(private canvas: HTMLCanvasElement, readonly course: Course) {
    this.world = new World(canvas, course);
    this.world.reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.run = new Run(course);
    this.cam = new ChaseCam(course);
    this.hud = this.snapshot([]);
    this.input.attach();
    this.resize();
    addEventListener('resize', this.resize);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  subscribe(f: Listener) { this.listeners.add(f); f(this.hud); return () => { this.listeners.delete(f); }; }

  /** begin the run (launch off the summit) */
  start() { this.run.start(); }

  /** a fresh attempt on the same mountain */
  restart() {
    this.run = new Run(this.course);
    this.world.tracks.reset();
    this.cam.cut();
    this.hud = this.snapshot([]);
    this.publish(true);
  }

  private resize = () => {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    // cap the pixel count: the print pass is per pixel, and phones have a lot of them
    const want = Math.min(devicePixelRatio || 1, 2);
    const budget = matchMedia('(pointer: coarse)').matches ? 1.7e6 : 2.6e6;
    const dpr = Math.min(want, Math.sqrt(budget / (w * h)));
    this.world.resize(w, h, Math.max(0.75, dpr));
  };

  private snapshot(toasts: Toast[]): Hud {
    const r = this.run, k = r.k;
    return {
      phase: r.phase, score: r.score, time: r.phase === 'ready' ? 0 : r.time, speed: r.speed, progress: r.progress,
      airborne: !k.grounded && k.air > 0.25, trick: r.trickLabel, toasts, chain: r.chain,
      rings: r.summary.rings, carrots: r.summary.carrots + r.summary.airCarrots, crashed: r.crash > 0,
      launching: r.launching, gliding: r.gliding, agl: k.pos[1] - this.course.groundAt(k.pos[0], k.pos[2]),
      finished: r.phase === 'finished' ? r.summary : null, finalScore: r.phase === 'finished' ? r.breakdown.total : r.score,
    };
  }

  private publish(force = false) {
    const now = performance.now();
    if (!force && now - this.lastPublish < 50) return;
    this.lastPublish = now;
    const toasts = this.hud.toasts.filter(t => this.time - t.at < 1.6);
    this.hud = this.snapshot(toasts);
    for (const f of this.listeners) f(this.hud);
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    this.introT = Math.min(1, this.introT + dt / 2.2);
    this.world.setIntro(this.world.reduceMotion ? 1 : this.introT);
    this.input.poll();
    const r = this.run, wasFinished = r.phase === 'finished';
    r.update(dt, this.input.state);
    let force = false;
    for (const e of r.events) {
      if (e.label) this.hud.toasts.push({ id: ++this.toastId, text: e.label, points: e.points, kind: e.kind, at: this.time });
      this.onEvent?.(e);
      force = true;
    }
    r.events = [];
    if (!wasFinished && r.phase === 'finished') this.onFinish?.(r.summary, r.breakdown.total);
    const pose = r.pose();
    this.world.bunny.update(pose, 0);
    this.world.bunny.focus(this.focus);
    const view = this.cam.update(pose, this.focus, dt, this.world.cam.aspect, r.phase);
    this.world.render(view, pose, r, this.time, dt);
    this.publish(force);
  };

  /** testing: let the autopilot ride for a while (simulated, instantly), then keep drawing */
  autopilot(seconds: number, tricks = false) {
    if (this.run.phase === 'ready') this.run.start();
    for (let t = 0; t < seconds && this.run.phase !== 'finished'; t += 1 / 60) {
      this.run.update(1 / 60, pilot(this.run, { tricks }));
      if (this.run.phase === 'ski') { const p = this.run.pose(); if (!p.crash) this.world.tracks.push(p.pos, p.yaw, !p.airborne); }
    }
    this.run.events = [];
    this.cam.cut();
  }
  /** testing: ride until a condition holds */
  autopilotUntil(test: (r: Run) => boolean, tricks = false, max = 300) {
    if (this.run.phase === 'ready') this.run.start();
    for (let t = 0; t < max && !test(this.run) && this.run.phase !== 'finished'; t += 1 / 60) this.run.update(1 / 60, pilot(this.run, { tricks }));
    this.run.events = [];
    this.cam.cut();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.resize);
    this.input.detach();
    this.world.dispose();
  }
}

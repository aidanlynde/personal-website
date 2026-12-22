// One daily run, headless: launch from the summit, glide across the gorge through the rings, touch down on the
// meadow and ski the piste to the finish. Stepped at a fixed 120 Hz so it plays the same on every device. Emits
// events for the HUD and sounds, and keeps the summary the score comes from.
import type { Course } from '../course';
import { clamp, finite, lerp, STEP, wrap, yawOf, type Vec3 } from '../math';
import { breakdown, emptySummary, gatePoints, landingPoints, POINTS, type Landing, type RunSummary } from '../scoring';
import { emptyInput, newKin, Obstacles, speedOf, tumble, type Ctx, type InputState, type Kin, type World } from './common';
import { newWing, stepGlide, type Wing } from './glide';
import { stepSki } from './ski';
import { Tricks } from './tricks';

export type Phase = 'ready' | 'glide' | 'ski' | 'finished';
export type RunEvent = { kind: 'ring' | 'carrot' | 'gate' | 'miss' | 'trick' | 'crash' | 'land' | 'finish' | 'launch' | 'pop' | 'bail'; points: number; label: string };

/** What the avatar needs to draw the bunny. */
export type Pose = {
  mode: 'stand' | 'run' | 'glide' | 'ski';
  pos: Vec3; yaw: number; pitch: number; roll: number; speed: number; phase: number; crouch: number; steer: number;
  brake: number; airborne: boolean; crash: number; flip: number; spin: number;
  wing: { bank: number; brakeL: number; brakeR: number; open: number } | null;
};

const CRASH_T = 1.2;

export class Run {
  phase: Phase = 'ready';
  time = 0;
  k: Kin = newKin();
  summary: RunSummary = emptySummary();
  score = 0;
  events: RunEvent[] = [];
  /** gates and carrots already decided (by index), rings taken */
  gateDone: boolean[];
  carrotTaken: boolean[];
  ringTaken: boolean[];
  chain = 0;
  crash = 0;
  /** previous step's position, for interpolation and crossings */
  prev: Vec3 = [0, 0, 0];
  private w: World;
  private wing: Wing | null = null;
  private tricks = new Tricks();
  private acc = 0;
  private jumpWas = false;
  private hopQueued = false;
  private safe: { pos: Vec3; yaw: number; t: number }[] = [];
  private airStart = 0;
  private fold = 0;
  private stuck = 0;

  constructor(readonly course: Course) {
    this.w = { course, obstacles: new Obstacles(course.trees), time: 0 };
    this.gateDone = course.gates.map(() => false);
    this.carrotTaken = course.carrots.map(() => false);
    this.ringTaken = course.rings.map(() => false);
    const l = course.launch;
    this.k.pos = [...l.pos] as Vec3;
    this.k.yaw = l.yaw;
    this.prev = [...this.k.pos] as Vec3;
  }

  get progress() {
    const c = this.course, z = this.k.pos[2], total = c.glide + c.length;
    return clamp((c.glide - z) / total, 0, 1);
  }
  get speed() { return speedOf(this.k); }
  get gliding() { return this.phase === 'glide'; }
  get launching() { return !!this.wing && this.wing.launch > 0; }
  get trickLabel() { return this.tricks.rotating || this.tricks.moves.length ? this.tricks.label : ''; }
  get breakdown() { return breakdown(this.summary, this.course.par); }

  private emit(kind: RunEvent['kind'], points: number, label: string) {
    this.events.push({ kind, points, label });
    this.score = Math.max(0, this.score + points);
  }

  start() {
    if (this.phase !== 'ready') return;
    this.phase = 'glide';
    this.wing = newWing();
    this.emit('launch', 0, 'Go!');
  }

  update(dt: number, input: InputState) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    if (input.jump && !this.jumpWas) this.hopQueued = true;
    this.jumpWas = input.jump;
    if (this.phase === 'ready') { this.prev = [...this.k.pos] as Vec3; return; }
    if (input.trick && this.phase === 'ski' && (!this.k.grounded || this.hopQueued) && !this.crash) {
      this.tricks.start(input.trick, input.trick === 'spin' ? input.move[0] > 0.2 : input.brake);
    }
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.prev = [...this.k.pos] as Vec3;
      this.step(STEP, this.phase === 'finished' ? { ...emptyInput(), brake: this.speed > 3 } : input, this.hopQueued);
      this.hopQueued = false;
    }
    this.fold = Math.max(0, this.fold - dt * 1.6);
  }

  /** interpolation factor for drawing between the last two steps */
  get alpha() { return this.acc / STEP; }

  private step(h: number, inp: InputState, hop: boolean) {
    const k = this.k, c = this.course;
    if (this.phase !== 'finished') this.time += h;
    this.w.time = this.time;
    if (this.crash > 0) {
      tumble(k, h, this.w);
      this.crash -= h;
      if (this.crash <= 0) this.respawn();
      return;
    }
    const ctx: Ctx = { w: this.w, inp, here: { surf: c.surfaceAt(k.pos[0], k.pos[2]) }, hop };
    if (this.phase === 'glide' && this.wing) {
      const before = k.pos[1];
      const out = stepGlide(k, this.wing, h, ctx);
      this.checkRings(before);
      if (out === 'crash') return this.bail('Into the trees');
      if (out === 'snow') return this.touchdown();
      return;
    }
    // A/D chooses the spin direction while rotating, without turning the skis sideways.
    const controls = !k.grounded && (this.tricks.rotating || inp.heldTrick) && inp.move[0]
      ? { ...inp, move: [0, inp.move[1]] as [number, number] } : inp;
    const takeoff = k.takeoff;
    const wasGrounded = k.grounded;
    let out = stepSki(k, h, { ...ctx, inp: controls });
    if (!this.tricks.step(h, k.grounded, inp)) out = 'crash';
    if (!finite(k.pos) || !finite(k.vel)) return this.respawn();
    if (wasGrounded && !k.grounded && k.takeoff) { this.airStart = this.time; this.emit('pop', 0, ''); }
    if (out === 'crash') return this.bail(this.tricks.rotating ? 'Over-rotated' : 'Wipeout');
    if (takeoff && k.grounded) this.landKicker(takeoff);
    else if (k.grounded && this.tricks.landed.length) this.tricks.landed = []; // hop tricks are for style only

    this.checkGates();
    this.checkCarrots();
    // keep safe points to come back to after a crash: grounded, on the piste, moving
    if (k.grounded && c.surfaceAt(k.pos[0], k.pos[2]) === 'piste' && this.speed > 3 && !c.rampHeight(k.pos[0], k.pos[2])) {
      const last = this.safe[this.safe.length - 1];
      if (!last || this.time - last.t > 1) {
        this.safe.push({ pos: [...k.pos] as Vec3, yaw: yawOf(k.vel), t: this.time });
        if (this.safe.length > 12) this.safe.shift();
      }
    }
    // out of bounds: too far into the forest, or back in the gorge
    const d = Math.abs(k.pos[0] - c.centre(k.pos[2])) - c.halfWidth(k.pos[2]);
    if (d > 55) return this.bail('Out of bounds');
    if (k.pos[2] > c.landing.z0 + 25 && k.grounded) return this.bail('Short landing');
    // stopped dead with nothing pushing: give a nudge back to the line
    this.stuck = this.speed < 0.4 && this.phase === 'ski' && !inp.move[1] ? this.stuck + h : 0;
    if (this.stuck > 6) return this.bail('Stuck');
    if (this.phase === 'ski' && k.pos[2] <= -c.length) {
      this.phase = 'finished';
      this.summary.time = Math.round(this.time * 1000) / 1000;
      const b = this.breakdown;
      this.emit('finish', b.time, 'Finish!');
      this.score = b.total;
    }
  }

  private checkRings(beforeY: number) {
    const k = this.k, p = this.prev;
    this.course.rings.forEach((r, i) => {
      if (this.ringTaken[i]) return;
      // crossed the ring's plane (it faces up the course) inside its radius
      if (p[2] >= r.z && k.pos[2] < r.z) {
        const t = (p[2] - r.z) / (p[2] - k.pos[2]);
        const x = lerp(p[0], k.pos[0], t), y = lerp(beforeY, k.pos[1], t);
        if (Math.hypot(x - r.x, y - r.y) <= r.r) {
          this.ringTaken[i] = true;
          this.summary.rings++;
          this.emit('ring', POINTS.ring, 'Ring');
        }
      }
    });
  }

  private checkGates() {
    const k = this.k, p = this.prev;
    this.course.gates.forEach((g, i) => {
      if (this.gateDone[i] || !(p[2] >= g.z && k.pos[2] < g.z)) return;
      this.gateDone[i] = true;
      const t = (p[2] - g.z) / (p[2] - k.pos[2]), x = lerp(p[0], k.pos[0], t);
      if (Math.abs(x - g.x) <= g.half) {
        this.chain++;
        this.summary.gates += '1';
        this.emit('gate', gatePoints(this.chain), this.chain > 1 ? 'Flow ×' + this.chain : 'Clean gate');
      } else {
        this.chain = 0;
        this.summary.gates += '0';
        this.emit('miss', 0, 'Gate missed');
      }
    });
  }

  private checkCarrots() {
    const k = this.k;
    this.course.carrots.forEach((c, i) => {
      if (this.carrotTaken[i]) return;
      const dx = k.pos[0] - c.x, dz = k.pos[2] - c.z;
      if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return;
      // the body is about a metre tall: reach from the skis to the ears
      const dy = c.y - (k.pos[1] + 0.6);
      if (Math.hypot(dx, dz) < 1.5 && Math.abs(dy) < (c.air ? 1.5 : 1.2)) {
        this.carrotTaken[i] = true;
        if (c.air) this.summary.airCarrots++; else this.summary.carrots++;
        this.emit('carrot', c.air ? POINTS.airCarrot : POINTS.carrot, c.air ? 'Sky carrot' : '');
      }
    });
  }

  private landKicker(lip: NonNullable<Kin['takeoff']>) {
    const moves = this.tricks.landed;
    this.tricks.landed = [];
    const kIndex = this.course.kickers.indexOf(lip);
    const air = Math.round((this.time - this.airStart) * 100) / 100;
    const l: Landing = { k: kIndex, spins: moves.filter(m => m === 'spin').length, flips: moves.filter(m => m === 'flip').length, air };
    l.spins = Math.min(l.spins, 4); l.flips = Math.min(l.flips, 4 - l.spins);
    const pts = landingPoints(l);
    const before = this.summary.landings.find(x => x.k === kIndex);
    const label = moves.length ? trickName(l) : air > 1.2 ? 'Big air' : 'Clean landing';
    if (!before) { this.summary.landings.push(l); this.emit('trick', pts, label); }
    else if (pts > landingPoints(before)) {
      this.summary.landings[this.summary.landings.indexOf(before)] = l;
      this.emit('trick', pts - landingPoints(before), label + ' (better)');
    } else this.emit('land', 0, label);
  }

  /** a crash: tumble a moment, then back to the last safe point */
  private bail(label: string) {
    const k = this.k;
    this.tricks = new Tricks();
    this.chain = 0;
    this.crash = CRASH_T;
    this.summary.crashes++;
    k.yawRate = (k.yawRate >= 0 ? 1 : -1) * (3 + Math.min(6, this.speed * 0.4));
    if (this.phase === 'glide') { this.phase = 'ski'; this.wing = null; k.vel[0] *= 0.4; k.vel[2] *= 0.4; }
    this.emit('crash', POINTS.crash, label);
  }

  private touchdown() {
    const k = this.k, c = this.course;
    this.wing = null;
    this.fold = 1;
    this.phase = 'ski';
    if (k.pos[2] > c.landing.z0 + 25) return this.bail('Short landing');
    // keep the glide's momentum, pointed down the hill
    const sp = Math.min(16, this.speed);
    const yaw = yawOf(k.vel);
    k.yaw = yaw; k.vel = [Math.sin(yaw) * sp, 0, -Math.cos(yaw) * sp];
    k.grounded = true; k.air = 0; k.squash = 0.6;
    this.emit('land', 0, 'Touchdown! Skis on');
  }

  private respawn() {
    const k = this.k, c = this.course;
    const pick = (() => { for (let i = this.safe.length - 1; i >= 0; i--) if (this.time - this.safe[i].t >= 2.5) return this.safe[i]; return this.safe[0]; })();
    let pos: Vec3, yaw: number;
    if (pick) { pos = [...pick.pos] as Vec3; yaw = pick.yaw; }
    else {
      const z = Math.min(k.pos[2], 20); pos = [c.centre(z), 0, z]; yaw = c.heading(z);
    }
    // always back on the line of the run, clear of trees for a few metres ahead
    if (Math.abs(pos[0] - c.centre(pos[2])) > c.halfWidth(pos[2]) - 3) pos[0] = c.centre(pos[2]);
    const clear = (x: number, z: number) => !c.trees.some(t => Math.abs(t.x - x) < 3.5 && t.z < z + 2 && t.z > z - 22);
    if (!clear(pos[0], pos[2])) {
      const cx = c.centre(pos[2]), w = c.halfWidth(pos[2]) - 3;
      for (const d of [0, 4, -4, 8, -8, 12, -12, 16, -16]) if (Math.abs(d) <= w && clear(cx + d, pos[2])) { pos[0] = cx + d; yaw = c.heading(pos[2]); break; }
    }
    pos[1] = c.groundAt(pos[0], pos[2]);
    k.pos = pos; this.prev = [...pos] as Vec3;
    yaw = wrap(lerp(0, wrap(yaw - c.heading(pos[2])), 0.3) + c.heading(pos[2]));
    k.yaw = yaw; k.yawRate = 0; k.vel = [Math.sin(yaw) * 7, 0, -Math.cos(yaw) * 7];
    k.grounded = true; k.air = 0; k.hopping = false; k.takeoff = undefined; k.roll = 0; k.steer = 0; k.brake = 0;
    this.crash = 0; this.stuck = 0;
    this.phase = this.phase === 'finished' ? 'finished' : 'ski';
    this.safe = this.safe.filter(s => s.t <= (pick?.t ?? Infinity));
    if (pick) pick.t = this.time - 2.5; // usable again straight away
  }

  pose(): Pose {
    const k = this.k, a = this.alpha, p = this.prev;
    const pos: Vec3 = [lerp(p[0], k.pos[0], a), lerp(p[1], k.pos[1], a), lerp(p[2], k.pos[2], a)];
    const wing = this.wing;
    const mode: Pose['mode'] = this.phase === 'ready' ? 'stand' : wing ? (wing.launch > 0 ? 'run' : 'glide') : 'ski';
    return {
      mode, pos, yaw: k.yaw, pitch: k.pitch, roll: k.roll, speed: this.speed, phase: k.phase, crouch: k.crouch,
      steer: k.steer, brake: k.brake, airborne: !k.grounded && k.air > 0.08, crash: this.crash > 0 ? 1 : 0,
      flip: this.tricks.flip, spin: this.tricks.spin,
      wing: wing ? { bank: wing.bank, brakeL: wing.brakeL, brakeR: wing.brakeR, open: wing.open } : this.fold > 0 ? { bank: 0, brakeL: 1, brakeR: 1, open: -this.fold } : null,
    };
  }
}

export function trickName(l: Landing) {
  const parts: string[] = [];
  if (l.spins) parts.push(l.spins > 1 ? `${l.spins * 360}` : '360');
  if (l.flips) parts.push(l.flips > 1 ? `${['', '', 'Double', 'Triple', 'Quad'][l.flips]} flip` : 'Flip');
  return parts.join(' + ') || 'Clean';
}

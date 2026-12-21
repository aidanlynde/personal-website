import { approach, clamp, ease, smooth, STEP, wrap } from '../player/common';
import type { AvatarPose, CamView, Ground, InputState, Vec3 } from '../types';
import { direction, GATES, HALF_GATE, JUMPS, LENGTH, point, SPLIT, surface, turn, width } from './course';

export type RecordRun = { time: number; splits: number[] };
export type RunPhase = 'ready' | 'riding' | 'paused' | 'crashed' | 'finished';
const key = 'journey.schwarzsee.v3';
const splitStep = 5;
export function personalBest(): RecordRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(key) || 'null');
    if (r?.time > 0 && Number.isFinite(r.time) && r.splits?.length === LENGTH / splitStep + 1 &&
        r.splits.every(Number.isFinite)) return r;
  } catch { /* Storage can be disabled. */ }
  return null;
}

// Arcade bike controller in trail coordinates. Yaw is integrated independently of the trail.
// The rider controls the line, carries momentum through corners and pumps the lips.
export class Run {
  phase: RunPhase = 'ready';
  d = 0;
  lane = 0;
  speed = 0;
  elapsed = 0;
  peak = 0;
  gate = 0;
  hits = 0;
  chain = 0;
  longest = 0;
  airtime = 0;
  best = personalBest();
  previous = this.best;
  record = false;
  delta = 0;
  message = '';
  until = 0;
  boost = 0;
  air = 0;
  private vertical = 0;
  private pump = 0;

  private cameraSlip = 0;
  crashTime = 0;
  get restartDue() { return this.phase === 'crashed' && this.crashTime >= 1.25; }
  rough = false;
  private acc = 0;
  private hopHeld = false;
  private hopQueued = false;
  private splits = [0];
  private cameraLane = 0;
  private compression = 0;
  private fork = 0;
  private edge = false;
  private fov = 62;
  pose: AvatarPose = {
    activity: 'bike', pos: point(0), yaw: direction(0), pitch: 0, roll: 0, speed: 0, phase: 0,
    crouch: 0.3, steer: 0, brake: 0, airborne: false, crash: 0,
  };
  ground: Ground = {
    groundAt: () => surface(this.d, this.lane),
    normalAt: () => {
      const a = direction(this.d), f = this.grade(), r = surface(this.d, this.lane + 0.5) - surface(this.d, this.lane - 0.5);
      const m = Math.hypot(f, r, 1);
      return [(-Math.sin(a) * f - Math.cos(a) * r) / m, 1 / m, (Math.cos(a) * f - Math.sin(a) * r) / m];
    },
  };
  private grade() {
    return (surface(this.d + 2, this.lane) - surface(this.d - 2, this.lane)) / 4;
  }
  private announce(text: string) {
    this.message = text;
    this.until = this.elapsed + 1.05;
  }
  private wipeout(reason: string) {
    this.phase = 'crashed';
    this.message = reason;
    this.speed = this.pose.speed = 0;
    this.pose.crash = 1;
    this.pose.airborne = false;
  }

  update(dt: number, input: InputState) {
    if (this.phase === 'crashed') {
      this.crashTime += Math.min(dt, .1);
      this.air = Math.max(0, this.air - 18 * this.crashTime * dt);
      this.pose.pos = point(this.d, this.lane, this.air);
      return;
    }
    if (this.phase === 'ready' && (input.move[1] > 0.1 || (input.throttle ?? 0) > 0.1)) this.phase = 'riding';
    if (this.phase !== 'riding') return;
    if (input.jump && !this.hopHeld) this.hopQueued = true;
    this.hopHeld = input.jump;
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP && this.phase === 'riding') {
      this.step(input);
      this.acc -= STEP;
    }
  }

  private step(input: InputState) {
    const h = STEP, p = this.pose, before = this.d;
    if (!this.elapsed) this.speed = 6;
    const corner = turn(this.d), grade = this.grade();
    const tuck = input.boost || input.move[1] > 0.2 || (input.throttle ?? 0) > 0.2;
    const steer = input.move[0];
    p.steer = approach(p.steer, steer, h * 14);
    p.brake = approach(p.brake, input.brake ? 1 : input.brakeAmt ?? 0, h * 12);
    const depth = Math.abs(this.lane) - width(this.d);
    const rough = this.rough = depth > 0;
    if (rough && !this.edge) this.announce('Loose dirt');
    this.edge = rough;
    const v = this.speed;
    const force = 2.6 - 9.81 * clamp(grade, -0.42, 0.14) + (tuck ? 3 : 0) + (this.boost > 0 ? 6 : 0);
    const drag = v * v * (tuck ? 0.011 : 0.014) + p.brake * 17 + smooth(0, 1.8, depth) * clamp((v - 9)*1.4, 0, 15);
    this.speed = clamp(v + h * (this.air > 0 ? -0.35 : force - drag), 0, this.boost > 0 ? 32 : Math.max(30, v - h * 2));
    this.boost = Math.max(0, this.boost - h);
    // Project the bike's own velocity onto the trail frame. Steering rotates
    // the bike. Grip damps the angle, but never pulls a line back to centre.
    const tangent = direction(before);
    let slip = wrap(p.yaw - tangent);
    const grip = this.air ? .22 : rough ? .82 : 1;
    const lock = 1.64 + .38*p.brake - .31*smooth(17,32,v);
    const yawRate = p.steer * lock * grip;
    slip += (yawRate - slip * grip * 2.9) * h;
    slip = clamp(slip, -.68, .68);
    const step = this.speed * h;
    this.lane += Math.sin(slip)*step;
    // Allow a little loose shoulder for recoveries before a full departure.
    if (Math.abs(this.lane) >= Math.min(5.1, width(this.d) + 2)) {
      return this.wipeout('Off trail');
    }
    p.yaw = wrap(tangent + slip);
    const ds = step * Math.cos(slip) / clamp(1 - corner * this.lane, .83, 1.18);
    this.d = Math.min(LENGTH, before + ds);
    this.elapsed += h * (ds ? (this.d - before) / ds : 1);


    if (before < SPLIT[0] && this.d >= SPLIT[0]) {
      this.fork = this.lane < 0 ? -1 : 1;
      this.announce(this.fork < 0 ? 'Rock chute' : 'High line');
    }
    if (this.d >= SPLIT[0] && this.d <= SPLIT[1]) {
      const limit = Math.min(1.9, (this.d - SPLIT[0]) * 0.2, (SPLIT[1] - this.d) * 0.2);
      if (this.fork * this.lane < limit * .78 && this.air < 1.3) return this.wipeout('Rock strike');
      this.lane = this.fork * Math.max(limit, this.fork * this.lane);
    }

    const gate = GATES[this.gate];
    if (gate && this.d >= gate[0]) {
      this.gate++;
      if (Math.abs(this.lane - gate[1]) <= HALF_GATE) {
        this.hits++;
        this.longest = Math.max(this.longest, ++this.chain);
        this.boost = 1.5 + Math.min(3, this.chain) * 0.4;
        this.announce(this.chain > 1 ? 'Flow ×' + this.chain : 'Clean gate');
      } else {
        this.chain = 0;
        this.announce(this.fork > 0 && this.d < SPLIT[1] ? 'Bypass' : 'Gate missed');
      }
    }
    const lip = JUMPS.find(x => before < x && this.d >= x && (x !== 990 || this.fork < 0));
    // Buffer a pop on the ramp until the lip. Aim at the actual downslope
    // so a steep drop after takeoff doesn't launch the rider past the next gate.
    if (this.hopQueued && !this.air && v > 5) {
      this.pump = JUMPS.find(x => x >= before && x - before <= 9 && (x !== 990 || this.fork < 0)) ?? 0;
    }
    if (!this.air && (lip || (this.hopQueued && !this.pump && v > 5))) {
      const timed = !!lip && this.pump === lip;
      if (lip) p.pos[1] = surface(lip, this.lane);
      this.pump = 0;
      if (timed) {
        this.announce('Perfect pop');
        this.boost = 3;
        this.speed = Math.min(32, this.speed + 4);
      }
      const flight = timed ? 1.35 : lip ? 0.94 : 0.52;
      const landing = surface(before + flight * this.speed, this.lane);
      this.vertical = (landing - p.pos[1]) / flight + 5.75 * flight;
    }
    this.peak = Math.max(this.peak, this.speed);
    this.hopQueued = false;
    const floor = surface(this.d, this.lane);
    if (this.air > 0 || this.vertical !== 0) {
      this.vertical -= 11.5 * h;
      this.air = Math.max(lip ? 0.05 : 0, p.pos[1] + this.vertical * h - floor);
      if (!this.air) { this.vertical = 0; this.compression = 0.42; }
      else this.airtime += h;
    }
    this.compression *= Math.exp(-h * 9);
    p.pos = point(this.d, this.lane, this.air);
    this.cameraSlip += (slip - this.cameraSlip) * ease(h, .13);
    p.roll += (clamp(yawRate * Math.min(v / 24, .58) + corner * v * .16, -0.78, 0.78) - p.roll) * ease(h, 0.09);
    p.pitch += (Math.atan(this.air ? this.vertical / Math.max(v, 8) : grade) - p.pitch) * ease(h, 0.08);
    p.speed = this.speed;
    p.airborne = this.air > 0.08;
    p.crouch = Math.min(1, (tuck && v > 12 ? 0.78 : 0.28) + this.compression);
    if (tuck && v < 14) p.phase += ds * 1.4;
    this.cameraLane += (this.lane - this.cameraLane) * ease(h, 0.15);
    this.fov += (61 + v * 0.58 + (this.boost > 0 ? 4 : 0) - this.fov) * ease(h, 0.22);
    if (this.d >= this.splits.length * splitStep) {
      if (this.previous) this.delta = this.elapsed - this.previous.splits[this.splits.length];
      this.splits.push(this.elapsed);
    }
    if (this.d >= LENGTH) {
      this.phase = 'finished';
      if (!this.best || this.elapsed < this.best.time) {
        this.best = { time: this.elapsed, splits: this.splits };
        this.record = true;
        try { localStorage.setItem(key, JSON.stringify(this.best)); } catch { /* optional */ }
      }
    }
  }

  view(reduced: boolean): CamView {
    const s = this.d, side = this.cameraLane;
    const staging = 1 - smooth(0, 24, Math.min(s, LENGTH - s));
    const pos = point(s - (5.6 + staging * 2), side * .94 - this.cameraSlip * 2.3);
    const y = (surface(s - 10, side) + surface(s - 5, side) + surface(s, side) +
      surface(s + 5, side) + surface(s + 10, side)) / 5;
    pos[1] = Math.max(pos[1] + 1.6, y + 3.25 + this.air * 0.65);
    const aim = point(s + 5, side * .78 + this.cameraSlip * 2.6);
    aim[1] = y + 1.38 + this.air * 0.38 + (surface(s + 15, side) - surface(s - 5, side)) * 0.22;
    if (staging) {
      pos[1] += 1.4 * staging;
      aim[1] -= 4.2 * staging;
    }
    const len = Math.hypot(...aim.map((x, i) => x - pos[i]));
    const dir = aim.map((x, i) => (x - pos[i]) / len) as Vec3;
    return { pos, dir, up: [0, 1, 0], near: 0.24, far: 90000, fovY: (reduced ? 67 : this.fov) * Math.PI / 180 };
  }
}

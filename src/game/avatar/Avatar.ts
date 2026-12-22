// The player's figure and gear, hand-built in the print style and drawn into the plates like everything else.
// Each frame the AvatarPose is smoothed (activity switches, flags and controls ease over ~0.1-0.25 s), every activity
// with weight is posed on the rig and the results blended, a crash tumble is laid over the top, and the gear follows:
// the bike, the wing and its lines, the rope and the second on it, lift cars, and a contact shadow on the ground.
import * as THREE from 'three';
import type { Activity, AvatarPose, Ground } from '../types';
import { yawOf } from '../types';
import { B, Figure, GEAR, worldOf } from './figure';
import { BRAKE_SPANS, Bike, carKind, InkLines, LiftCars, NS_WING, Shadow, Wing, WING_ROWS, WING_SPANS, wingPoint, type WingState } from './gear';
import { accumulate } from './mesh';
import { poseBike, poseClimb, poseDive, poseFoot, poseGlideAir, poseGlideRun, poseLift, poseSki, poseTumble, type Params } from './poses';

export type AvatarOpts = {
  /** the ground under the player: contact shadow, feet on side slopes, the pilot's height */
  ground?: Ground;
  /** 0 summer .. 1 winter (outfit and inks); setWinter() works too */
  winter?: () => number;
};

const ACTS: Activity[] = ['foot', 'bike', 'ski', 'glide', 'climb', 'lift'];
type Slot = 'foot' | 'bike' | 'ski' | 'glideRun' | 'glideAir' | 'climb' | 'lift';
const SLOTS: Slot[] = ['foot', 'bike', 'ski', 'glideRun', 'glideAir', 'climb', 'lift'];
/** contact shadow half-axes (across, along) per activity */
const SHADOW: Record<Activity, [number, number]> = { foot: [0.42, 0.42], bike: [0.38, 1.0], ski: [0.5, 1.0], glide: [0.6, 0.6], climb: [0.45, 0.45], lift: [0.5, 0.5] };

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const UP = new THREE.Vector3(0, 1, 0);

export class Avatar {
  /** goes into world.gameLayer; its children are placed in world coordinates */
  readonly object = new THREE.Group();
  /** testing: fields laid over the incoming pose, so any activity can be shown without the player driving it */
  debugPose: Partial<AvatarPose> | null = null;

  private me: Figure;
  private second: Figure;
  private bike: Bike;
  private wing: Wing;
  private lines = new InkLines();
  private cars: LiftCars;
  private shadow = new Shadow();
  private winter = false;
  private merged = {} as AvatarPose;

  private p: Params = {
    time: 0, speed: 0, phase: 0, grabWeight: 0, tweak: 0, spread: 0, crouch: 0, steer: 0, brake: 0, air: 0, pitch: 0, roll: 0,
    n: new THREE.Vector3(0, 1, 0), qG: new THREE.Quaternion(),
    bank: 0, brakeL: 0, brakeR: 0, agl: 0, reach: 0, car: 'gondola', carYaw: 0, plantL: 0, plantR: 0, winter: false,
  };
  private w: Record<Activity, number> = { foot: 1, bike: 0, ski: 0, glide: 0, climb: 0, lift: 0 };
  private slotW: Record<Slot, number> = { foot: 0, bike: 0, ski: 0, glideRun: 0, glideAir: 0, climb: 0, lift: 0 };
  private buf: Float32Array;
  private out: Float32Array;
  private tmp: Float32Array;
  private mix: Float32Array;
  private wingOpen = 0;
  private crashing = false;
  private crashT = 0;
  private crashW = 0;
  /** pole plants: time left in each side's plant, the side of the current turn, skate poling */
  private plant = [0, 0];
  private turn = 0;
  private skate = 0;
  private lastPhase = 0;
  private started = false;
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private riser = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private ws: WingState = { open: 0, brakeL: 0, brakeR: 0 };

  constructor(sun: THREE.Vector3, private opts: AvatarOpts = {}) {
    this.me = new Figure(sun);
    this.second = new Figure(sun, true);
    this.bike = new Bike(sun, this.me.pal);
    this.wing = new Wing(sun, this.me.pal);
    this.cars = new LiftCars(sun, this.me.pal);
    const g = this.me.group;
    g.add(this.bike.group, this.wing.pivot, this.lines.mesh, this.cars.group);
    this.second.group.visible = false;
    this.object.add(g, this.second.group, this.shadow.mesh);
    const n = this.me.rig.size;
    this.buf = new Float32Array(n); this.out = new Float32Array(n); this.tmp = new Float32Array(n); this.mix = new Float32Array(n);
    this.object.visible = false;
  }

  setWinter(w: boolean) { this.winter = w; }

  update(pose: AvatarPose, dt: number, time: number) {
    const P = this.debugPose ? Object.assign(this.merged, pose, this.debugPose) : pose;
    dt = clamp(dt, 0, 0.1);
    const first = !this.started;
    this.started = true;
    const e = (tau: number) => (first ? 1 : 1 - Math.exp(-dt / tau));
    const winter = this.opts.winter ? this.opts.winter() > 0.5 : this.winter;
    this.me.setWinter(winter); this.second.setWinter(winter);

    // ---- smoothed terms
    const p = this.p, act = P.activity, gr = this.opts.ground;
    p.time = time; p.winter = winter; p.phase = P.phase;
    p.speed += (P.speed - p.speed) * e(0.12);
    p.grab = P.grab;
    p.grabWeight = P.grabWeight ?? 0;
    p.tweak += ((P.style === 'left' ? 1 : P.style === 'right' ? -1 : 0) - p.tweak) * e(.07);
    p.spread += ((P.style === 'spread' ? 1 - p.grabWeight : 0) - p.spread) * e(.07);
    p.crouch += ((P.style === 'tuck' ? 1 : P.style === 'spread' ? .15 : P.crouch) - p.crouch) * e(0.1);
    p.steer += (P.steer - p.steer) * e(0.1);
    p.brake += (P.brake - p.brake) * e(0.1);
    p.air += ((P.airborne ? 1 : 0) - p.air) * e(0.12);
    p.pitch += (P.pitch - p.pitch) * e(0.1);
    p.roll += (P.roll - p.roll) * e(0.08);
    if (P.wing) {
      p.bank += (P.wing.bank - p.bank) * e(0.1);
      p.brakeL += (P.wing.brakeL - p.brakeL) * e(0.08);
      p.brakeR += (P.wing.brakeR - p.brakeR) * e(0.08);
    }
    this.wingOpen += ((P.wing ? P.wing.open : 0) - this.wingOpen) * e(0.15);
    if (P.climb) p.reach = P.climb.reach;
    if (P.lift) { p.car = carKind(P.lift.kind); p.carYaw = wrap(P.lift.yaw - P.yaw); }
    // the ground: its normal turned into the player's frame, and the height under the player
    const gy = gr ? gr.groundAt(P.pos[0], P.pos[2]) : P.pos[1];
    if (gr) {
      const nn = gr.normalAt(P.pos[0], P.pos[2]);
      this.v.set(nn[0], nn[1], nn[2]).applyAxisAngle(UP, P.yaw);
      p.n.lerp(this.v, e(0.1)).normalize();
    }
    p.qG.setFromUnitVectors(UP, p.n);
    p.agl = Math.max(0, P.pos[1] - gy);
    const seated = P.lift?.seated ?? (act === 'lift' ? 1 : 0);
    for (const a of ACTS) {
      const weight = a === 'lift' ? seated : a === act ? 1-seated : 0;
      this.w[a] += (weight-this.w[a]) * e(0.09);
    }
    this.poles(P, dt);

    // ---- the player's group: at the contact point, facing the heading
    const g = this.me.group;
    g.position.set(P.pos[0], P.pos[1], P.pos[2]);
    g.rotation.set(P.flip ?? 0, -P.yaw + (P.spin ?? 0), 0, 'YXZ');
    if (P.cork) {
      g.rotation.set(0, -P.yaw, 0);
      g.rotateOnAxis(this.v.set(P.cork, 1, 0).normalize(), P.spin ?? 0);
    }
    g.rotateY(p.tweak * .95);
    g.rotateZ(p.tweak * .38);
    if (P.flip || P.cork || p.tweak) {
      g.position.y += 1;
      g.position.sub(this.v.set(0, 1, 0).applyQuaternion(g.quaternion));
    }
    g.updateMatrixWorld();

    // ---- the bike first: the rider's hands and feet go to its grips and pedals
    const bw = this.w.bike;
    this.bike.group.visible = bw > 0.01;
    if (bw > 0.01) {
      const steer = p.steer * (0.55 - 0.43 * clamp(p.speed / 12, 0, 1));
      const tip = act === 'bike' ? this.crashW * sm(0.05, 0.45, this.crashT) : 0;
      this.bike.pose(dt, p.pitch, p.roll, steer, P.phase, act === 'bike' ? p.speed : 0, sm(0, 1, bw), tip);
    }

    // ---- the figure: every activity with weight, blended
    const fig = this.me, rig = fig.rig, s = this.slotW, w = this.w;
    s.foot = w.foot; s.bike = w.bike; s.ski = w.ski; s.climb = w.climb; s.lift = w.lift;
    s.glideRun = w.glide * (1 - p.air); s.glideAir = w.glide * p.air;
    let total = 0, firstSlot = true;
    for (const k of SLOTS) total += s[k];
    for (const k of SLOTS) {
      const wt = s[k] / total;
      if (wt < 0.002) continue;
      rig.reset();
      if (k === 'foot') poseFoot(fig, p);
      else if (k === 'bike') poseBike(fig, this.bike, p);
      else if (k === 'ski') poseSki(fig, p);
      else if (k === 'glideRun') poseGlideRun(fig, p);
      else if (k === 'glideAir') (P.wing?.diving ? poseDive : poseGlideAir)(fig, p);
      else if (k === 'climb') poseClimb(fig, p, p.reach);
      else poseLift(fig, p);
      rig.save(this.buf);
      accumulate(this.out, this.buf, wt, firstSlot);
      firstSlot = false;
    }
    // ---- a crash: the tumble laid over whatever was happening (keeping the gear on), easing out as you get up
    if (P.crash > 0) { if (!this.crashing) { this.crashing = true; this.crashT = 0; } else this.crashT += dt; } else this.crashing = false;
    this.crashW += ((P.crash > 0 ? 1 : 0) - this.crashW) * e(P.crash > 0 ? 0.05 : 0.25);
    if (this.crashW > 0.002) {
      rig.reset();
      poseTumble(fig, this.crashT);
      rig.save(this.tmp);
      for (const i of GEAR) this.tmp[i * 8 + 7] = this.out[i * 8 + 7];
      accumulate(this.mix, this.out, 1 - this.crashW, true);
      accumulate(this.mix, this.tmp, this.crashW, false);
      rig.load(this.mix);
    } else rig.load(this.out);
    rig.update();

    this.updateSecond(P);
    this.updateWing(!!P.wing?.diving);
    this.updateLines();
    if (P.lift) {
      this.cars.show(p.car, p.carYaw, P.lift.open);
      const car = P.lift.car;
      if (car) g.worldToLocal(this.cars.group.position.set(...car));
      else this.cars.group.position.set(0,0,0);
    } else this.cars.show(null, 0);
    this.updateShadow(P, gy);
  }

  /** pole plants: the inside pole on each new turn; alternate poling while skating on the flat */
  private poles(P: AvatarPose, dt: number) {
    const p = this.p;
    this.plant[0] = Math.max(0, this.plant[0] - dt); this.plant[1] = Math.max(0, this.plant[1] - dt);
    const skating = P.activity === 'ski' && Math.abs(P.phase - this.lastPhase) > 1e-4 && p.speed < 6 && P.crouch < 0.6;
    this.lastPhase = P.phase;
    this.skate += ((skating ? 1 : 0) - this.skate) * (1 - Math.exp(-dt / 0.2));
    if (P.activity === 'ski' && Math.abs(p.steer) > 0.3 && Math.sign(p.steer) !== this.turn && p.speed > 1.5) {
      this.turn = Math.sign(p.steer);
      this.plant[this.turn > 0 ? 1 : 0] = 0.5;
    }
    if (Math.abs(p.steer) < 0.08) this.turn = 0;
    const arc = (t: number) => (t > 0 ? Math.sin(Math.PI * (1 - t / 0.5)) : 0);
    p.plantL = Math.max(arc(this.plant[0]), this.skate * (0.5 + 0.5 * Math.sin(P.phase)));
    p.plantR = Math.max(arc(this.plant[1]), this.skate * (0.5 + 0.5 * Math.sin(P.phase + Math.PI)));
  }

  /** the roped second, 6 m below on the ridge, climbing a beat behind and facing up toward the player */
  private updateSecond(P: AvatarPose) {
    const s = this.second, at = P.climb?.partner;
    const on = this.w.climb > 0.5 && !!at;
    s.group.visible = on;
    if (!on || !at) return;
    s.group.position.set(at[0], at[1], at[2]);
    const dx = P.pos[0] - at[0], dz = P.pos[2] - at[2];
    s.group.rotation.set(0, -(Math.hypot(dx, dz) > 0.5 ? yawOf([dx, 0, dz]) : P.yaw), 0);
    s.group.updateMatrixWorld();
    s.rig.reset();
    poseClimb(s, this.p, this.p.reach + 2.1);
    s.rig.update(); // poseClimb dresses last: settle the gear scales into the skinning matrices
  }

  private updateWing(diving: boolean) {
    const wg = this.wing, p = this.p, open = this.wingOpen;
    const on = !diving && (open > 0.02 || this.w.glide > 0.02);
    wg.pivot.visible = on;
    if (!on) return;
    const ws = this.ws;
    ws.open = open; ws.brakeL = p.brakeL; ws.brakeR = p.brakeR;
    wg.shape(ws);
    // above the harness; lying behind the pilot until it inflates; banking with the turn
    worldOf(this.me.bones[B.hips], 0, 0.25, 0, wg.pivot.position);
    wg.pivot.rotation.set((1 - open) * 1.72 - 0.06 * open - 0.06 * (p.brakeL + p.brakeR), 0, -p.bank * this.w.glide, 'XYZ');
    wg.pivot.updateMatrix();
  }

  /** wing lines in cascades to the risers, brake lines to the toggles, and the rope */
  private updateLines() {
    const L = this.lines, bones = this.me.bones, a = this.v, b = this.v2, c = this.v3, h = this.v4;
    L.begin();
    if (this.wing.pivot.visible) {
      const ws = this.ws, M = this.wing.pivot.matrix, q = this.wing.pivot.quaternion;
      const fade = Math.min(1, this.wingOpen * 3 + 0.3);
      for (const side of SIDES) {
        const at = (j: number) => (side < 0 ? j : NS_WING - 1 - j);
        // risers: from the carabiners up to where the lines meet
        worldOf(bones[B.hips], side * 0.19, 0.3, 0.03, a);
        const riser = this.riser.set(0, 0.5, 0).applyQuaternion(q).add(a);
        L.seg(a, riser, 0.95 * fade);
        for (const row of WING_ROWS) {
          // each row in two cascades, the outer spans and the inner ones
          for (const [lo, hi] of CASCADES) {
            c.set(0, 0, 0);
            for (let i = lo; i < hi; i++) c.add(wingPoint(at(WING_SPANS[i]), row, -1, ws, a).applyMatrix4(M));
            c.multiplyScalar(1 / (hi - lo)).lerp(riser, 0.55);
            for (let i = lo; i < hi; i++) L.seg(wingPoint(at(WING_SPANS[i]), row, -1, ws, a).applyMatrix4(M), c, 0.55 * fade);
            L.seg(c, riser, 0.65 * fade);
          }
        }
        // brake lines from the trailing edge to the toggle in the hand (to the riser once it is let go)
        if (this.w.glide > 0.5) worldOf(bones[side < 0 ? B.togL : B.togR], 0, -0.03, 0, h); else h.copy(riser);
        c.set(0, 0, 0);
        for (const j of BRAKE_SPANS) c.add(wingPoint(at(j), 1, 0, ws, a).applyMatrix4(M));
        c.multiplyScalar(1 / BRAKE_SPANS.length).lerp(h, 0.5);
        for (const j of BRAKE_SPANS) L.seg(wingPoint(at(j), 1, 0, ws, a).applyMatrix4(M), c, 0.4 * fade);
        L.seg(c, h, 0.5 * fade);
      }
    }
    if (this.second.group.visible) {
      // the rope: belay loop to belay loop, sagging between
      worldOf(bones[B.hips], 0, -0.06, -0.14, a);
      worldOf(this.second.bones[B.hips], 0, -0.06, -0.14, b).applyMatrix4(this.second.group.matrixWorld);
      b.applyMatrix4(this.m.copy(this.me.group.matrixWorld).invert());
      const n = 14, sag = 0.25 + 0.04 * a.distanceTo(b);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        c.lerpVectors(a, b, t0); c.y -= sag * 4 * t0 * (1 - t0);
        h.lerpVectors(a, b, t1); h.y -= sag * 4 * t1 * (1 - t1);
        L.seg(c, h, 0.85);
      }
    }
    L.end();
  }

  private updateShadow(P: AvatarPose, gy: number) {
    const sh = this.shadow, h = Math.max(0, P.pos[1] - gy);
    let rx = 0, rz = 0;
    for (const a of ACTS) { rx += SHADOW[a][0] * this.w[a]; rz += SHADOW[a][1] * this.w[a]; }
    const k = 0.48 * (1 - sm(0.2, this.w.glide > 0.5 ? 22 : 7, h)) * (1 - this.w.lift) * (1 - this.w.climb * 0.4);
    sh.k.value = k;
    sh.mesh.visible = k > 0.02;
    if (!sh.mesh.visible) return;
    const grow = 1 + h * 0.06;
    // The shadow lives in the world. Only travel yaw and the slope orient
    // it, even when a cork or flip rotates the rider around the hips.
    const c = worldOf(this.me.bones[B.hips], 0, 0, 0, this.v).multiplyScalar(this.crashW);
    c.applyAxisAngle(UP, -P.yaw);
    const x = P.pos[0] + c.x, z = P.pos[2] + c.z;
    const floor = this.crashW && this.opts.ground ? this.opts.ground.groundAt(x,z) : gy;
    sh.mesh.position.set(x, floor + .04, z);
    sh.mesh.quaternion.setFromAxisAngle(UP, -P.yaw).multiply(this.p.qG);
    sh.mesh.scale.set(rx * grow, 1, rz * grow);
  }

  resetCrash() {
    this.crashing = false;
    this.crashT = this.crashW = 0;
  }

  setGround(ground: Ground) { this.opts.ground = ground; }

  dispose() {
    this.me.dispose(); this.second.dispose(); this.bike.dispose(); this.wing.dispose();
    this.lines.dispose(); this.cars.dispose(); this.shadow.dispose();
  }
}

/** the wing's line cascades: index ranges into WING_SPANS (outer two, inner three) */
const SIDES = [-1, 1];
const CASCADES: [number, number][] = [[0, 2], [2, WING_SPANS.length]];

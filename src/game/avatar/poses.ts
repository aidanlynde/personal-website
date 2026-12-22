// Procedural poses, one per activity, written straight onto a figure's rig. The Avatar blends their results when
// the activity changes and smooths the terms they read, so these functions stay simple: no clips, no state.
//
// Rig conventions: x right, y up, -z forward (the player's heading). Limbs hang along -y, so +x rotation swings a
// limb forward; the spine and head point up, so +x tilts them back (lean forward is -x).
import type { AvatarPose } from '../types';
import * as THREE from 'three';
import { aim, ANKLE, ARM_F, ARM_U, B, GEAR, HIP_Y, ik2, LEG, rot, setWorldQuat, worldOf, type Figure } from './figure';
import { BK, GRIP, type Bike, type CarKind, SEAT } from './gear';

export type Params = {
  time: number; grab?: AvatarPose['grab']; grabWeight: number;
  speed: number; phase: number; spread: number; tweak: number; crouch: number; steer: number; brake: number; air: number;
  pitch: number; roll: number;
  /** the ground's normal in the player's frame, and the rotation that lays a foot (or ski) flat on it */
  n: THREE.Vector3; qG: THREE.Quaternion;
  /** paraglider: wing bank, brake toggles, height above the ground */
  bank: number; brakeL: number; brakeR: number; agl: number;
  /** climbing: the hand-over-hand cycle, radians */
  reach: number;
  /** lift car and its heading relative to the player's */
  car: CarKind; carYaw: number;
  /** pole plants 0..1 (the hand reaches forward and the tip goes in) */
  plantL: number; plantR: number;
  winter: boolean;
};

const TAU = Math.PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x: number) => x - Math.floor(x);

const T = new THREE.Vector3(), G = new THREE.Vector3(), PL = new THREE.Vector3(), U = new THREE.Vector3();
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), SB = new THREE.Quaternion(), E = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);
const feet = [[0, 0, 0, 0], [0, 0, 0, 0]];

// gear sets as bit masks over bone indices (no arrays built per frame)
const bit = (...ids: number[]) => ids.reduce((m, i) => m | (1 << i), 0);
const CAP = bit(B.cap), HELMET = bit(B.helmet), GOGGLES = bit(B.goggles), PACK = bit(B.pack), POLES = bit(B.poleL, B.poleR);
const SKIS = bit(B.skiL, B.skiR), TOGGLES = bit(B.togL, B.togR), POD = bit(B.pod), HARNESS = bit(B.harn);
const hat = (p: Params) => (p.winter ? HELMET | GOGGLES : CAP);
const helmet = (p: Params) => (p.winter ? HELMET | GOGGLES : HELMET);

/** Show only the gear in `mask` (the rest collapses to nothing). */
export function dress(f: Figure, mask: number) {
  for (const i of GEAR) f.bones[i].scale.setScalar((mask >> i) & 1 ? 1 : 1e-4);
}
/** a scratch copy of the params for poses that reuse another with a few terms changed */
const PX = {} as Params;
const variant = (p: Params) => Object.assign(PX, p);
const groundY = (p: Params, x: number, z: number) => -(p.n.x * x + p.n.z * z) / Math.max(0.2, p.n.y);
/** a point in the root bone's frame -> rig space */
const fromRoot = (f: Figure, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyMatrix4(f.bones[B.root].matrixWorld);

function legIK(f: Figure, side: number, target: THREE.Vector3, pole: THREE.Vector3) {
  ik2(f.bones[side < 0 ? B.thL : B.thR], f.bones[side < 0 ? B.shL : B.shR], LEG, LEG, target, pole, 1);
}
function armIK(f: Figure, side: number, target: THREE.Vector3, pole: THREE.Vector3, reach = ARM_F + 0.05) {
  ik2(f.bones[side < 0 ? B.uaL : B.uaR], f.bones[side < 0 ? B.faL : B.faR], ARM_U, reach, target, pole, -1);
}
/** a foot's world rotation: on the ground plane, toes turned by yaw, pitched (toe up +) */
function footOn(f: Figure, side: number, base: THREE.Quaternion, yaw: number, pitch: number, roll = 0) {
  Q.copy(base).multiply(Q2.setFromEuler(E.set(pitch, yaw, roll, 'YXZ')));
  setWorldQuat(f.bones[side < 0 ? B.ftL : B.ftR], Q);
}

// ---------------------------------------------------------------- on foot: idle, walk, run, hop

/** Idle breathing and weight shift, walk and run cycles (phase advances 2 pi per 1.6 m walking, 2.6 m running). */
export function poseFoot(f: Figure, p: Params, root?: { x: number; y: number; z: number; yaw: number }) {
  const b = f.bones, v = p.speed, t = p.time, a = p.air, c = p.crouch;
  const run = sm(2.6, 5.2, v), move = sm(0.1, 0.7, v);
  const L = lerp(1.6, 2.6, clamp((v - 2) / 4, 0, 1)), duty = lerp(0.6, 0.36, run), step = L * duty;
  const ph = p.phase / TAU;
  let zl = 0, zr = 0;
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, tt = fract(ph + (i ? 0.5 : 0));
    let z: number, y: number, fp: number;
    if (tt < duty) {
      const u = tt / duty;
      z = -step / 2 + u * step; y = 0;
      fp = u > 0.7 ? -((u - 0.7) / 0.3) * 0.55 : u < 0.12 ? ((0.12 - u) / 0.12) * 0.22 : 0;
    } else {
      // walking the foot skims through; running the heel kicks up behind first, then the knee drives it forward
      const u = (tt - duty) / (1 - duty);
      z = step / 2 - step * lerp(0.5 - 0.5 * Math.cos(Math.PI * u), sm(0.12, 0.95, u), run);
      y = lerp(0.09, 0.4, run) * Math.sin(Math.PI * Math.pow(u, lerp(0.8, 0.55, run)));
      fp = lerp(-0.55, 0.2, sm(0, 0.6, u)) - 0.4 * run * Math.sin(Math.PI * u);
    }
    if (i) zr = z; else zl = z;
    // stopping: feet come back under the body, one a little ahead, toes turned out
    let fx = s * lerp(0.12, lerp(0.105, 0.075, run), move), fz = lerp(s < 0 ? -0.05 : 0.06, z, move), fy = y * move;
    fp *= move;
    fz = lerp(fz, s * 0.05, a * 0.7); fy += a * (0.3 - 0.05 * s);
    if (c > 0.01) fx *= 1 + c * 0.6;
    const yg = groundY(p, fx, fz);
    feet[i][0] = fx; feet[i][1] = yg + fy + Math.max(0, -fp) * 0.11; feet[i][2] = fz; feet[i][3] = fp;
  }
  const bob = move * (lerp(0.022, -0.03, run) * Math.cos(TAU * 2 * (ph - duty / 2)));
  const low = Math.min(0, groundY(p, feet[0][0], feet[0][2]), groundY(p, feet[1][0], feet[1][2]));
  const hipY = HIP_Y - 0.025 - 0.04 * run * move + bob - c * 0.34 + low * 0.9 - a * 0.04;
  const sway = (1 - move) * 0.028 * Math.sin(t * 0.55);
  const lean = lerp(0.04, 0.3, run) * move - p.pitch * 0.9 + c * 0.5 + a * 0.15;
  const hy = (zl - zr) * 0.28 * move;

  if (root) { b[B.root].position.set(root.x, root.y, root.z); rot(b[B.root], 0, -root.yaw, -p.roll * 0.8); }
  else rot(b[B.root], 0, 0, -p.roll * 0.8);
  b[B.hips].position.set(sway, hipY, 0);
  rot(b[B.hips], -lean * 0.3, hy, -sway * 1.2);
  const breath = 0.018 * Math.sin(t * 1.7);
  rot(b[B.spine], -lean * 0.35, -hy * 0.5);
  rot(b[B.chest], -lean * 0.35 + breath, -hy * 0.9);
  rot(b[B.neck], lean * 0.35 - breath, 0.05 * Math.sin(t * 0.31) * (1 - move));
  rot(b[B.head], lean * 0.3);
  // arms swing against the legs; elbows bend as you run; up and out for balance in the air or a crouch
  const swing = clamp((zl - zr) / Math.max(step, 0.3), -1, 1), A = lerp(0.32, 0.8, run) * move;
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, ax = s * -A * swing + 0.03 * Math.sin(t * 1.1 + i) * (1 - move) + a * 0.8 + c * 0.35;
    rot(b[i ? B.uaR : B.uaL], ax, 0, s * (0.09 + 0.05 * run + 0.45 * a + 0.3 * c));
    rot(b[i ? B.faR : B.faL], lerp(0.15, 1.45, run * move) + Math.max(0, ax) * 0.35 + a * 0.5);
  }
  f.rig.update();
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    fromRoot(f, feet[i][0], feet[i][1] + ANKLE, feet[i][2], T);
    legIK(f, s, T, PL.set(s * 0.15, 0, -1));
    footOn(f, s, p.qG, -s * 0.12 * (1 - move) - (root ? root.yaw : 0), feet[i][3]);
  }
  dress(f, hat(p) | PACK);
}

// ---------------------------------------------------------------- mountain bike

/** Seated pedalling, standing on the pedals (crouch), braking with the weight back, leaning with the bike. */
export function poseBike(f: Figure, bike: Bike, p: Params) {
  const b = f.bones, k = bike.bones;
  const stand = Math.max(sm(0.25, 0.55, p.crouch), p.air * 0.8), low = sm(0.55, 1, p.crouch), br = p.brake;
  rot(b[B.root], p.pitch, 0, -p.roll * 0.92);
  b[B.hips].position.set(0, lerp(1.1, 1.24 - 0.16 * low - 0.04 * br, stand), lerp(0.16, 0.26 + 0.12 * br, stand));
  rot(b[B.hips], -lerp(0.42, 0.55, stand) - 0.15 * low + 0.1 * br, -p.steer * 0.05);
  rot(b[B.spine], -(0.2 + 0.12 * low - 0.08 * br));
  rot(b[B.chest], -(0.18 + 0.1 * low - 0.06 * br), p.steer * 0.1);
  rot(b[B.neck], 0.42 + 0.15 * low);
  rot(b[B.head], 0.32 + 0.15 * low);
  f.rig.update();
  Q.copy(b[B.root].quaternion);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    worldOf(k[i ? BK.pedalR : BK.pedalL], s * 0.01, 0.075, 0.04, T);
    legIK(f, s, T, PL.set(s * 0.25, 0.2, -1).applyQuaternion(Q));
    Q2.setFromEuler(E.set(-0.12 + 0.18 * Math.sin(p.phase + (i ? 0 : Math.PI)), 0, 0));
    setWorldQuat(b[i ? B.ftR : B.ftL], Q2.premultiply(Q));
  }
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    worldOf(k[BK.fork], s * GRIP.x, GRIP.y + 0.01, GRIP.z, T);
    if (p.grab === 'Seat grab' && i) {
      worldOf(k[BK.root], .08, 1.04, .17, U);
      T.lerp(U, p.grabWeight);
    } else if (p.grab === 'Tire grab' && !i) {
      worldOf(k[BK.fork], -.07, GRIP.y - .34, GRIP.z - .17, U);
      T.lerp(U, p.grabWeight);
    }
    if (p.spread) { fromRoot(f, s*.85, 1.25, -.1, U); T.lerp(U, p.spread); }
    armIK(f, s, T, PL.set(s * 0.9, -0.15, 0.5).applyQuaternion(Q));
  }
  dress(f, helmet(p) | PACK);
}

// ---------------------------------------------------------------- skis

/** Athletic stance; angulation into the turn, edges with roll; tuck with crouch; skid stance; pole plants. */
export function poseSki(f: Figure, p: Params) {
  const b = f.bones, br = p.brake, a = p.air, roll = p.roll, steer = p.steer;
  // Keep the hips above the boots, even with Shift or T held through takeoff.
  const crouch = lerp(p.crouch, .28, p.grabWeight);
  const tuck = sm(.6, 1, crouch);
  const grab = p.grabWeight, cross = p.grab === 'Mute' ? grab : 0;
  const tail = p.grab === 'Tail grab' ? grab : 0;
  const reach = tail ? -tail : grab;
  // the skis lie on the snow; in the air they follow the player's pitch
  Q.setFromEuler(E.set(p.pitch*(1-grab), 0, 0));
  SB.copy(p.qG).slerp(Q, a);
  const edge = clamp(roll * 1.05, -1.05, 1.05) - br * 0.35 * Math.sign(steer || 1);
  // the body inclines into the turn over the skis; the legs angulate under it
  rot(b[B.root], 0, 0, -roll * 0.6);
  const flex = 0.06 + 0.46 * crouch + .1*a*(1-grab) + .05*br;
  const hipY = HIP_Y - flex;
  b[B.hips].position.set(0, hipY, 0.04 + 0.1 * tuck);
  rot(b[B.hips], -(0.22 + 0.6 * tuck + .19*grab), -steer * 0.12, roll * 0.15 + .24*reach);
  rot(b[B.spine], -(0.1 + 0.32 * tuck + .16*grab), .19*reach, roll * 0.22 + .32*reach);
  rot(b[B.chest], -(0.08 + 0.3 * tuck), steer * 0.14 - br * 0.45 * Math.sign(steer || 1), roll * 0.22);
  rot(b[B.neck], 0.15 + 0.5 * tuck + .22*grab, 0, -.25*reach);
  rot(b[B.head], 0.12 + 0.35 * tuck);
  f.rig.update();
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    const px = s * (0.12 + .46*p.spread - 0.025 * tuck + 0.04 * br), pz = -0.1 * Math.max(0, steer * s) * (1 - tuck);
    Q.copy(SB).multiply(Q2.setFromEuler(E.set(.54*cross - .4*tail, s*(.67*cross - .48*p.spread), -edge, 'YXZ')));
    // Stagger the bases vertically so the tips clear each other in a mute.
    const grabbingSki = i === (cross || tail ? 1 : 0);
    const lift = grabbingSki ? .25*grab - .13*cross : -.13*grab;
    const forward = grabbingSki ? .18*grab + .23*tail : -.13*grab;
    T.set(px + s*.12*grab, a*.24 + lift, pz - forward).applyQuaternion(SB);
    // SB already rotates the foot offset onto the slope. Applying the
    // ground height twice buries the downhill ski when traversing.
    U.set(0, 1, 0).applyQuaternion(Q);
    T.addScaledVector(U, ANKLE + 0.044);
    legIK(f, s, T, PL.set(s * 0.25, 0.1, -1));
    setWorldQuat(b[i ? B.ftR : B.ftL], Q);
  }
  // Reach for an actual point on the ski after solving the legs.
  if (grab) f.rig.update();
  // arms forward and out, poles trailing; the pole on the inside of a new turn plants by the ski tip
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, pl = i ? p.plantR : p.plantL;
    const hx = lerp(s * 0.34, s * 0.15, tuck), hy = lerp(hipY + 0.1, hipY + 0.16, tuck) - 0.1 * pl;
    const hz = lerp(-0.36, -0.5, tuck) - 0.12 * pl;
    fromRoot(f, hx + s*.5*p.spread, hy + .45*p.spread, hz, T);
    if (grab) {
      if (i === (tail ? 1 : 0)) {
        worldOf(b[cross || tail ? B.ftR : B.ftL], 0, -ANKLE, tail ? .46 : cross ? -.63 : -.22, U);
      } else fromRoot(f, s*.83, hipY+.45, .12, U);
      T.lerp(U, grab);
    }
    armIK(f, s, T, PL.set(s * 0.8, -0.5, 0.4));
    const tip = G.set(lerp(lerp(s * 0.44, s * 0.4, pl), s * 0.18, tuck), 0, lerp(lerp(0.4, -0.62, pl), 1.05, tuck));
    tip.y = lerp(groundY(p, tip.x, tip.z) + 0.05, hipY + 0.12, tuck);
    worldOf(b[i ? B.poleR : B.poleL], 0, 0, 0, U);
    aim(b[i ? B.poleR : B.poleL], tip.sub(U));
  }
  dress(f, helmet(p) | POLES | SKIS | PACK);
}

// ---------------------------------------------------------------- paraglider

/** The launch run: running down the slope, hands up holding the risers while the wing comes up overhead. */
export function poseGlideRun(f: Figure, p: Params) {
  const q = variant(p); q.air = 0; q.crouch = Math.max(p.crouch, 0.12);
  poseFoot(f, q);
  const b = f.bones;
  rot(b[B.chest], -0.25, 0); rot(b[B.neck], 0.35); f.rig.update();
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    fromRoot(f, s * 0.36, HIP_Y + 0.5, 0.12, T);
    armIK(f, s, T, PL.set(s, -0.6, 0.2));
  }
  dress(f, helmet(p) | POD | TOGGLES);
}

// Belly to earth, shoulders and knees steering into the bank.
export function poseDive(f: Figure, p: Params) {
  const b = f.bones;
  Q.setFromEuler(E.set(-1.42, 0, -p.bank * .58, 'ZXY'));
  b[B.root].quaternion.copy(Q);
  b[B.root].position.set(0, 1, 0).sub(T.set(0, HIP_Y, 0).applyQuaternion(Q));
  b[B.hips].position.set(0, HIP_Y, 0);
  rot(b[B.spine], .14);
  rot(b[B.chest], .11, -p.bank * .18);
  rot(b[B.neck], .34, -.3 * p.bank);
  rot(b[B.head], .16);
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    rot(b[i ? B.thR : B.thL], -.17, 0, side * .34);
    rot(b[i ? B.shR : B.shL], -.6 + side * p.bank * .21);
  }
  f.rig.update();
  for (const side of [-1, 1]) {
    fromRoot(f, side * .72, HIP_Y + .65 - side * p.bank * .2, -.08, T);
    armIK(f, side, T, PL.set(side, -.4, .5), ARM_F);
  }
  dress(f, helmet(p) | PACK);
}

/** Flying: seated in the harness, swinging with the bank, hands on the toggles; legs come down to land. */
export function poseGlideAir(f: Figure, p: Params) {
  const b = f.bones, s = sm(1.2, 4, p.agl), hip = lerp(HIP_Y, 0.74, s);
  // the pilot swings about the harness (pos is the lowest point under the pilot, as on the ground)
  Q.setFromEuler(E.set(p.pitch * 0.6, 0, -p.roll));
  b[B.root].quaternion.copy(Q);
  b[B.root].position.set(0, hip, 0).sub(T.set(0, hip, 0).applyQuaternion(Q));
  b[B.hips].position.set(p.bank * 0.05, hip, 0);
  rot(b[B.hips], 0.26 * s, 0, -p.roll * 0.25);
  rot(b[B.spine], -0.12 * s);
  rot(b[B.chest], -0.1 * s, 0, p.roll * 0.15);
  rot(b[B.neck], 0.06, -p.bank * 0.45);
  rot(b[B.head], 0.04);
  for (let i = 0; i < 2; i++) {
    const sd = i ? 1 : -1;
    rot(b[i ? B.thR : B.thL], lerp(0.22, 1.12, s) + 0.04 * Math.sin(p.time * 1.3 + i), 0, sd * 0.06);
    rot(b[i ? B.shR : B.shL], -lerp(0.3, 1.0, s));
    rot(b[i ? B.ftR : B.ftL], lerp(0.1, -0.25, s));
  }
  f.rig.update();
  for (let i = 0; i < 2; i++) {
    const sd = i ? 1 : -1, k = i ? p.brakeR : p.brakeL;
    fromRoot(f, lerp(sd * 0.33, sd * 0.27, k), hip + lerp(0.62, 0.04, k), lerp(0.05, -0.15, k), T);
    armIK(f, sd, T, PL.set(sd, -0.3, 0.25), ARM_F + 0.06);
  }
  dress(f, helmet(p) | POD | TOGGLES);
}

// ---------------------------------------------------------------- climbing

/** Hand over hand up the ridge (reach is the cycle), feet stepping between, the body leaning into the rock. */
export function poseClimb(f: Figure, p: Params, cyc: number) {
  const b = f.bones, sl = clamp(p.pitch, 0.15, 1.25), k = (sl - 0.15) / 1.1;
  const Fy = Math.sin(sl), Fz = -Math.cos(sl), Ny = Math.cos(sl), Nz = Math.sin(sl);
  const pt = (along: number, off: number, x: number, o: THREE.Vector3) => o.set(x, Fy * along + Ny * off, Fz * along + Nz * off);
  const lean = lerp(0.35, 1.0, k);
  pt(lerp(0.32, 0.55, k) + 0.04 * Math.sin(cyc * 2), lerp(0.86, 0.5, k), 0.03 * Math.sin(cyc), b[B.hips].position);
  rot(b[B.hips], -lean * 0.4, 0.08 * Math.sin(cyc));
  rot(b[B.spine], -lean * 0.3);
  rot(b[B.chest], -lean * 0.3, -0.14 * Math.sin(cyc));
  rot(b[B.neck], lean * 0.5 + 0.12);
  rot(b[B.head], lean * 0.3);
  f.rig.update();
  const limb = (ph: number, lo: number, hi: number, lift: number) => {
    const t = fract(ph / TAU);
    if (t < 0.5) return [hi - (hi - lo) * (t / 0.5), 0];
    const u = (t - 0.5) / 0.5;
    return [lo + (hi - lo) * (0.5 - 0.5 * Math.cos(Math.PI * u)), lift * Math.sin(Math.PI * u)];
  };
  Q.setFromUnitVectors(UP, T.set(0, Ny, Nz));
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1;
    const [ha, ho] = limb(cyc + (i ? Math.PI : 0), 0.95, lerp(1.45, 1.3, k), 0.16);
    pt(ha, 0.1 + ho, s * 0.27, T);
    armIK(f, s, T, PL.set(s * 0.7, -0.6, 0.3));
    const [fa, fo] = limb(cyc + (i ? Math.PI * 1.5 : Math.PI * 0.5), -0.08, 0.32, 0.12);
    pt(fa, ANKLE + 0.03 + fo, s * 0.15, T);
    legIK(f, s, T, PL.set(s * 0.45, 0.2, -1));
    setWorldQuat(b[i ? B.ftR : B.ftL], Q);
  }
  dress(f, HELMET | HARNESS | PACK);
}

// ---------------------------------------------------------------- lifts

const ROOT = { x: 0, y: 0, z: 0, yaw: 0 };

/** Seated in a gondola or on a chair, standing in a cable car or train, leaning back on a T-bar. */
export function poseLift(f: Figure, p: Params) {
  const b = f.bones, seat = SEAT[p.car], cy = Math.cos(p.carYaw), sy = Math.sin(p.carYaw), t = p.time;
  // the seat in the car's frame, turned with the car (-z is the car's direction of travel)
  const rx = seat.at[0] * cy - seat.at[2] * sy, rz = seat.at[0] * sy + seat.at[2] * cy;
  const skis = p.winter && (p.car === 'chair' || p.car === 'tbar');
  if (seat.seated) {
    b[B.root].position.set(rx, seat.at[1], rz);
    rot(b[B.root], 0, -p.carYaw, 0);
    b[B.hips].position.set(0, 0.1, 0.02);
    rot(b[B.hips], 0.14);
    rot(b[B.spine], -0.06); rot(b[B.chest], -0.06);
    rot(b[B.neck], 0.04, 0.55 * Math.sin(t * 0.23) * Math.sin(t * 0.07));
    rot(b[B.head], -0.04 + 0.08 * Math.sin(t * 0.4));
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      rot(b[i ? B.thR : B.thL], 1.42, 0, s * 0.05);
      rot(b[i ? B.shR : B.shL], -(p.car === 'chair' ? 1.0 : 1.38) + 0.06 * Math.sin(t * 0.9 + i * 2));
      rot(b[i ? B.ftR : B.ftL], skis ? 0.2 : 0.1);
    }
    f.rig.update();
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      if (p.car === 'chair') fromRoot(f, s * 0.24, 0.58, -0.33, T); else fromRoot(f, s * 0.14, 0.2, -0.38, T);
      armIK(f, s, T, PL.set(s * 0.8, -0.4, 0.4));
    }
  } else if (p.car === 'tbar') {
    b[B.root].position.set(rx, 0, rz);
    rot(b[B.root], 0, -p.carYaw, 0);
    b[B.hips].position.set(0, HIP_Y - 0.08, 0.06);
    rot(b[B.hips], 0.08); rot(b[B.spine], -0.05); rot(b[B.chest], -0.04);
    rot(b[B.neck], 0, 0.3 * Math.sin(t * 0.2)); rot(b[B.head], 0);
    f.rig.update();
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      fromRoot(f, s * 0.12, groundY(p, s * 0.12, -0.02) + ANKLE + (skis ? 0.024 : 0), -0.02, T);
      legIK(f, s, T, PL.set(s * 0.2, 0, -1));
      footOn(f, s, p.qG, -p.carYaw, 0);
    }
    fromRoot(f, 0.27, 1.28, 0.2, T); armIK(f, 1, T, PL.set(0.8, -0.3, 0.3));
    fromRoot(f, -0.3, 0.86, -0.1, T); armIK(f, -1, T, PL.set(-0.8, -0.4, 0.4));
  } else {
    const q = variant(p); q.speed = 0; q.air = 0; q.crouch = 0; q.roll = 0; q.pitch = 0;
    ROOT.x = rx; ROOT.z = rz; ROOT.yaw = p.carYaw;
    poseFoot(f, q, ROOT);
    fromRoot(f, 0.2, 1.95, -0.02, T); armIK(f, 1, T, PL.set(1, -0.2, 0.2));
  }
  dress(f, hat(p) | PACK | (skis ? SKIS : 0));
}

// ---------------------------------------------------------------- crash

/** A comic tumble: a forward roll and a half with flailing limbs, then flat on your back, a little dizzy. */
export function poseTumble(f: Figure, tc: number) {
  const b = f.bones, fly = clamp(tc / 0.75, 0, 1), e = fly * fly * (3 - 2 * fly), lie = sm(0.6, 0.95, tc), wob = 1 - lie;
  Q.setFromEuler(E.set(-1.5 * Math.PI * e, 0, 0.25 * Math.sin(tc * 3) * wob));
  // turn about the waist, which flies on an arc and comes to rest just off the ground
  G.set(0, lerp(0.55 + 0.8 * Math.sin(Math.PI * fly) * (1 - 0.4 * fly), 0.15, lie), -1.3 * e);
  b[B.root].quaternion.copy(Q);
  b[B.root].position.copy(G).sub(T.set(0, HIP_Y, 0).applyQuaternion(Q));
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, w = tc * 20 + i * 1.7;
    rot(b[i ? B.uaR : B.uaL], (2.4 + 0.5 * Math.sin(w)) * wob + 0.25 * lie, 0, s * (0.55 + 0.8 * lie + 0.3 * Math.sin(w * 0.8) * wob));
    rot(b[i ? B.faR : B.faL], 0.5 + 0.4 * Math.sin(w * 1.2) * wob);
    rot(b[i ? B.thR : B.thL], (0.9 + 0.6 * Math.sin(w + Math.PI * i)) * wob + 0.12 * lie, 0, s * 0.35 * lie);
    rot(b[i ? B.shR : B.shL], -(0.9 + 0.5 * Math.sin(w * 0.9 + 1)) * wob - 0.1);
  }
  rot(b[B.neck], 0.2 * wob, 0.4 * Math.sin(tc * 5) * lie);
  f.rig.update();
}

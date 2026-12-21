// Third-person chase camera for Explore mode. Critically damped springs (fast horizontal follow, softer height changes), a
// per-activity arm, aim led by ~0.4 s of velocity, FOV widening with speed, an arm that never enters the ground
// (lifted first, then pulled in at once and eased back slowly), drag / right-stick orbit that recentres after ~2 s
// idle and side views for the climb and the lifts.
import type { Activity, CamView, Ground, InputState, PlayerState, Vec3 } from './types';
import { forward, rightOf, yawOf } from './types';

const DEG = Math.PI / 180;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** A critically damped spring: x chases the target without overshoot; `half` is the time to close half the gap. */
class Spring {
  v = 0;
  constructor(public x = 0) {}
  to(target: number, half: number, dt: number) {
    const w = 1.678 / Math.max(1e-3, half), y = this.x - target, j = this.v + y * w, e = Math.exp(-w * dt);
    this.x = target + (y + j * dt) * e;
    this.v = (this.v - j * w * dt) * e;
    return this.x;
  }
  /** for angles: chase the nearest turn of the target */
  toAngle(target: number, half: number, dt: number) { return this.to(this.x + wrap(target - this.x), half, dt); }
  set(x: number) { this.x = x; this.v = 0; }
}

/** arm per activity: metres back, camera height and aim height above the contact point, and the speed for full FOV */
const ARMS: Record<Activity, { back: number; up: number; aim: number; top: number }> = {
  foot: { back: 5, up: 2, aim: 1.4, top: 7 },
  bike: { back: 5.8, up: 3.15, aim: 1.45, top: 17 },
  ski: { back: 6.4, up: 3.55, aim: 1.5, top: 22 },
  glide: { back: 12, up: 5.6, aim: 3.4, top: 40 },
  climb: { back: 10, up: 3, aim: 1.2, top: Infinity },
  lift: { back: 26, up: 4, aim: 0, top: Infinity },
};

/** the arm hangs from a pivot on the rider; the view looks at the pivot plus a lead (the rider ~0.4 s ahead) */
type Want = { yaw: number; pitch: number; dist: number; pivot: Vec3; lead: Vec3; fov: number; roll: number; yawHalf: number; near: number };

export class ChaseCamera {
  /** the view's heading: walking is relative to it */
  yaw = 0;
  private yawS = new Spring();
  private pitchS = new Spring(0.12);
  private aimS = [new Spring(), new Spring(), new Spring()];
  private leadS = [new Spring(), new Spring(), new Spring()];
  private fovS = new Spring(55 * DEG);
  private rollS = new Spring();
  private liftS = new Spring();
  private dist = 5;
  private orbitYaw = 0;
  private orbitPitch = 0;
  private idle = 99;
  /** climb / lift: which side of the line the camera keeps to (+1 right of travel) */
  private side = 0;
  private sideFor: Activity | null = null;
  /** the climb's heading, smoothed over the route's zigzags so the side view does not swing at each one */
  private route = new Spring();
  private spawns = -1;


  /** Jump straight to the resting view behind the player (spawn, quick travel, respawn): a good first frame. */
  snap(p: PlayerState, ground: Ground) {
    this.orbitYaw = 0; this.orbitPitch = 0; this.idle = 99; this.side = 0;
    this.route.set(p.yaw);
    const d = this.want(p, ground, true);
    this.yawS.set(d.yaw); this.pitchS.set(d.pitch); this.fovS.set(d.fov); this.rollS.set(d.roll);
    this.aimS.forEach((s, i) => s.set(d.pivot[i]));
    this.leadS.forEach((s, i) => s.set(d.lead[i]));
    const lift = this.liftFor(d.pivot, d.yaw, d.pitch, d.dist, ground);
    this.liftS.set(lift);
    this.dist = this.clear(d.pivot, d.yaw, d.pitch + lift, d.dist, ground);
    this.spawns = p.spawns ?? 0;
    this.yaw = d.yaw;
  }

  update(dt: number, p: PlayerState, input: InputState, ground: Ground): CamView {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    // teleported (respawn, quick travel): cut rather than fly across the map
    if ((p.spawns ?? 0) !== this.spawns) this.snap(p, ground);

    // orbit from drag or the right stick; recentre after ~2 s without it (slowly while standing still)
    if (input.look[0] || input.look[1]) {
      this.orbitYaw = wrap(this.orbitYaw + input.look[0]);
      this.orbitPitch = clamp(this.orbitPitch + input.look[1], -0.35, 0.9);
      this.idle = 0;
    } else this.idle += dt;
    if (this.idle > 2) { const k = Math.exp(-dt * (p.speed > 1 ? 1.8 : 0.5)); this.orbitYaw *= k; this.orbitPitch *= k; }

    if (p.activity === 'climb') this.route.toAngle(p.yaw, 1.5, dt); else this.route.set(p.yaw);
    const d = this.want(p, ground, false);
    // Track the cable directly. At 5x speed velocity prediction overshoots by tens of metres.
    const aim: Vec3 = p.activity === 'lift' ? d.pivot : [this.aimS[0].to(d.pivot[0], 0.048, dt), this.aimS[1].to(d.pivot[1], 0.1, dt), this.aimS[2].to(d.pivot[2], 0.048, dt)];
    if (p.activity === 'lift') this.aimS.forEach((s,i) => s.set(aim[i]));
    const lead = [this.leadS[0].to(d.lead[0], 0.095, dt), this.leadS[1].to(d.lead[1], 0.2, dt), this.leadS[2].to(d.lead[2], 0.095, dt)];
    const yaw = this.yawS.toAngle(d.yaw, d.yawHalf, dt) + this.orbitYaw;
    const base = this.pitchS.to(d.pitch, 0.16, dt) + this.orbitPitch;
    // terrain: lift the arm over a slope behind the rider (quickly), let it down slowly, then pull in what is left
    const lift = this.liftFor(aim, yaw, base, d.dist, ground);
    const pitch = clamp(base + this.liftS.to(lift, lift > this.liftS.x ? 0.12 : 0.8, dt), -0.45, 1.35);
    const free = this.clear(aim, yaw, pitch, d.dist, ground);
    this.dist = free < this.dist ? free : this.dist + (free - this.dist) * (1 - Math.exp(-dt * 1.5));
    const cp = Math.cos(pitch);
    const pos: Vec3 = [aim[0] - Math.sin(yaw) * cp * this.dist, aim[1] + Math.sin(pitch) * this.dist, aim[2] + Math.cos(yaw) * cp * this.dist];
    pos[1] = Math.max(pos[1], ground.groundAt(pos[0], pos[2]) + 0.6);

    // On a cross-slope the ground can push the camera up and in. Shorten
    // the look-ahead as the arm retracts so the skis stay in frame.
    const reach = p.activity === 'ski' ? clamp(this.dist/d.dist, .2, 1) * .85 : 1;
    const dir = norm([aim[0] + lead[0]*reach - pos[0], aim[1] + lead[1]*reach - pos[1], aim[2] + lead[2]*reach - pos[2]]);
    const right = norm([-dir[2], 0, dir[0]]);
    const up0: Vec3 = [right[1] * dir[2] - right[2] * dir[1], right[2] * dir[0] - right[0] * dir[2], right[0] * dir[1] - right[1] * dir[0]];
    const roll = this.rollS.to(d.roll, 0.3, dt), cr = Math.cos(roll), sr = Math.sin(roll);
    const up = norm([up0[0] * cr + right[0] * sr, up0[1] * cr + right[1] * sr, up0[2] * cr + right[2] * sr]);
    this.yaw = yawOf(dir);
    return { pos, dir, up, fovY: this.fovS.to(d.fov, 0.28, dt), near: d.near, far: 90000 };
  }

  /** where the camera wants to be for this activity, as an aim point and an arm (yaw, pitch, length) */
  private want(p: PlayerState, g: Ground, snap: boolean): Want {
    const a = p.activity, arm = ARMS[a], pose = p.pose, sp = p.speed, v = p.vel;
    const travel = sp > 1.5 ? yawOf(v) : p.yaw;
    // Limit the distance ahead on fast carves so the rider stays visible
    // when the fall line drops sharply below the camera.
    const la = a === 'glide' ? .6 : a === 'ski' ? Math.min(.32, 5.5/Math.max(1,sp)) : .4;
    // rides move fast along their rails: lead the pivot by the spring's lag so the camera keeps up
    const lag = a === 'climb' ? 0.12 : 0;
    const w: Want = {
      yaw: snap ? p.yaw : this.yawS.x, yawHalf: 0.105,
      pitch: Math.atan2(arm.up - arm.aim, arm.back), dist: Math.hypot(arm.back, arm.up - arm.aim),
      pivot: [p.pos[0] + v[0] * lag, p.pos[1] + arm.aim + v[1] * lag, p.pos[2] + v[2] * lag],
      lead: lag ? [0, 0, 0] : [v[0] * la, clamp(v[1] * la, -2, 2), v[2] * la],
      fov: (55 + 15 * clamp(sp / arm.top, 0, 1) ** 1.3) * DEG, roll: 0, near: 0.3,
    };
    if (a !== 'lift' && a !== 'climb') this.sideFor = null;
    switch (a) {
      case 'foot': {
        // follow the walker while they move away from the camera; never swing round to face them
        if (!snap && sp > 0.6 && Math.abs(wrap(p.yaw - this.yawS.x)) < 1.3) { w.yaw = p.yaw; w.yawHalf = lerp(0.65, 0.32, clamp(sp / 7.2, 0, 1)); }
        break;
      }
      case 'bike': case 'ski':
        if (a === 'bike') {
          // A stalled climb can reverse velocity without reversing the bike.
          // Follow the frame and suppress backwards lead to avoid a 180° whip.
          w.yaw = p.yaw;
          w.yawHalf = 0.062;
          const f = forward(p.yaw);
          const ahead = Math.max(0, v[0] * f[0] + v[2] * f[2]) * la;
          w.lead = [f[0] * ahead, w.lead[1], f[2] * ahead];
        } else {
          const reversing = Math.cos(travel - p.yaw) < 0;
          w.yaw = sp > (reversing ? 5 : 2) ? travel : p.yaw;
          w.yawHalf = reversing ? .32 : .085;
          // Predict the height change from the filtered ski pitch instead
          // of reacting to each bump with the full vertical spring delay.
          if (!pose.airborne) w.pivot[1] += clamp(Math.sin(pose.pitch)*sp*.06, -1, 1);
        }
        // steep descents: pitch down to see the way ahead
        w.pitch += clamp(-pose.pitch, 0, 0.6) * 0.75;
        // Look down the slope through takeoff instead of pitching up with the jump.
        w.lead[1] = clamp(Math.sin(pose.pitch) * Math.min(6, sp * la), -2, 2);
        // On long drops the vertical spring can trail by several body lengths.
        // Ease into the dive view without changing the arc of a normal hop.
        if (pose.airborne && v[1] < -5) {
          const fall = clamp((-v[1] - 5) / 12, 0, 1);
          w.pivot[1] += v[1] * .105 * fall;
          w.pitch = lerp(w.pitch, clamp(Math.atan2(-v[1], sp) + .16, .35, 1.28), fall);
          w.lead = [v[0]*lerp(la,.09,fall), lerp(w.lead[1],v[1]*.09,fall), v[2]*lerp(la,.09,fall)];
          w.dist = lerp(w.dist, 9, fall);
        }
        w.roll = pose.roll * 0.12;
        break;
      case 'glide': {
        w.yaw = p.yaw; w.yawHalf = 0.14;
        // Blend through the actual descent so releasing Shift or opening
        // the wing doesn't snap back to the horizon while still falling.
        const freefall = pose.wing?.diving;
        const dive = freefall ? 1 : clamp((-v[1] - 8) / 12, 0, 1);
        w.pitch += clamp(-v[1] / 65, 0, 0.85);
        if (dive > 0) {
          w.pivot[0] += v[0]*.05*dive;
          w.pivot[1] += (1 - arm.aim + v[1]*.11)*dive;
          w.pivot[2] += v[2]*.05*dive;
          w.pitch = lerp(w.pitch, clamp(Math.atan2(-v[1], Math.max(sp, 1)) + .18, .32, 1.28), dive);
          w.lead = [v[0]*lerp(la,.09,dive), lerp(w.lead[1],v[1]*.09,dive), v[2]*lerp(la,.09,dive)];
          if (freefall) w.dist = 9;
        }
        w.roll = (pose.wing?.bank ?? 0) * 0.3;
        w.near = 0.5;
        break;
      }
      case 'climb': case 'lift': {
        // side views: off the line to its open side (where the ground is lower), never into the face
        const ly = a === 'lift' ? pose.lift?.yaw ?? p.yaw : snap ? p.yaw : this.route.x, f = forward(ly), r = rightOf(ly);
        const reach = a === 'lift' ? 26 : 10;
        const gl = g.groundAt(p.pos[0] - r[0] * reach, p.pos[2] - r[2] * reach), gr = g.groundAt(p.pos[0] + r[0] * reach, p.pos[2] + r[2] * reach);
        // pick the side when the ride starts; swap only if it turns into a wall (a swap swings the camera round)
        if (snap || this.side === 0 || this.sideFor !== a) this.side = gr < gl ? 1 : -1;
        else if (a === 'climb' && (this.side > 0 ? gr - gl : gl - gr) > 8) this.side = -this.side;
        this.sideFor = a;
        const s = this.side, back = a === 'lift' ? 10 : 4;
        const cam: Vec3 = [p.pos[0] + r[0] * s * reach - f[0] * back, p.pos[1] + arm.up, p.pos[2] + r[2] * s * reach - f[2] * back];
        // the arm from the rider itself (the pivot's lag lead would skew it at ride speeds)
        const dx = p.pos[0] - cam[0], dy = cam[1] - p.pos[1] - arm.aim, dz = p.pos[2] - cam[2], hz = Math.hypot(dx, dz);
        w.yaw = yawOf([dx, 0, dz]); w.pitch = Math.atan2(dy, hz); w.dist = Math.hypot(hz, dy);
        // the climber looks a little up the route; the cabin is a metre under the seat
        w.lead = a === 'lift' ? [0, -1, 0] : [f[0] * 2, 0, f[2] * 2];
        w.yawHalf = a === 'lift' ? 0.8 : 0.6;
        w.fov = (a === 'lift' ? 50 : 55) * DEG;
        if (a === 'lift' && pose.lift) {
          const cruise = pose.lift.cruise ?? 1;
          const seat = pose.lift.seated ?? 1;
          const close = ARMS[pose.activity === 'lift' ? 'foot' : pose.activity];
          const aim = lerp(close.aim, .68, seat);
          const unload = pose.lift.unload ?? 0;
          w.pivot[1] += lerp(aim,.98,unload)*(1-cruise);
          // Move alongside the open bay before the skier exits. A chase
          // view would run straight through the back wall of the cabin.
          w.yaw = p.yaw + wrap(w.yaw-p.yaw)*cruise - 1.34*unload;
          w.pitch = lerp(Math.atan2(close.up-close.aim,close.back), w.pitch, cruise);
          w.dist = lerp(lerp(close.back+seat*1.5,w.dist,cruise),2.95,unload);
          w.lead = [0,-.5*cruise,0];
          w.yawHalf = lerp(.15,.48,cruise);
          w.fov = (55-5*cruise+5*unload)*DEG;
        }
        break;
      }
    }
    return w;
  }

  /** how far the arm reaches from the pivot before it meets the ground (marched in 10 samples) */
  private clear(aim: Vec3, yaw: number, pitch: number, want: number, g: Ground) {
    const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp;
    for (let i = 1; i <= 10; i++) {
      const t = (want * i) / 10, x = aim[0] + dx * t, z = aim[2] + dz * t;
      if (aim[1] + dy * t < g.groundAt(x, z) + 0.5) return Math.max(1, (want * (i - 1)) / 10);
    }
    return want;
  }

  /** how much to raise the arm so a slope behind the rider does not push the camera into their back */
  private liftFor(aim: Vec3, yaw: number, pitch: number, want: number, g: Ground) {
    let lift = 0;
    while (lift < 0.75 && this.clear(aim, yaw, pitch + lift, want, g) < want * 0.9) lift += 0.15;
    return lift;
  }
}

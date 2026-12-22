// The player: one kinematic state, one controller per activity (foot, bike, ski, glide, climb, lift), stepped at a
// fixed 120 Hz with an accumulator and drawn interpolated between steps. Per frame it looks around once (surface,
// trails, stations, takeoffs) to offer prompts and say which activities are allowed here, now.
import { MEADOW_FLOW } from '../jumps';
import { SUMMIT_APPROACH } from '../checkpoints';
import { stepGrind } from './grind';
import { Tricks } from './Tricks';
import type { Activity, InputState, Lift, PlayerState, Prompt, Surface, Trail, Trails, Vec3, World3 } from '../types';
import { SKI_EQUIP_HEIGHT, yawOf } from '../types';
import { bikeSurface, stepBike } from './bike';
import { ClimbRail } from './climb';
import { clamp, finite, grad, lerp, newKin, SafeRing, SNOW_Y, STEP, tumble, wrap, type Ctx, type Here, type Outcome } from './common';
import { stepFoot } from './foot';
import { air, newWing, stepGlide, type Wing } from './glide';
import { canRide, LiftTrip } from './lift';
import { findRunout, skiExit } from './snowLanding';
import { skiSurface, stepSki } from './ski';

/** no bikes on snow or in water; skis go anywhere white (in winter that is nearly everywhere) */
const SNOW = new Set<Surface>(['glacier', 'piste', 'offpiste']);
const NO_BIKE = new Set<Surface>(['water', 'building', ...SNOW]);
const NO_SKI = new Set<Surface>(['water', 'building']);
const CRASH_T = 1.2;

type Action = { kind: Activity; prompt: Prompt; dist: number; run: () => void };

export class Player {
  state: PlayerState;
  private k = newKin();
  private prev: Vec3 = [0, 0, 0];
  private prevYaw = 0;
  private acc = 0;
  /** game time, s */
  private t = 0;
  onLanding?: (lip: import('../jumps').Lip, moves: number) => void;
  private tricks = new Tricks();
  private hopQueued = false;
  private jumpWas = false;
  // A fresh spawn can be on a steep ridge. Hold the stance until the first action.
  private planted: 'foot' | 'ski' | null = null;
  /** tumble time left after a crash, and what happens after it */
  private crash = 0;
  private fromWing = false;
  private summitFlight = false;
  get atParkStart() {
    return this.planted === 'ski' && this.k.pos[0] === MEADOW_FLOW.x && this.k.pos[2] === MEADOW_FLOW.z;
  }
  private after: 'respawn' | 'ski' | 'stand' = 'stand';
  preferredLift: number | null = null;
  private ride: LiftTrip | null = null;
  private exitSport: Activity = 'foot';
  private rideWith: Activity = 'foot';
  private climb: ClimbRail | null = null;
  private wing: Wing | null = null;
  /** the wing folding away after touchdown, 1 .. 0 */
  private fold = 0;
  private safe = new SafeRing();
  private home: { pos: Vec3; yaw: number } = { pos: [0, 0, 0], yaw: 0 };
  private here: Here = { surf: 'meadow', trail: null, waterAhead: false };
  private actions: Action[] = [];
  private climbOf: { data: unknown; trail: Trail | null } = { data: null, trail: null };

  get snow() { return this.k.snow; }

  constructor() {
    this.state = {
      activity: 'foot', pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, grounded: true, speed: 0, prompt: null, can: { foot: true }, rough: 0, spawns: 0,
      pose: { activity: 'foot', pos: [0, 0, 0], yaw: 0, pitch: 0, roll: 0, speed: 0, phase: 0, crouch: 0, steer: 0, brake: 0, airborne: false, crash: 0 },
    };
  }

  /** Put the player on the ground at (x, z), facing yaw, on foot (or in the given sport if it is allowed there). */
  spawn(pos: Vec3, yaw: number, w: World3, activity: Activity = 'foot', continuous = false) {
    this.fromWing = false;
    this.summitFlight = false;
    this.preferredLift = null;
    this.place(pos, yaw, w, continuous);
    this.planted = activity === 'foot' ? 'foot' : null;
    this.tricks = new Tricks();
    this.jumpWas = this.hopQueued = false;
    this.ride = null; this.climb = null; this.wing = null; this.crash = 0; this.fold = 0; this.acc = 0;
    this.state.activity = 'foot';
    this.look(w);
    if ((activity === 'bike' || activity === 'ski') && this.allowed(activity, w)) {
      this.become(activity);
      if (activity === 'ski') this.planted = 'ski';
    }
    this.home = { pos: [...this.k.pos] as Vec3, yaw };
    this.safe.clear();
    this.safe.push(this.k.pos, yaw, this.t, true);
    this.publish();
  }

  /** Ask to change activity (from the HUD or the keys); ignored where it is not allowed. */
  setActivity(a: Activity, w: World3) {
    const s = this.state;
    if (a === s.activity || this.crash > 0) return;
    this.look(w);
    if (a === 'foot' || a === 'bike' || a === 'ski') { if (s.can[a]) this.become(a); }
    else this.actions.find((x) => x.kind === a)?.run();
    this.look(w);
    this.publish();
  }

  update(dt: number, input: InputState, w: World3) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    if (input.jump && !this.jumpWas) this.hopQueued = true;
    this.jumpWas = input.jump;
    this.look(w);
    this.edges(input, w);
    if (this.planted === 'foot' && this.state.activity === 'foot' && !this.hopQueued &&
        !input.move[0] && !input.move[1]) return;
    if (this.planted === 'ski' && this.state.activity === 'ski' && !this.hopQueued &&
        Math.max(input.move[1], input.throttle ?? 0) < .1) {
      this.publish();
      return;
    }
    this.planted = null;
    this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.prev = [...this.k.pos] as Vec3;
      this.prevYaw = this.k.yaw;
      this.step(STEP, input, w, this.hopQueued);
      this.hopQueued = false;
      this.t += STEP;
      // A recovery may happen halfway through a frame. Discard the remaining
      // substeps so gravity cannot start another fall before the player moves.
      if (this.planted) { this.acc = 0; break; }
    }
    this.fold = Math.max(0, this.fold - dt);
    this.remember(w);
    this.publish();
  }

  // ------------------------------------------------------------------------------------------------ stepping

  private step(h: number, inp: InputState, w: World3, hop: boolean) {
    const k = this.k, s = this.state;
    if (this.crash > 0) {
      if (this.after !== 'ski') tumble(k, h, w);
      this.crash -= h;
      // keep tumbling until you are down (a crash into a tree falls to the ground first)
      if (this.crash <= 0 && !k.grounded && k.air < 8) this.crash = h;
      if (this.crash <= 0) this.recover(w);
      return;
    }
    const riding = s.activity === 'ski' || s.activity === 'bike';
    if (riding && !k.grounded && hop) this.tricks.startGrab(s.activity === 'bike');
    const controls = riding && !k.grounded && (this.tricks.rotating || inp.heldTrick || inp.rotation?.some(Boolean)) && inp.move[0]
      ? { ...inp, move: [0, inp.move[1]] as [number, number] } : inp;
    const c: Ctx = { w, inp: controls, here: this.here, hop };
    const takeoff = k.takeoff;
    let out: Outcome;
    switch (s.activity) {
      case 'foot': out = stepFoot(k, h, c); break;
      case 'bike': if (!stepGrind(k, h, c)) out = stepBike(k, h, c); break;
      case 'ski': if (!this.fromWing && stepGrind(k, h, c)) break; out = stepSki(k, h, c, this.fromWing && w.season === 'winter'); break;
      case 'glide': out = this.wing ? stepGlide(k, this.wing, h, c) : 'land'; break;
      case 'climb': out = this.stepClimb(h, inp, w); break;
      case 'lift': out = this.stepLift(h, inp, w); break;
    }
    if (riding) {
      let remaining = Infinity;
      if (!k.grounded && (this.tricks.grab || this.tricks.rotating || inp.style || inp.rotation?.some(Boolean))) {
        // Predict contact with the local slope, including travel downhill.
        const [x, y, z] = k.pos, [gx, gz] = grad(w.ground, x, z);
        const v = k.vel[1] - gx*k.vel[0] - gz*k.vel[2];
        remaining = (v + Math.sqrt(v*v + 19.62*Math.max(0, y - w.ground.groundAt(x, z)))) / 9.81;
      }
      if (!this.tricks.step(h, k.grounded, inp, remaining)) out = 'crash';
    }
    // never let a NaN loose in the world
    if (!finite(k.pos) || !finite(k.vel) || !Number.isFinite(k.yaw)) { this.respawn(w); return; }
    if (out === 'snow' || (out === 'crash' && w.season === 'winter' && (s.activity === 'glide' || this.fromWing))) {
      this.touchSnow(w, out === 'snow');
      return;
    }
    if (out === 'crash' || out === 'tumble') {
      this.tricks = new Tricks();
      this.crash = out === 'tumble' ? 1 : CRASH_T;
      this.after = s.activity === 'bike' || s.activity === 'ski' ? 'respawn' : 'stand';
      k.yawRate = (k.yawRate >= 0 ? 1 : -1) * (3 + Math.min(6, Math.hypot(k.vel[0], k.vel[2]) * 0.4));
      if (s.activity === 'glide') { k.vel[0] *= 0.4; k.vel[2] *= 0.4; }
    } else if (takeoff && k.grounded) {
      this.onLanding?.(takeoff, this.tricks.landedMoves);
    } else if (out === 'land') {
      // touched down: the wing folds away and you walk out of it
      const sp = Math.hypot(k.vel[0], k.vel[2]), keep = sp > 3 ? 3 / sp : 1;
      k.vel = [k.vel[0] * keep, 0, k.vel[2] * keep];
      this.wing = null; this.fold = 1;
      this.become('foot');
    } else if (out === 'dismount') this.become('foot');
  }

  private stepClimb(h: number, inp: InputState, w: World3): Outcome {
    const r = this.climb, k = this.k;
    if (!r) { this.become('foot'); return; }
    const res = r.step(h, inp);
    this.follow(r.pos(), r.yaw(), h);
    k.pitch = r.pitch(); k.phase = r.reach; k.crouch = 0.3; k.roll = 0; k.grounded = true;
    if (res === 'bottom') {
      // climbed back down: step off at the hut, facing down the way you came
      this.climb = null;
      this.place(k.pos, wrap(r.yaw() + Math.PI), w);
      this.become('foot');
    }
  }

  private stepLift(h: number, inp: InputState, w: World3): Outcome {
    const r = this.ride, k = this.k;
    if (!r) { this.become('foot'); return; }
    this.exitSport = r.from === 'bottom' && w.season === 'winter' ? 'ski' : this.rideWith;
    const done = r.advance(h, inp.jump);
    const rider = r.rider();
    this.follow(rider.pos, rider.yaw, h);
    if (r.seated < 1) k.phase += Math.hypot(k.vel[0],k.vel[2])*h*2*Math.PI/2.6;
    k.pitch = 0; k.roll = 0; k.crouch = r.seated; k.grounded = false; k.steer = 0; k.brake = 0;
    if (done) {
      // off at the far station, facing on away from the line, in the sport you rode up with if it works there
      const a = r.arrival();
      // Refresh the local reset point without signalling a teleport to the camera.
      this.spawn(a.pos, rider.yaw, w, this.exitSport, true);
      this.jumpWas = inp.jump;

    }
  }

  /** ride a rail: move to p, derive the velocity from the move */
  private follow(p: Vec3, yaw: number, h: number) {
    const k = this.k;
    k.vel = [(p[0] - k.pos[0]) / h, (p[1] - k.pos[1]) / h, (p[2] - k.pos[2]) / h];
    k.pos = p;
    k.yawRate = wrap(yaw - k.yaw) / h;
    k.yaw = yaw;
  }

  // ------------------------------------------------------------------------------------------------ switching

  /** interact, switch, reset, and the season changing under you */
  private edges(inp: InputState, w: World3) {
    const s = this.state;
    if (this.crash > 0) return;
    if (inp.trick && (!this.k.grounded || this.hopQueued) && (s.activity === 'bike' || s.activity === 'ski')) this.tricks.start(inp.trick, inp.trick === 'spin' ? inp.move[0] > .2 : inp.brake);
    if (inp.interact && this.actions[0]) { this.actions[0].run(); this.look(w); }
    if (inp.switchActivity) {
      const sport = w.season === 'winter' ? 'ski' : 'bike';
      if (s.activity === 'glide' || s.activity === 'foot') {
        if (s.can[sport]) this.become(sport);
      }
      else if (s.can.foot) this.become('foot');
    }
    if (inp.reset && s.activity !== 'lift') this.respawn(w);
    // the season toggled while riding swaps the bike for skis (or back); riding onto snow in summer gets you off
    if (!this.k.grounded) return;
    if (s.activity === 'bike' && (w.season === 'winter' || this.k.pos[1] > SNOW_Y || SNOW.has(this.here.surf))) this.become(this.allowed('ski', w) ? 'ski' : 'foot');
    else if (s.activity === 'ski' && w.season === 'summer') this.become(this.allowed('bike', w) ? 'bike' : 'foot');
  }

  /** switch in place, keeping your momentum (foot, bike, skis) */
  private become(a: Activity) {
    const k = this.k;
    this.tricks = new Tricks();
    this.fromWing = a === 'ski' && this.state.activity === 'glide';
    this.state.activity = a;
    k.slide = false; k.stopSide = 0; k.hopping = false; k.takeoff = undefined; k.grind = undefined;
    if (a === 'foot' || a === 'bike' || a === 'ski') { this.ride = null; this.climb = null; this.wing = null; }
  }

  private allowed(a: 'bike' | 'ski', w: World3) {
    if (a === 'bike') return w.season === 'summer' && this.k.pos[1] < SNOW_Y && !NO_BIKE.has(this.here.surf);
    return w.season === 'winter' && !NO_SKI.has(this.here.surf);
  }

  private startLift(lift: Lift, end: 'bottom' | 'top', w: World3) {
    this.rideWith = this.state.activity;
    this.preferredLift = null;
    this.ride = new LiftTrip(lift, end, w.ground, this.k.pos, this.k.yaw);
    this.climb = null; this.wing = null;
    this.state.activity = 'lift';
    this.k.vel = [0,0,0];
    this.k.grounded = false;
  }

  private startClimb(trail: Trail, w: World3) {
    this.climb = new ClimbRail(trail, w.ground);
    this.state.activity = 'climb';
    this.board(this.climb);
  }

  // Joining a route is a relocation. Do it before follow() samples displacement
  // so the first physics step never turns the boarding distance into velocity.
  private board(route: ClimbRail) {
    const k = this.k;
    k.pos = route.pos();
    k.yaw = route.yaw();
    k.vel = [0, 0, 0];
    k.yawRate = 0;
    this.prev = [...k.pos];
    this.prevYaw = k.yaw;
  }

  launchSummit(w: World3, yaw: number | null = null) {
    this.startGlide(yaw, w);
    this.k.pos[1] += 24;
    this.prev = [...this.k.pos];
    this.prevYaw = this.k.yaw;
    this.deploy();
    this.look(w);
    this.publish();
  }

  private deploy() {
    this.tricks = new Tricks();
    const k = this.k;
    this.fromWing = false;
    this.state.activity = 'glide';
    this.wing = { ...newWing(), launch: 0, V: Math.max(12, Math.hypot(k.vel[0], k.vel[2])), open: 1 };
    k.grounded = false;
    k.hopping = false; k.takeoff = undefined; k.grind = undefined;
  }

  private startGlide(yaw: number | null, w: World3) {
    const k = this.k;
    // Only the initial Matterhorn flight gets a park restart. Cutting and
    // reopening the wing or equipping skis in midair keeps the same flight.
    this.summitFlight = w.season === 'winter' &&
      Math.hypot(k.pos[0]-SUMMIT_APPROACH[0], k.pos[2]-SUMMIT_APPROACH[1]) < 60;
    this.wing = newWing();
    this.climb = null; this.ride = null;
    this.fromWing = false;
    this.state.activity = 'glide';
    k.yaw = yaw ?? this.downhill(w);
    k.vel = [0, 0, 0];
    k.grounded = true;
  }

  /** the way the ground falls away fastest (to launch from a summit) */
  private downhill(w: World3) {
    const [x, , z] = this.k.pos;
    let best = this.k.yaw, low = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI, y = w.ground.groundAt(x + Math.sin(a) * 50, z - Math.cos(a) * 50);
      if (y < low) { low = y; best = a; }
    }
    return wrap(best);
  }

  private touchSnow(w: World3, contact: boolean) {
    const k = this.k, [x, , z] = k.pos;
    const speed = Math.hypot(k.vel[0], k.vel[2]);
    const exit = contact && skiExit(w, x, z, speed > 1 ? yawOf(k.vel) : k.yaw, false);
    this.become('ski');
    this.fromWing = false;
    this.state.prompt = null;
    this.state.can = {};
    this.fold = 0;
    k.air = k.roll = k.yawRate = k.steer = 0;
    k.grounded = true;
    k.pos[1] = w.ground.groundAt(x, z);
    if (!exit) {
      // Let the avatar tumble without spinning the camera or sliding off the
      // rock face. Recovery checks the surrounding terrain after the animation.
      k.vel = [0, 0, 0];
      k.pitch = 0;
      this.crash = CRASH_T;
      this.after = 'ski';
      return;
    }
    this.summitFlight = false;
    // Absorb the vertical impact and carry speed along the snow.
    k.yaw = exit.yaw;
    const v = Math.min(speed, 28 / Math.hypot(1, exit.grade));
    k.vel = [v*Math.sin(k.yaw), v*exit.grade, -v*Math.cos(k.yaw)];
    k.pitch = Math.atan(exit.grade);
    k.squash = 1;
    this.safe.clear();
    this.safe.push(k.pos, k.yaw, this.t, true);
  }

  private recover(w: World3) {
    this.crash = 0;
    if (this.after === 'ski' && w.season === 'winter') {
      if (this.summitFlight) {
        const { x, z, yaw } = MEADOW_FLOW;
        this.spawn([x, 0, z], yaw, w, 'ski');
        return;
      }
      const exit = findRunout(w, this.k);
      if (exit) {
        this.place(exit.pos, exit.yaw, w);
        this.k.pitch = Math.atan(exit.grade);
        this.planted = 'ski';
        this.look(w);
        this.safe.clear();
        this.safe.push(this.k.pos, exit.yaw, this.t, true);
      } else this.respawn(w);
      return;
    }
    if (this.after === 'respawn') { this.respawn(w); return; }
    const k = this.k;
    k.vel = [0, 0, 0]; k.yawRate = 0; k.crouch = 0; k.roll = 0;
    this.become('foot');
  }

  /** back to the last safe point (a moment back on the trail), in the same sport if it works there */
  respawn(w: World3) {
    const p = this.safe.pick(this.t) ?? this.home;
    const a = this.state.activity;
    this.ride = null; this.climb = null; this.wing = null; this.crash = 0;
    this.fromWing = false;
    this.summitFlight = false;
    this.place(p.pos, p.yaw, w);
    this.state.activity = 'foot';
    this.look(w);
    if ((a === 'bike' || a === 'ski') && this.allowed(a, w)) {
      this.become(a);
      if (a === 'ski') this.planted = 'ski';
    }
  }

  private place(pos: Vec3, yaw: number, w: World3, continuous = false) {
    const k = this.k;
    k.pos = [pos[0], w.ground.groundAt(pos[0], pos[2]), pos[2]];
    if (w.obstacles) { const o = w.obstacles.resolve(k.pos[0], k.pos[2], 0.5); if (o.hit) k.pos = [o.x, w.ground.groundAt(o.x, o.z), o.z]; }
    k.vel = [0, 0, 0]; k.yaw = yaw; k.yawRate = 0; k.grounded = true; k.air = 0; k.slide = false; k.hopping = false; k.takeoff = undefined; k.grind = undefined;
    k.snow = 0; k.squash = 0; k.roll = 0; k.pitch = 0; k.steer = 0; k.brake = 0;
    this.prev = [...k.pos] as Vec3; this.prevYaw = yaw;
    if (!continuous) this.state.spawns = (this.state.spawns ?? 0) + 1;
  }

  /** about once a second, grounded on a trail (or anywhere sensible on foot): a place to come back to */
  private remember(w: World3) {
    const k = this.k, a = this.state.activity;
    if (this.crash > 0 || !k.grounded || k.air > 0 || k.slide || !(a === 'foot' || a === 'bike' || a === 'ski')) return;
    if (w.ground.normalAt(k.pos[0], k.pos[2])[1] < Math.cos(0.5)) return;
    if (a === 'bike' && w.trails && !(this.here.trail && this.here.trail.dist < 8)) return;
    // The mapped piste ends hundreds of metres before town. Keep a local
    // restart on clear snow, with enough room to push off after a crash.
    if (a === 'ski') {
      if (!this.allowed('ski',w)) return;
      const dx = Math.sin(k.yaw), dz = -Math.cos(k.yaw);
      for (let d = 0; d <= 12; d += 4) {
        if (w.obstacles?.resolve(k.pos[0]+d*dx,k.pos[2]+d*dz,1.5).hit) return;
      }
    }
    this.safe.push(k.pos, k.yaw, this.t);
  }

  // ------------------------------------------------------------------------------------------------ looking around

  private climbTrail(tr: Trails) {
    if (this.climbOf.data !== tr.data) this.climbOf = { data: tr.data, trail: tr.data.trails.find((t) => t.kind === 'climb' && t.line.length > 1) ?? null };
    return this.climbOf.trail;
  }

  /** once per frame: the surface, the nearest trail, and what you could do here (prompt, can) */
  private look(w: World3) {
    const k = this.k, s = this.state, tr = w.trails, x = k.pos[0], z = k.pos[2], act = s.activity;
    const here = this.here;
    here.surf = tr ? tr.surfaceAt(x, z, w.season) : w.season === 'winter' ? 'offpiste' : 'meadow';
    here.trail = tr && (act === 'bike' || act === 'ski') ? tr.nearest(x, z, act === 'ski' ? ['piste'] : ['bike', 'path', 'road'], 12) : null;
    here.waterAhead = !!tr && act === 'foot' && here.surf !== 'water' &&
      tr.surfaceAt(x + Math.sin(k.yaw) * 0.8, z - Math.cos(k.yaw) * 0.8, w.season) === 'water';

    const free = (act === 'foot' || act === 'bike' || act === 'ski') && k.grounded && this.crash <= 0;
    const acts: Action[] = [];
    if (tr && free) {
      const stations = tr.stationsNear(x, z, 30);
      if (!stations.some(st => st.lift.id === this.preferredLift)) this.preferredLift = null;
      for (const st of stations) {
        const l = st.lift;
        if (!canRide(l, st.end, w.season)) continue;
        // several lifts share a station (Furi): prefer the one whose line leaves the way you face
        const n = l.line.length, a = st.end === 'bottom' ? l.line[0] : l.line[n - 1], b = st.end === 'bottom' ? l.line[1] : l.line[n - 2];
        const face = Math.cos(wrap(yawOf([b[0] - a[0], 0, b[2] - a[2]]) - k.yaw));
        const dest = st.end === 'bottom' ? l.top : l.bottom;
        const label = 'Ride to ' + dest.name.replace(/ \(top\)| \(bottom\)/g, '');
        acts.push({ kind: 'lift', dist: l.id === this.preferredLift ? -50 : st.dist - 8 * face, prompt: { key: 'F', label }, run: () => this.startLift(l, st.end, w) });
      }
      const to = tr.takeoffNear(x, z, 40);
      if (to) acts.push({ kind: 'glide', dist: Math.hypot(to.pos[0] - x, to.pos[2] - z), prompt: { key: 'F', label: 'Launch paraglider' }, run: () => this.startGlide(to.yaw, w) });
      const ct = this.climbTrail(tr);
      if (ct) {
        const p = ct.line[0][1] < ct.line[ct.line.length - 1][1] ? ct.line[0] : ct.line[ct.line.length - 1];
        const d = Math.hypot(p[0] - x, p[2] - z);
        if (d < 35) acts.push({ kind: 'climb', dist: d, prompt: { key: 'F', label: 'Climb the Hörnli ridge' }, run: () => this.startClimb(ct, w) });
      }
    }
    // A fast rider can launch off an unmarked ridge without losing momentum.
    // Check the near slope too so a flat ledge above a cliff doesn't qualify.
    if (free && !acts.length && (act === 'ski' || act === 'bike') && k.grounded) {
      const s = Math.sin(k.yaw), c = Math.cos(k.yaw);
      if (k.vel[0]*s - k.vel[2]*c > 9 &&
          w.ground.groundAt(x + 10*s, z - 10*c) < k.pos[1] - 2 &&
          w.ground.groundAt(x + 32*s, z - 32*c) < k.pos[1] - 10) {
        acts.push({ kind: 'glide', dist: 0, prompt: { key: 'F', label: 'Glide off ridge' }, run: () => {
          k.pos[1] += .65;
          k.vel[1] = 1.5;
          // The wing sim adds wind to airspeed. Convert ground velocity first.
          const { wind } = air(x, k.pos[1], z, w.ground, w.season);
          k.vel[0] -= wind[0];
          k.vel[2] -= wind[2];
          k.yaw = Math.atan2(k.vel[0], -k.vel[2]);
          this.deploy();
        } });
      }
    }
    if (act === 'climb' && this.climb?.atTop) acts.push({ kind: 'glide', dist: 0, prompt: { key: 'F', label: 'Launch paraglider' }, run: () => this.startGlide(null, w) });
    const airborne = this.crash <= 0 && act === 'glide' && this.wing && this.wing.launch <= 0;
    if (airborne && this.wing) {
      const wing = this.wing;
      acts.push({ kind: 'glide', dist: 0, prompt: { key: 'F', label: wing.diving ? 'Deploy wing · A/D steer' : 'Skydive · Shift to dive' }, run: () => {
        wing.diving = !wing.diving;
        wing.open = wing.diving ? 0 : 1;
        wing.grace = 0;
      } });
    } else if ((act === 'bike' || act === 'ski') && !k.grounded && this.crash <= 0 && k.pos[1] - w.ground.groundAt(x, z) > 3) {
      acts.push({ kind: 'glide', dist: 0, prompt: { key: 'F', label: 'Deploy wing' }, run: () => this.deploy() });
    }
    acts.sort((p, q) => p.dist - q.dist);
    this.actions = acts;
    s.prompt = act === 'lift'
      ? (this.ride?.cruise ? { key: 'Space', label: 'Skip ahead' } : null)
      : acts[0]?.prompt ?? null;
    const nearSnow = airborne && w.season === 'winter' &&
      k.pos[1] - w.ground.groundAt(x, z) <= SKI_EQUIP_HEIGHT;
    s.can = {
      foot: free || (act === 'climb' && !!this.climb?.atTop),
      bike: (!!airborne && w.season === 'summer') || (free && this.allowed('bike', w)),
      ski: (free || !!nearSnow) && this.allowed('ski', w),
      lift: acts.some((p) => p.kind === 'lift'),
      climb: acts.some((p) => p.kind === 'climb'),
      glide: acts.some((p) => p.kind === 'glide'),
    };
  }

  // ------------------------------------------------------------------------------------------------ output

  private publish() {
    const s = this.state, k = this.k, p = s.pose, a = clamp(this.acc / STEP, 0, 1), act = s.activity;
    s.pos = [lerp(this.prev[0], k.pos[0], a), lerp(this.prev[1], k.pos[1], a), lerp(this.prev[2], k.pos[2], a)];
    s.vel = [k.vel[0], k.vel[1], k.vel[2]];
    s.yaw = wrap(this.prevYaw + wrap(k.yaw - this.prevYaw) * a);
    s.grounded = act !== 'glide' && act !== 'lift' && k.grounded;
    // the readout is the real speed: lifts and the climb run compressed in time
    s.speed = Math.hypot(k.vel[0], k.vel[2]) / (act === 'lift' && this.ride ? this.ride.squeeze : act === 'climb' && this.climb ? this.climb.C : 1);
    if (this.ride && this.ride.seated < 1) s.speed = Math.hypot(k.vel[0],k.vel[2]);
    const onTrail = this.here.trail && this.here.trail.dist < 4 ? 0.5 : 1;
    s.rough = act === 'bike' ? bikeSurface(this.here.surf)[2] * onTrail : act === 'ski' ? skiSurface(this.here.surf)[2] * onTrail : 0;

    p.grind = !!k.grind && !this.crash;
    p.grab = this.tricks.grab;
    p.grabWeight = this.tricks.grabWeight;
    p.style = this.tricks.style;
    p.cork = this.tricks.cork;
    p.flip = this.tricks.flip;
    if (p.grind && k.grind) {
      const name = { log: 'Log slide', rail: 'Rail grind', pipe: 'Pipe slide', box: 'Box slide' }[k.grind.kind];
      s.prompt = { key: 'Space', label: name + ' · pop off' };
    }
    p.spin = this.tricks.spin;
    if ((act === 'bike' || act === 'ski') && !p.grind && !this.crash && (!k.grounded || this.tricks.landed)) {
      s.prompt = { key: 'Arrows', label: this.tricks.message + (s.prompt?.key === 'F' ? ' · F ' + s.prompt.label : '') };
    }
    if (this.planted === 'ski' && act === 'ski' && !s.prompt) s.prompt = { key: 'W', label: this.atParkStart ? 'Meadow Flow · First jump straight ahead' : 'Push off' };
    if (this.crash > 0 && this.after === 'ski') s.prompt = { key: '', label: this.summitFlight ? 'Hard landing · Heading to Meadow Flow' : 'Hard landing · Recovering on snow' };
    p.activity = act;
    p.pos = [...s.pos] as Vec3;
    p.yaw = s.yaw;
    p.pitch = k.pitch; p.roll = k.roll;
    p.speed = Math.hypot(k.vel[0], k.vel[1], k.vel[2]);
    p.phase = k.phase; p.crouch = clamp(k.crouch, 0, 1); p.steer = clamp(k.steer, -1, 1); p.brake = clamp(k.brake, 0, 1);
    p.airborne = act === 'glide' ? !!this.wing && this.wing.launch <= 0 : (act === 'foot' || act === 'bike' || act === 'ski') && !k.grounded && k.air > 0.12;
    p.crash = this.crash > 0 ? Math.max(0.01, 1 - this.crash / CRASH_T) : 0;
    const wg = this.wing;
    p.wing = act === 'glide' && wg
      ? { diving: wg.diving, bank: wg.bank, brakeL: wg.brakeL, brakeR: wg.brakeR, open: this.crash > 0 ? this.crash / CRASH_T : wg.open }
      : this.fold > 0 ? { bank: 0, brakeL: 1, brakeR: 1, open: this.fold } : undefined;
    p.climb = act === 'climb' && this.climb ? { reach: this.climb.reach, partner: this.climb.partner() } : undefined;
    const ride = act === 'lift' ? this.ride : null;
    p.lift = ride ? { kind: ride.lift.type, yaw: ride.yaw(), seated: ride.seated,
      open: ride.open, unload: ride.unload, cruise: ride.cruise, car: ride.seated < 1 ? ride.pos() : undefined } : undefined;
    if (ride && ride.seated < 1) {
      p.activity = ride.t >= ride.T ? this.exitSport : this.rideWith;
    }
  }
}

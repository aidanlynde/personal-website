// Riding a lift: sit in the real cabin / chair along the real cable (or rail) from the station you are at to the
// other one, the real ride compressed to 15-25 s, easing out of and into the stations. Space fast-forwards.
import { stationSpawn, stationYaw } from '../stations';
import { Path } from '../../journey/osm';
import type { Ground, Lift, Season, Vec3 } from '../types';
import { yawOf } from '../types';
import { clamp, wrap } from './common';

/** these only go up */
const UP_ONLY = new Set<Lift['type']>(['chair_lift', 't-bar', 'drag_lift']);
/** pulled along the ground (the skier stands on the snow), or running on rails */
const ON_GROUND = new Set<Lift['type']>(['t-bar', 'drag_lift', 'funicular', 'rack_railway']);
/** how far the seat hangs below the cable */
const HANG: Partial<Record<Lift['type'], number>> = { gondola: 3, mixed_lift: 3, chair_lift: 2.4, cable_car: 5 };

export const canRide = (l: Lift, end: 'bottom' | 'top', season: Season) =>
  l.line.length >= 2 && l.seasons.includes(season) && (end === 'bottom' || !UP_ONLY.has(l.type));

export class LiftRide {
  readonly path: Path;
  readonly T: number;
  t = 0;
  private ground: boolean;

  constructor(readonly lift: Lift, readonly from: 'bottom' | 'top', private g: Ground) {
    this.ground = ON_GROUND.has(lift.type);
    const line = from === 'bottom' ? lift.line : [...lift.line].reverse();
    const hang = HANG[lift.type] ?? 0;
    this.path = new Path(line.map((p) => [p[0], this.ground ? Math.max(p[1], g.groundAt(p[0], p[2])) : p[1] - hang, p[2]] as Vec3));
    const real = lift.seconds > 0 ? lift.seconds : this.path.length / 6;
    this.T = Math.min(real, clamp(10 + real / 50, 15, 25));
    this.squeeze = real / this.T;
  }

  /** how many times faster than the real lift the ride runs (the HUD shows the real speed) */
  readonly squeeze: number;

  /** advance; returns true when the ride is over */
  private rate = 1;
  step(h: number, fast: boolean) {
    const ramp = Math.min(1, this.t/1.3, (this.T-this.t)/2);
    const target = fast ? 1 + 4*ramp*ramp : 1;
    this.rate += (target-this.rate)*(1-Math.exp(-12*h));
    this.t = Math.min(this.T,this.t+h*this.rate);
    return this.t >= this.T;
  }

  get u() { return clamp(this.t / this.T, 0, 1); }

  /** distance along the line: accelerate out of the station, cruise, slow into the next */
  private s(u = this.u) {
    const a = Math.min(0.2, 2 / this.T), vm = 1 / (1 - a);
    const f = u < a ? (0.5 * vm * u * u) / a : u > 1 - a ? 1 - (0.5 * vm * (1 - u) * (1 - u)) / a : vm * (u - a / 2);
    return f * this.path.length;
  }

  pos(): Vec3 {
    const p = this.path.at(this.s());
    // drag lifts and trains follow the ground under them (the line is sampled sparsely)
    if (this.ground) p[1] = Math.max(p[1], this.g.groundAt(p[0], p[2]));
    return p;
  }

  /** heading of travel here */
  yaw() {
    const s = this.s(), a = this.path.at(Math.max(0, s - 18)), b = this.path.at(Math.min(this.path.length, s + 18));
    return yawOf([b[0] - a[0], 0, b[2] - a[2]]);
  }

  arrival() {
    return stationSpawn(this.lift, this.from === 'bottom' ? 'top' : 'bottom');
  }
}

const ease = (t: number) => {
  const u = clamp(t, 0, 1);
  return u*u*(3-2*u);
};

/** The car stays at the platform while the rider crosses the apron.
 * Fast-forward applies only to the moving cable, never to the handoffs. */
export class LiftTrip extends LiftRide {
  private readonly approach: number;
  private elapsed = 0;
  private exit = 0;
  private readonly runout = 2.85;
  private readonly seatTime = .52;
  private readonly start: Vec3;
  private readonly entryYaw: number;
  private readonly groundAt: Ground['groundAt'];

  constructor(lift: Lift, from: 'bottom' | 'top', ground: Ground, pos: Vec3, yaw: number) {
    super(lift, from, ground);
    this.start = [...pos];
    this.entryYaw = yaw;
    this.groundAt = (x,z) => ground.groundAt(x,z);
    const dock = this.pos();
    this.approach = Math.max(.45, Math.hypot(pos[0]-dock[0],pos[2]-dock[2])/6.4);
  }

  advance(h: number, fast: boolean) {
    if (this.elapsed < this.approach + this.seatTime) this.elapsed += h;
    else if (this.t < this.T) this.step(h,fast);
    else this.exit += h;
    return this.exit >= this.runout + this.seatTime;
  }

  get seated() {
    return ease((this.elapsed-this.approach+.18)/this.seatTime) * (1-ease(this.exit/this.seatTime));
  }

  get open() {
    if (this.t === 0) return ease(this.elapsed/.45) * (1-ease((this.elapsed-this.approach-.08)/.42));
    return ease(this.exit/.36) * (1-ease((this.exit-1.35)/.5));
  }

  // Follow the terminal lane as the vehicle slows, even where it turns
  // across the cable (Schwarzsee). Reverse trips leave facing out too.
  yaw() {
    const cable = super.yaw();
    const incoming = this.t > this.T/2;
    const other = this.from === 'bottom' ? 'top' : 'bottom';
    const lane = stationYaw(this.lift,incoming ? other : this.from) + (incoming ? Math.PI : 0);
    return cable + wrap(lane-cable)*(1-ease(Math.min(this.t,this.T-this.t)/1.25));
  }

  get unload() {
    return ease((this.t-this.T+1.25)/1.25)*(1-ease((this.exit-1.1)/1.55));
  }

  get cruise() {
    return ease(Math.min(this.t, this.T-this.t)/1.5);
  }

  // Constant stride between short acceleration and braking ramps.
  private cross(t: number) {
    const u = clamp(t,0,1), ramp = .2;
    if (u < ramp) return u*u/(2*ramp*(1-ramp));
    if (u > 1-ramp) return 1-(1-u)*(1-u)/(2*ramp*(1-ramp));
    return (u-ramp/2)/(1-ramp);
  }

  rider() {
    const dock = this.pos(), heading = this.yaw();
    if (this.t > 0 && this.t < this.T) return { pos:dock, yaw:heading };
    const leaving = this.t >= this.T;
    const outside = leaving ? this.arrival().pos : this.start;
    const u = leaving ? this.cross((this.exit-.28)/(this.runout+this.seatTime-.28)) : 1-this.cross(this.elapsed/this.approach);
    // Approach the open side of a chair, then settle back against the seat.
    const side = !leaving && this.lift.type === 'chair_lift'
      ? -1.48*ease((.52-u)/.36)*ease(u/.075) : 0;
    const x = dock[0]+(outside[0]-dock[0])*u+Math.cos(heading)*side;
    const z = dock[2]+(outside[2]-dock[2])*u+Math.sin(heading)*side;
    const y = this.groundAt(x,z);
    // Step up to the cabin floor as the boots cross the sill.
    const depth = this.lift.type === 'cable_car' ? 2.2 : .75;
    const floor = this.lift.type === 'chair_lift' ? this.seated
      : ease((depth+.45-Math.hypot(x-dock[0],z-dock[2]))/.7);
    const pos: Vec3 = [x,y+(dock[1]-y)*floor,z];
    const lane = leaving ? heading : yawOf([dock[0]-outside[0],0,dock[2]-outside[2]]);
    const turn = (a:number,b:number,t:number) => a+wrap(b-a)*t;
    const yaw = leaving ? heading
      : turn(turn(this.entryYaw,lane,ease(this.elapsed/.5)),heading,ease((this.elapsed-this.approach+.55)/.75));
    return {pos,yaw};
  }
}

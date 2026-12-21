// The journey camera: a TypeScript port of the prototype's camAt() and its projection, plus framing per aspect.
// p is "stop-space" progress: 0 = Lake, 0.25 = Shore, 0.5 = Base, 0.75 = Ridge, 1 = Summit.
import type { Route, Vec3 } from './data';
import { Terrain, sm } from './terrain';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const V = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  len: (a: Vec3) => Math.hypot(a[0], a[1], a[2]),
  norm: (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
  cross: (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
};
export { V };

/** Follow the shortest pan across north. Interpolating unit vectors can
 * stall near a half-turn, and snapping at a fixed angle breaks fast flicks. */
export function followHeading(from: Vec3, to: Vec3, dt: number): Vec3 {
  const start = Math.atan2(from[0], -from[2]);
  const delta = Math.atan2(to[0], -to[2]) - start;
  const k = 1 - Math.exp(-dt / .2);
  const yaw = start + Math.atan2(Math.sin(delta), Math.cos(delta)) * k;
  const pitch = lerp(Math.asin(clamp(from[1],-1,1)), Math.asin(clamp(to[1],-1,1)), k);
  return [Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch)];
}

export type CamState = {
  pos: Vec3; dir: Vec3; up: Vec3; right: Vec3; s: number; ground: number; turn: number;
  frustum: { l: number; r: number; b: number; t: number; near: number; far: number };
};

export class JourneyCamera {
  readonly C0: Vec3;
  readonly F0: Vec3;
  readonly PITCH: number;
  readonly ROLL: number;
  readonly TY: number;
  readonly TX: number;
  readonly LEN: number;
  readonly stopF: number[];
  readonly SUMMIT: Vec3;
  readonly lakeAbs: number;
  private pts: Vec3[];
  private S: Float64Array;
  private sShore: number;
  private sBase: number;
  private sRidge: number;
  /** the village (arc lengths); the camera drops to rooftop height between them */
  readonly sTown0: number;
  readonly sTown1: number;
  /** the Hörnli hut, once the world has placed it (falls back to the trail at the Base stop) */
  hut: Vec3 | null = null;
  /** St. Mauritius, Zermatt's church: the descent from Findeln looks out over the village toward it */
  church: Vec3 | null = null;

  constructor(route: Route, private terrain: Terrain, private reduceMotion = false) {
    const c = route.camera;
    this.C0 = c.C0;
    this.PITCH = (c.pitchDeg * Math.PI) / 180;
    this.ROLL = (c.rollDeg * Math.PI) / 180;
    this.TY = Math.tan((c.vfovDeg * Math.PI) / 360);
    this.TX = this.TY * c.aspect;
    this.F0 = [0, Math.sin(this.PITCH), -Math.cos(this.PITCH)];
    this.pts = route.trail.points;
    const NP = this.pts.length;
    this.S = new Float64Array(NP);
    for (let i = 1; i < NP; i++) this.S[i] = this.S[i - 1] + V.len(V.sub(this.pts[i], this.pts[i - 1]));
    this.LEN = this.S[NP - 1];
    this.stopF = route.trail.stops.map(Number);
    this.SUMMIT = route.summit;
    this.lakeAbs = route.lakeAbs;
    this.sShore = this.stopF[1] * this.LEN;
    this.sBase = this.stopF[2] * this.LEN;
    this.sRidge = this.stopF[3] * this.LEN;
    const town = route.trail.town ?? [0.5, 0.5];
    this.sTown0 = town[0] * this.LEN;
    this.sTown1 = town[1] * this.LEN;
    this.F = this.buildFlight();
  }

  /** The drone line: one clean spline over the route, sampled every FSTEP metres of trail (x, y, z). */
  private F: Float32Array;
  /** which side of the ridge the follow camera keeps to (-1..1), eased so it never flips back and forth */
  private side = new Float32Array(2);
  private static FSTEP = 4;

  /** How widely the trail is smoothed (Gaussian sigma, metres) at each point of the route. */
  private sigmaAt(s: number) {
    const { sShore, sBase, sRidge, LEN } = this;
    let w = lerp(30, 280, sm(0, sShore + 600, s));
    w = lerp(w, 130, this.townK(s));
    w = lerp(w, 120, sm(sBase - 700, sBase - 120, s));
    w = lerp(w, 110, sm(sRidge, LEN, s));
    return w;
  }

  /**
   * A drone flies a line, not a footpath. The trail is smoothed, then only sparse waypoints along it are kept (a few
   * hundred metres apart in the open, closer in the village and on the ridge) and one centripetal Catmull-Rom spline
   * is flown through them, so switchbacks and wiggles in the path can't make the camera weave. Trail distance maps
   * onto the spline by projecting each trail point onto it (forward only, eased), so the pace still follows the walk.
   */
  private buildFlight(): Float32Array {
    const D = JourneyCamera.FSTEP, N = Math.ceil(this.LEN / D) + 1;
    const raw = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const q = this.trailAt(i * D); raw.set(q, i * 3); }
    const blur = (src: Float32Array, comps: number[], sig: (i: number) => number, stride = 3) => {
      const out = src.slice();
      for (let i = 0; i < N; i++) {
        const sg = Math.max(0.5, sig(i) / D), R = Math.ceil(sg * 3);
        const acc = [0, 0, 0]; let wsum = 0;
        for (let k = -R; k <= R; k++) {
          const j = clamp(i + k, 0, N - 1), w = Math.exp(-(k * k) / (2 * sg * sg));
          for (const c of comps) acc[c] += src[j * stride + c] * w;
          wsum += w;
        }
        for (const c of comps) out[i * stride + c] = acc[c] / wsum;
      }
      return out;
    };
    const sig = (i: number) => this.sigmaAt(i * D) * 0.72;
    const F1 = blur(blur(raw, [0, 2], sig), [0, 2], sig);

    // sparse waypoints along the smoothed route
    const ax: number[] = [F1[0]], az: number[] = [F1[2]];
    for (let i = 1; i < N; i++) {
      const x = F1[i * 3], z = F1[i * 3 + 2], gap = clamp(this.sigmaAt(i * D) * 1.7, 24, 480);
      const d = Math.hypot(x - ax[ax.length - 1], z - az[az.length - 1]);
      if (i === N - 1) {
        if (d < gap * 0.4 && ax.length > 1) { ax[ax.length - 1] = x; az[az.length - 1] = z; } else { ax.push(x); az.push(z); }
      } else if (d >= gap) { ax.push(x); az.push(z); }
    }
    // centripetal Catmull-Rom through them, sampled every ~3 m
    const A = ax.length, px: number[] = [], pz: number[] = [];
    const at = (k: number): [number, number] => {
      if (k < 0) return [2 * ax[0] - ax[1], 2 * az[0] - az[1]];
      if (k >= A) return [2 * ax[A - 1] - ax[A - 2], 2 * az[A - 1] - az[A - 2]];
      return [ax[k], az[k]];
    };
    for (let k = 0; k < A - 1; k++) {
      const P0 = at(k - 1), P1 = at(k), P2 = at(k + 1), P3 = at(k + 2);
      const td = (a: [number, number], b: [number, number]) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
      const t0 = 0, t1 = t0 + td(P0, P1), t2 = t1 + td(P1, P2), t3 = t2 + td(P2, P3);
      const M = Math.max(2, Math.ceil(Math.hypot(P2[0] - P1[0], P2[1] - P1[1]) / 3));
      for (let m = 0; m < M; m++) {
        const t = lerp(t1, t2, m / M);
        const L = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
          const u = (t - ta) / (tb - ta);
          return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
        };
        const A1 = L(P0, P1, t0, t1), A2 = L(P1, P2, t1, t2), A3 = L(P2, P3, t2, t3);
        const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3), C = L(B1, B2, t1, t2);
        px.push(C[0]); pz.push(C[1]);
      }
    }
    px.push(ax[A - 1]); pz.push(az[A - 1]);
    const NP = px.length, Cl = new Float64Array(NP);
    for (let k = 1; k < NP; k++) Cl[k] = Cl[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]);

    // trail distance -> distance along the spline: project forward only, ease out hesitations, never go back
    const u = new Float32Array(N * 3);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const x = F1[i * 3], z = F1[i * 3 + 2];
      let best = j, bd = Infinity;
      for (let k = j; k < Math.min(NP - 1, j + 80); k++) {
        const ex = px[k + 1] - px[k], ez = pz[k + 1] - pz[k], l2 = ex * ex + ez * ez || 1e-9;
        const t = clamp(((x - px[k]) * ex + (z - pz[k]) * ez) / l2, 0, 1);
        const d = (px[k] + ex * t - x) ** 2 + (pz[k] + ez * t - z) ** 2;
        if (d < bd) { bd = d; best = k; u[i * 3] = Cl[k] + t * Math.sqrt(l2); }
      }
      j = best;
      if (i === 0) u[0] = 0;
      if (i === N - 1) u[i * 3] = Cl[NP - 1];
    }
    const us = blur(u, [0], (i) => this.sigmaAt(i * D) * 0.6);
    let run = 0;
    const F = new Float32Array(N * 3);
    for (let i = 0, k = 0; i < N; i++) {
      run = clamp(Math.max(run, us[i * 3]), 0, Cl[NP - 1]);
      if (i === 0) run = 0;
      while (k < NP - 2 && Cl[k + 1] < run) k++;
      const t = clamp((run - Cl[k]) / Math.max(1e-6, Cl[k + 1] - Cl[k]), 0, 1);
      F[i * 3] = lerp(px[k], px[k + 1], t); F[i * 3 + 2] = lerp(pz[k], pz[k + 1], t);
    }

    // height: never below the trail or the ground under the line, then eased so the drone doesn't bob
    const h = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const x = F[i * 3], z = F[i * 3 + 2];
      h[i * 3 + 1] = Math.max(raw[i * 3 + 1], this.terrain.groundAt(x, z));
    }
    const hs = blur(blur(h, [1], (i) => this.sigmaAt(i * D) * 0.6), [1], (i) => this.sigmaAt(i * D) * 0.6);
    for (let i = 0; i < N; i++) F[i * 3 + 1] = Math.max(hs[i * 3 + 1], h[i * 3 + 1] - 6);
    const Fy = blur(F, [1], (i) => Math.min(80, this.sigmaAt(i * D) * 0.35));

    // the ridge camera's side: toward the open (lower) side of the crest, decided over a long stretch
    const sd = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const i0 = Math.max(0, i - 15), i1 = Math.min(N - 1, i + 15);
      const tx = Fy[i1 * 3] - Fy[i0 * 3], tz = Fy[i1 * 3 + 2] - Fy[i0 * 3 + 2], tl = Math.hypot(tx, tz) || 1;
      const lx = -tz / tl, lz = tx / tl, x = Fy[i * 3], z = Fy[i * 3 + 2];
      let gl = 0, gr = 0;
      for (const d of [25, 50, 80]) { gl += this.terrain.groundAt(x + lx * d, z + lz * d); gr += this.terrain.groundAt(x - lx * d, z - lz * d); }
      sd[i * 3] = clamp((gr - gl) / 60, -1, 1);
    }
    const sdS = blur(blur(sd, [0], () => 180), [0], () => 180);
    this.side = new Float32Array(N);
    for (let i = 0; i < N; i++) this.side[i] = sdS[i * 3];
    return Fy;
  }

  /** A point on the drone line at trail arc length s. */
  flightAt(s: number): Vec3 {
    const D = JourneyCamera.FSTEP, N = this.F.length / 3;
    const u = clamp(s, 0, this.LEN) / D, i = Math.min(N - 2, Math.floor(u)), t = u - i, F = this.F;
    return [lerp(F[i * 3], F[i * 3 + 3], t), lerp(F[i * 3 + 1], F[i * 3 + 4], t), lerp(F[i * 3 + 2], F[i * 3 + 5], t)];
  }

  private sideAt(s: number) {
    const D = JourneyCamera.FSTEP, N = this.side.length;
    const u = clamp(s, 0, this.LEN) / D, i = Math.min(N - 2, Math.floor(u)), t = u - i;
    return lerp(this.side[i], this.side[i + 1], t);
  }

  /** 0 away from the hut, 1 at the Base stop: the establishing shot. */
  hutK(s: number) {
    const b = this.sBase;
    return sm(b - 520, b - 120, s) * (1 - sm(b + 40, b + 280, s));
  }

  /** 0 outside the village, 1 inside it, eased over the descent and the climb out. */
  townK(s: number) {
    if (this.sTown1 <= this.sTown0) return 0;
    return sm(this.sTown0 - 650, this.sTown0 + 60, s) * (1 - sm(this.sTown1 - 80, this.sTown1 + 600, s));
  }

  trailAt(s: number): Vec3 {
    s = clamp(s, 0, this.LEN);
    let lo = 0, hi = this.pts.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.S[m] <= s) lo = m; else hi = m; }
    const t = (s - this.S[lo]) / Math.max(1e-6, this.S[hi] - this.S[lo]);
    return V.lerp(this.pts[lo], this.pts[hi], t);
  }

  private eyeH(s: number) {
    const { sShore, sBase, sRidge, LEN } = this;
    const cross0 = sShore + 0.08 * (sBase - sShore), cross1 = sBase - 0.12 * (sBase - sShore);
    // walking height at the lake, then rising gently as the ground falls away below the outlet: high enough to
    // read the valley, low enough to feel the ground
    let h = lerp(1.8, 95, sm(150, cross0 + 900, s));
    // Lift clear of the lake before the floor sampler switches from water
    // to the outlet. Otherwise ground clearance drops by 3 m in one frame.
    h += 2.6 * sm(0, 115, s) * (1 - sm(135, 320, s));
    h += 7 * sm(170, 390, s) * (1 - sm(480, 1050, s));
    h = lerp(h, 8, sm(cross1, sBase, s));
    h = lerp(h, 8, sm(sRidge, LEN, s));
    // low over the roofs of Zermatt
    h = lerp(h, 48, this.townK(s));
    return h;
  }

  /** Arc length at a stop-space progress value. */
  arcAt(p: number) {
    const k = clamp(p, 0, 1) * 4, i = Math.min(3, Math.floor(k)), f0 = k - i, f = lerp(f0, sm(0, 1, f0), 0.35);
    return lerp(this.stopF[i], this.stopF[i + 1], f) * this.LEN;
  }

  /** Progress at an arc length (inverse of arcAt, which is monotonic). */
  pAt(s: number) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (this.arcAt(m) < s) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }

  /** Altitude above sea level of the trail at progress p (what the elevation counter shows). */
  altitudeAt(p: number) {
    return this.lakeAbs + this.trailAt(this.arcAt(p))[1];
  }

  at(p: number, time: number, aspect: number): CamState {
    const { sShore, sBase, sRidge, LEN, C0, F0, SUMMIT, PITCH } = this;
    const g0 = (x: number, z: number) => this.terrain.groundAt(x, z);
    const s = this.arcAt(p);
    const ridgeK = sm(sBase - 150, sBase + 250, s) * (1 - sm(0.93, 1.0, p));
    const upK = sm(sRidge, LEN, s);
    let pos = this.flightAt(s - (60 + 70 * sm(sRidge, LEN, s)) * ridgeK);
    pos[1] += this.eyeH(s);
    if (ridgeK > 0) {
      // follow camera: ~60 m behind the climber on the crest, 30-40 m above, nudged to the open side
      const hk = this.flightAt(s), th = V.sub(this.flightAt(s + 60), this.flightAt(s - 60));
      const tl = Math.hypot(th[0], th[2]) || 1, L: Vec3 = [-th[2] / tl, 0, th[0] / tl];
      pos = V.add(pos, V.mul(L, 14 * this.sideAt(s) * ridgeK));
      // near the top, stand further off the crest so the face never fills the frame
      pos[1] = lerp(pos[1], Math.max(hk[1] + 32 + 40 * upK, g0(pos[0], pos[2]) + 25 + 20 * upK), ridgeK);
      // the summit pyramid is steep: step out from the face (horizontally away from the top) so the ridge line
      // and the sky stay in the frame
      const out = sm(sRidge - 200, LEN - 250, s) * ridgeK;
      if (out > 0) {
        const aw = V.norm([pos[0] - SUMMIT[0], 0, pos[2] - SUMMIT[2]]);
        pos = V.add(pos, V.mul(aw, 230 * out));
        pos[1] += 70 * out;
      }
    }
    const blend0 = 1 - sm(0, 95, s);
    const p0 = this.flightAt(0);
    pos = V.add(pos, V.mul(V.sub(C0, [p0[0], p0[1] + this.eyeH(0), p0[2]]), blend0));

    const tk = this.townK(s);
    const la = Math.max(lerp(60, 320, sm(30, sShore + 260, s)), lerp(lerp(25, 450, sm(sShore, sShore + 600, s)) * lerp(1, 0.25, sm(sBase - 300, sBase, s)), 170, tk));
    // Look across the lake to the outlet instead of swinging around the
    // short bend in the shoreline directly under the opening camera.
    const ahead = V.sub(this.flightAt(s + la), this.flightAt(Math.max(0, s - la * 0.6)));
    let tan = V.norm(ahead);
    tan[1] *= lerp(0.3, 0.6, sm(sBase, sRidge, s));
    tan = V.norm(tan);
    const toS = V.sub(SUMMIT, pos), dS = V.len(toS);
    const onRidge = sm(sBase - 300, sBase + 200, s);
    const wS = lerp(lerp(0.15, 0.7, sm(sShore, sShore + 1500, s)), 0.75, onRidge) * sm(60, 300, dS);
    let dir = V.norm(V.lerp(tan, V.norm(toS), wS));
    if (s < sShore) {
      const outlet = V.norm(V.sub(this.flightAt(sShore + 180), this.flightAt(120)));
      const across = V.norm([outlet[0], F0[1], outlet[2]]);
      dir = V.norm(V.lerp(F0, V.lerp(across, dir, sm(95, sShore, s)), sm(0, sShore, s)));
    }
    const capPitch = (d: Vec3, cap: number): Vec3 => {
      const hz = Math.hypot(d[0], d[2]) || 1e-6, pit = Math.min(Math.atan2(d[1], hz), cap);
      return [(d[0] / hz) * Math.cos(pit), Math.sin(pit), (d[2] / hz) * Math.cos(pit)];
    };
    dir = capPitch(dir, Math.max(PITCH + 0.01, lerp(0.16, 0.42, onRidge)));
    // coming down off the slope above Zermatt, look out over the roofs to the church, the way you see the village
    // from the path, then turn back down the street as you reach the first houses
    if (this.church) {
      // Start the pan above Findeln and release it over the first roofs.
      // Double easing here used to pack the tilt into a single wheel flick.
      const k = sm(this.sTown0 - 3400, this.sTown0 - 1200, s) * (1 - sm(this.sTown0 - 950, this.sTown0 + 450, s));
      if (k > 0) {
        const c = this.church, toC = V.norm(V.sub(c, pos));
        const look = capPitch(toC, -0.12);
        dir = V.norm(V.lerp(dir, look, 0.78 * k));
      }
    }
    {
      const rk2 = sm(sBase - 150, sBase + 250, s) * (1 - sm(0.93, 1.0, p));
      if (rk2 > 0) {
        const tgt = this.flightAt(s + 160);
        dir = V.norm(V.lerp(dir, V.norm(V.sub(tgt, pos)), rk2));
      }
    }
    // the hut: pull back down the ridge and a little to the side, the hut low in frame and the peak above it
    const hk = this.hutK(s);
    if (hk > 0) {
      const H = this.hut ?? this.trailAt(sBase);
      const away = V.norm([H[0] - SUMMIT[0], 0, H[2] - SUMMIT[2]]), side: Vec3 = [-away[2], 0, away[0]];
      const vp = V.add(V.add(H, V.mul(away, 290)), V.mul(side, 70));
      vp[1] = Math.max(H[1] + 48, g0(vp[0], vp[2]) + 20);
      const e = hk * hk * (3 - 2 * hk);
      pos = V.lerp(pos, vp, e);
      dir = V.norm(V.lerp(dir, V.norm(V.sub(V.lerp(H, SUMMIT, 0.085), pos)), e));
    }
    dir = capPitch(dir, lerp(0.3, 0.05, sm(0.9, 0.97, p)));
    const turn = sm(LEN - 960, LEN, s);
    if (turn > 0) {
      // swing round by angle, not by blending vectors: an even pan instead of one that bunches up mid-turn
      const yaw = Math.atan2(C0[2] - SUMMIT[2], C0[0] - SUMMIT[0]) + (this.reduceMotion ? 0 : Math.sin(time * 0.05) * 0.35 * turn);
      const y0 = Math.atan2(dir[2], dir[0]), p0 = Math.asin(clamp(dir[1], -1, 1)), p1 = Math.asin(-0.2 / Math.hypot(1, 0.2));
      let dy = yaw - y0; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const yy = y0 + dy * turn, pp = lerp(p0, p1, turn);
      dir = [Math.cos(yy) * Math.cos(pp), Math.sin(pp), Math.sin(yy) * Math.cos(pp)];
    }
    let g = -1e9;
    for (const [ox, oz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) g = Math.max(g, g0(pos[0] + ox, pos[2] + oz));
    pos[1] += 25 * turn;
    const clr = lerp(1.2, 4, sm(sShore, sShore + 300, s));
    if (pos[1] < g + clr && s > 2) pos[1] = g + clr;
    if (s > 30) for (const d of [6, 12, 24, 48]) {
      const q = V.add(pos, V.mul(dir, d)), gq = g0(q[0], q[2]) + 2;
      if (q[1] < gq) pos[1] += gq - q[1];
    }

    // basis with the photo's roll fading out over the first 45 m
    const roll = this.ROLL * (1 - sm(0, 45, s));
    const f = V.norm(dir);
    let r = V.norm(V.cross(f, [0, 1, 0])), u = V.cross(r, f);
    if (roll) {
      const c = Math.cos(roll), sn = Math.sin(roll), r2 = V.add(V.mul(r, c), V.mul(u, sn));
      u = V.add(V.mul(r, -sn), V.mul(u, c)); r = r2;
    }
    return { pos, dir: f, up: u, right: r, s, ground: g, turn, frustum: this.frustum(aspect, s, pos[1] - g) };
  }

  /**
   * Frame 0 is the photo's lens. Wider screens keep the photo's horizontal field and crop the sky/foreground
   * (centred a little low, as the prototype did). Taller screens keep the vertical field and shift the lens
   * sideways so the summit stays composed instead of falling off the right edge. Both ease into a travel lens.
   */
  frustum(A: number, s: number, above: number) {
    const { TX, TY } = this;
    const ASPECT = TX / TY;
    let tx0: number, ty0: number, yc0 = 0, xc0 = 0;
    if (A <= ASPECT) {
      ty0 = TY; tx0 = TY * A;
      const summitX = (0.7184 - 0.5) * 2 * TX; // photo anchor
      xc0 = clamp(summitX - (0.64 - 0.5) * 2 * tx0, -(TX - tx0), TX - tx0);
    } else {
      tx0 = TX; ty0 = TX / A;
      yc0 = clamp((0.5 - 0.47) * 2 * TY, -(TY - ty0), TY - ty0);
    }
    const m = sm(0, Math.max(60, this.sShore * 0.8), s);
    const ty = lerp(ty0, Math.max(ty0, A > 1 ? 0.4 : ty0), m), tx = ty * A;
    const yc = lerp(yc0, 0, m), xc = lerp(xc0, 0, m);
    const near = clamp(above * 0.4, 0.5, 30);
    return { l: (xc - tx) * near, r: (xc + tx) * near, b: (yc - ty) * near, t: (yc + ty) * near, near, far: 90000 };
  }
}

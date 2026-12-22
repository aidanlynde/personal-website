// Small helpers every module shares. World frame as in the original game: metres, x right, y up, z toward the
// camera; the course runs downhill toward -z. Heading `yaw` is radians about +y: yaw 0 faces -z and grows turning
// right, so forward = [sin(yaw), 0, -cos(yaw)] and right = [cos(yaw), 0, sin(yaw)].
export type Vec3 = [number, number, number];
export type Vec2 = [number, number];

export const G = 9.81;
export const DEG = Math.PI / 180;
/** fixed physics step (120 Hz), independent of the display rate */
export const STEP = 1 / 120;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** first-order lag factor for one step of h seconds with time constant tau */
export const ease = (h: number, tau: number) => 1 - Math.exp(-h / Math.max(1e-4, tau));
/** move x toward t by at most r */
export const approach = (x: number, t: number, r: number) => (x < t ? Math.min(t, x + r) : Math.max(t, x - r));
export const finite = (v: Vec3) => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

export const forward = (yaw: number): Vec3 => [Math.sin(yaw), 0, -Math.cos(yaw)];
export const rightOf = (yaw: number): Vec3 => [Math.cos(yaw), 0, Math.sin(yaw)];
export const yawOf = (d: Vec3) => Math.atan2(d[0], -d[2]);

/** Lean into a turn: tan(phi) = v * omega / g. */
export const leanFor = (v: number, omega: number, max: number) => clamp(Math.atan((v * omega) / G), -max, max);

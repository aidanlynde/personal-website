// Shared contracts for Explore mode (the game). Every module codes against these types, so the pieces can be built
// apart and plugged together in Game.ts. See GAME_PLAN.md at the repo root for the design.
//
// World frame (same as the journey): metres, x and z horizontal, y up, the Stellisee surface at y = 0
// (altitude above sea level = y + route.lakeAbs, 2537.8). Heading `yaw` is radians about +y: yaw 0 faces -z, and
// yaw grows turning right (clockwise seen from above): forward = [sin(yaw), 0, -cos(yaw)], right = [cos(yaw), 0, sin(yaw)].
import type { Vec3 } from '../journey/data';

export type { Vec3 };
export const SKI_EQUIP_HEIGHT = 30; // metres above the landing surface
export type Vec2 = [number, number];
export type Season = 'summer' | 'winter';

/** What the player is doing. `lift` and `climb` are rides along a fixed line; the rest are free movement. */
export type Activity = 'foot' | 'bike' | 'ski' | 'glide' | 'climb' | 'lift';

export const forward = (yaw: number): Vec3 => [Math.sin(yaw), 0, -Math.cos(yaw)];
export const rightOf = (yaw: number): Vec3 => [Math.cos(yaw), 0, Math.sin(yaw)];
export const yawOf = (d: Vec3) => Math.atan2(d[0], -d[2]);

// ---------------------------------------------------------------- terrain

/** The ground the player stands on and the camera keeps above. Implemented by journey/terrain.ts (+ play tiles). */
export interface Ground {
  /** surface height at x, z (the rendered surface where it is finer than the data, so feet never sink) */
  groundAt(x: number, z: number): number;
  /** unit surface normal at x, z (y up) */
  normalAt(x: number, z: number): Vec3;
}

// ---------------------------------------------------------------- trails, surfaces, places (game.json)

export type TrailKind = 'piste' | 'bike' | 'path' | 'road' | 'climb';
export type Surface =
  | 'piste' | 'offpiste' | 'bikeTrail' | 'path' | 'road' | 'meadow' | 'forest' | 'scree' | 'rock' | 'glacier'
  | 'water' | 'building';

export type Trail = {
  id: number; kind: TrailKind; name?: string;
  /** pistes: 'novice' | 'easy' | 'intermediate' | 'advanced' | 'expert' | 'freeride'; bike: mtb:scale '0'..'6' */
  difficulty?: string;
  /** polyline on the ground (y = terrain height when baked) */
  line: Vec3[];
  /** pistes: the resort's piste number (OSM ref) */
  ref?: string;
};

export type LiftStation = { name: string; pos: Vec3 };
export type Lift = {
  id: number; name: string;
  type: 'gondola' | 'cable_car' | 'chair_lift' | 'funicular' | 'mixed_lift' | 't-bar' | 'drag_lift' | 'rack_railway';
  /** the ride line from bottom to top (cable with sag, or rail on the ground) */
  line: Vec3[];
  bottom: LiftStation; top: LiftStation;
  /** real ride time, seconds; the game compresses it */
  seconds: number;
  /** runs in which seasons (closed lifts are still drawn) */
  seasons: Season[];
  /** intermediate stations along the line (Matterhorn Express 2 at Aroleid, the Gornergrat railway's halts) */
  stops?: LiftStation[];
  /** underground (the Sunnegga funicular) */
  tunnel?: boolean;
  /** the OSM aerialway value where `type` generalises it (platter, magic_carpet, j-bar, rope_tow) */
  osmType?: string;
};

/** A land-cover polygon. Holes (clearings, islands) are not part of it. Water: `deep` for lakes and ponds (the
 *  player stays out of them in summer), not rivers. */
export type Area = { kind: Surface; ring: Vec2[]; holes?: Vec2[][]; name?: string; deep?: boolean };

export type Takeoff = { name: string; pos: Vec3; /** best launch heading (yaw) */ yaw: number; real: boolean };

export type GameData = {
  meta: { source: string; generated: string };
  trails: Trail[];
  lifts: Lift[];
  takeoffs: Takeoff[];
  landings: { name: string; pos: Vec3 }[];
  /** surface polygons on the ground plane [x, z] (forest, rock, scree, glacier, water, meadow, piste) */
  areas: Area[];
};

export type TrailHit = {
  trail: Trail; /** distance from the query point, metres (horizontal) */ dist: number;
  /** closest point on the trail and the trail's unit direction there (toward the end of the line) */
  point: Vec3; dir: Vec3;
  /** arc length along the trail at the closest point */ s: number;
};

export interface Trails {
  data: GameData;
  nearest(x: number, z: number, kinds: TrailKind[], maxDist?: number): TrailHit | null;
  /** what the ground is at x, z this season (pistes only exist in winter, snow covers meadow in winter) */
  surfaceAt(x: number, z: number, season: Season): Surface;
  /** lift stations within `r` metres (either end), nearest first */
  stationsNear(x: number, z: number, r: number): { lift: Lift; end: 'bottom' | 'top'; dist: number }[];
  takeoffNear(x: number, z: number, r: number): Takeoff | null;
}

/** Solid things on the ground: building footprints, tree trunks, deep water. */
export interface Obstacles {
  /** push a circle of radius r at (x, z) out of any obstacle; returns the corrected position and the push normal */
  resolve(x: number, z: number, r: number, clearance?: number): { x: number; z: number; nx: number; nz: number; hit: boolean };
  /** roof height if (x, z) is on a building, else null (to stand on roofs / land a glider on one) */
  roofAt(x: number, z: number): number | null;
}

// ---------------------------------------------------------------- input

export type InputState = {
  rotation?: [number, number];
  style?: 'left' | 'right' | 'tuck' | 'spread';
  trick?: 'spin' | 'flip';
  heldTrick?: 'spin' | 'flip';
  /** stick or WASD: x right, y forward, each -1..1 */
  move: Vec2;
  /** held: run / tuck / speed bar */
  boost: boolean;
  /** held: brake / slow / flare (also S / back on the stick for the glider) */
  brake: boolean;
  /** held: jump / hop / ollie */
  jump: boolean;
  /** pressed this frame (edges): interact (ride, launch, climb), switch activity, open map, back to tour, reset */
  interact: boolean; switchActivity: boolean; map: boolean; back: boolean; reset: boolean;
  /** camera orbit from mouse drag or right stick, radians this frame */
  look: Vec2;
  source: 'keyboard' | 'gamepad';
  /** analog amounts 0..1 (gamepad triggers; keyboard W / S give 0 or 1): pedal / speed bar, and brake */
  throttle?: number; brakeAmt?: number;
};

// ---------------------------------------------------------------- player

/** Everything the avatar needs to draw and animate the player this frame. */
export type AvatarPose = {
  grab?: 'Mute' | 'Safety' | 'Tail grab' | 'Seat grab' | 'Tire grab';
  grabWeight?: number;
  flip?: number; spin?: number; cork?: number;
  style?: InputState['style']; grind?: boolean;
  activity: Activity;
  /** contact point: feet, wheels or ski base (glide: the pilot's harness) */
  pos: Vec3;
  /** heading */
  yaw: number;
  /** body pitch along the slope (+ nose up) and lean into turns (+ right), radians */
  pitch: number; roll: number;
  /** m/s */
  speed: number;
  /** gait / pedal / pole cycle, radians, advancing with distance */
  phase: number;
  /** 0 upright .. 1 tucked / crouched */
  crouch: number;
  /** -1 left .. 1 right */
  steer: number;
  /** 0..1 */
  brake: number;
  airborne: boolean;
  /** 0..1 while tumbling after a crash */
  crash: number;
  /** paraglider: wing bank (radians) and brake toggles 0..1 */
  wing?: { diving?: boolean; bank: number; brakeL: number; brakeR: number; open: number };
  /** climbing: hand-over-hand cycle and the rope partner's position */
  climb?: { reach: number; partner: Vec3 | null };
  /** riding a lift: the cabin / chair position and heading (the avatar sits in it) */
  lift?: { kind: Lift['type']; yaw: number; car?: Vec3; open?: number; unload?: number; seated?: number; cruise?: number };
};

/** An interaction the HUD offers ("F  Ride Matterhorn Express to Schwarzsee"). */
export type Prompt = { key: '' | 'W' | 'Arrows' | 'F' | 'Q' | 'M' | 'Space'; label: string };

export type PlayerState = {
  activity: Activity;
  pos: Vec3; vel: Vec3; yaw: number;
  grounded: boolean;
  /** horizontal speed, m/s */
  speed: number;
  pose: AvatarPose;
  prompt: Prompt | null;
  /** which activities can be switched to here, now (season, place) */
  can: Partial<Record<Activity, boolean>>;
  /** 0 smooth .. 1 rough ground under a moving rider (camera shake, audio) */
  rough?: number;
  /** counts teleports (spawn, respawn, quick travel): the camera cuts instead of flying when it changes */
  spawns?: number;
};

/** Everything a controller may read. */
export type World3 = {
  ground: Ground; trails: Trails | null; obstacles: Obstacles | null; season: Season; time: number;
  /** the chase camera's heading: walking is camera-relative */
  camYaw?: number;
};

// ---------------------------------------------------------------- camera

/** A camera for World.render (instead of the journey camera). */
export type CamView = { pos: Vec3; dir: Vec3; up: Vec3; fovY: number; near: number; far: number };

// ---------------------------------------------------------------- checkpoints and content

/** A place in the world that opens one of the journey's chapters (chapters.ts ids) when you arrive. */
export type Checkpoint = {
  id: string;
  /** chapter id from journey/chapters.ts whose content the card shows */
  chapter: string;
  name: string;
  /** a short line under the name on the map */
  blurb: string;
  pos: Vec3;
  /** arrive within this many metres to open it */
  radius: number;
  /** where quick travel puts you, facing what */
  spawn: { pos: Vec3; yaw: number };
};

/** HUD-facing game state (React reads this through the store; per-frame numbers go through refs, not here). */
export type GameUi = {
  run: import('./downhill/Run').Run | null;
  mode: 'tour' | 'entering' | 'explore' | 'leaving';
  activity: Activity;
  prompt: Prompt | null;
  can: Partial<Record<Activity, boolean>>;
  /** checkpoint whose card is open, if any */
  card: string | null;
  discovered: string[];
  mapOpen: boolean;
  helpOpen: boolean;
  traveling: boolean;
  nearby: string | null;
};

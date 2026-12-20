// A tiny store between the game loop (outside React) and the HUD (React). The loop calls set() only when something
// the HUD shows changes; per-frame numbers (position, heading, speed, altitude) go through `live` instead, which
// the HUD reads in its own requestAnimationFrame without re-rendering.
import { useSyncExternalStore } from 'react';
import type { Activity, GameUi, Vec3 } from './types';

type Listener = () => void;

/** equal, or plain objects / arrays with equal entries one level down (so a fresh `can` object is not a change) */
function same(a: unknown, b: unknown) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => (a as Record<string, unknown>)[k] === (b as Record<string, unknown>)[k]);
}

let state: GameUi = {
  run: null, mode: 'tour', activity: 'foot', prompt: null, can: {}, card: null, discovered: [], mapOpen: false, helpOpen: false, traveling: false, nearby: null,
};
const listeners = new Set<Listener>();

export const gameStore = {
  get: () => state,
  set(patch: Partial<GameUi>) {
    let changed = false;
    for (const k in patch) {
      const key = k as keyof GameUi;
      if (!same(patch[key], state[key])) { changed = true; break; }
    }
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; },
};

export function useGame<T>(pick: (s: GameUi) => T): T {
  return useSyncExternalStore(gameStore.subscribe, () => pick(state), () => pick(state));
}

/** Per-frame values, written by the game loop and read by the HUD (minimap, speed, altitude). */
export const live = {
  pos: [0, 0, 0] as Vec3,
  yaw: 0,
  /** camera heading, for a heading-up minimap */
  camYaw: 0,
  summitRun: false,
  clearance: 0,
  diving: false,
  speed: 0,
  /** metres above sea level */
  alt: 0,
  activity: 'foot' as Activity,
};

/**
 * Commands from the HUD to the game (the loop drains them each frame): the HUD never touches the world directly.
 */
export type Command =
  | { type: 'run' | 'restart' | 'quitRun' | 'toggleRun' }
  | { type: 'enter'; fly?: boolean }
  /** a hint that Explore is about to be used (hover / focus on its button): start loading the game's data */
  | { type: 'prefetch' }
  | { type: 'leave'; chapter?: string }
  | { type: 'read' }
  | { type: 'help'; open: boolean }
  | { type: 'station'; id: number; end: 'bottom' | 'top' }
  | { type: 'travel'; checkpoint: string }
  | { type: 'activity'; activity: Activity }
  | { type: 'closeCard' }
  | { type: 'map'; open: boolean };

const queue: Command[] = [];
export const commands = {
  send(c: Command) { queue.push(c); },
  drain(): Command[] { return queue.splice(0, queue.length); },
};

// ---------------------------------------------------------------- map context (HUD agent)

/** A height tile as the map needs it (journey/data.ts HeightTile): a grid of heights over a world rect. */
export type MapHeights = { info: { minX: number; maxX: number; minZ: number; maxZ: number }; w: number; h: number; H: Float32Array; sx: number; sz: number };

/**
 * What the HUD's minimap and quick-travel map draw from, published once by the Game when it is built (the HUD never
 * reaches into the world). Everything here is data: heights, georef, OpenStreetMap, checkpoints, the trails.
 */
export type MapContext = {
  /** route.json: georef (true north), lakeAbs, tile rects */
  route: import('../journey/data').Route;
  /** osm.json (buildings, lifts, rail, water, paths, pois), if it loaded */
  osm: import('../journey/osm').Osm | null;
  /** the far tile's heights (about 12 m), which cover the whole play area */
  far: MapHeights;
  /** the far tile's baked mask (R ambient occlusion, G sun, B forest), same rect as `far` */
  farMask: ImageBitmap | null;
  checkpoints: import('./types').Checkpoint[];
  /** game.json once the trails module has it (null until then: the HUD loads the file itself) */
  trails: () => import('./types').Trails | null;
};

let mapCtx: MapContext | null = null;
const mapListeners = new Set<Listener>();
export const mapContext = {
  get: () => mapCtx,
  trailsReady() { mapListeners.forEach(l => l()); },
  set(c: MapContext | null) { mapCtx = c; mapListeners.forEach((l) => l()); },
  subscribe(l: Listener) { mapListeners.add(l); return () => { mapListeners.delete(l); }; },
};

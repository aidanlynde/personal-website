// Explore mode's map data (public/journey/game.json, baked by journey-tools/game_bake.mjs from OpenStreetMap, ODbL):
// the loader, the trail / surface queries, the obstacles and the in-world markers.
import { mainLifts } from '../stations';
import type { GameData } from '../types';

export { TrailIndex } from './TrailIndex';
export { WorldObstacles } from './Obstacles';
export { Buildings } from './geom';
export { TrailsLayer } from './render';

let dataP: Promise<GameData | null> | null = null;
/** game.json (fetched once, shared by the game and the map), or null if it is missing or broken (the game then runs
 *  without trails, lifts or obstacles) */
export function loadGameData(): Promise<GameData | null> {
  return (dataP ??= fetchGameData());
}

async function fetchGameData(): Promise<GameData | null> {
  try {
    const r = await fetch('/journey/game.json');
    if (!r.ok) return null;
    const d = (await r.json()) as GameData;
    return Array.isArray(d.trails) && Array.isArray(d.lifts) && Array.isArray(d.areas) ? { ...d, lifts: mainLifts(d.lifts) } : null;
  } catch {
    return null;
  }
}

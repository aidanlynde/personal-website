// Where the journey's content lives in the world. Arriving at a checkpoint opens its chapter's card; the map lists
// them all for quick travel. Placed from real OpenStreetMap places (osm.json pois) where we have them.
// Free of three.js: the tour's Explore entry imports CHECKPOINTS for the phone sheet's quick links.
import type { Osm } from '../journey/osm';
import type { Checkpoint, PlayerState, Vec3 } from './types';
import { yawOf } from './types';

/** What each checkpoint is, without a position (the map's list, the phone sheet). In trail order. */
export type CheckpointInfo = Pick<Checkpoint, 'id' | 'chapter' | 'name' | 'blurb'> & {
  /** the real place and its height, for the map */
  place: string;
  section: string;
  hint: string;
};

export const CHECKPOINTS: CheckpointInfo[] = [
  { id: 'stellisee', hint: 'Follow the posts to the flag', section: 'About', chapter: 'about', name: 'Stellisee', place: 'The lake · 2 538 m', blurb: 'Where it starts: who I am' },
  { id: 'zermatt', hint: 'Walk between the chalets', section: 'Projects', chapter: 'projects', name: 'Zermatt', place: 'St. Mauritius church · 1 608 m', blurb: 'The village: things I have built' },
  { id: 'furi', hint: 'Explore the edge of the gorge', section: 'Videos', chapter: 'videos', name: 'Furi', place: 'The gorge bridge · 1 925 m', blurb: 'Over the gorge: the films in the making' },
  { id: 'schwarzsee', hint: 'Explore the chapel by the lake', section: 'Tools', chapter: 'tools', name: 'Schwarzsee', place: 'Maria zum Schnee chapel · 2 552 m', blurb: 'The chapel by the lake: tools I have shipped' },
  { id: 'hut', hint: 'Look up toward the ridge', section: 'Travel', chapter: 'travel', name: 'Hörnli Hut', place: 'Base camp · 3 260 m', blurb: 'Before the ridge: where I have travelled' },
  { id: 'summit', hint: 'Look out over the valley', section: 'Contact', chapter: 'summit', name: 'Matterhorn', place: 'The summit · 4 478 m', blurb: 'The top: Lynde Engineering, and how to work with me' },
];

// Spawn and look target in baked world coordinates. Keep the original POI for discovery.
export const SUMMIT_APPROACH: [number, number, number, number] = [2498, -11568, 2487, -11554];
const approaches: Partial<Record<string, [number, number, number, number]>> = {
  stellisee: [3.2, 1.3, 31.1, -63.3], // Look along the shore toward the trail pennant
  zermatt: [2819.4, -3208, 2792.5, -3198.2], // Street south of St. Mauritius
  summit: SUMMIT_APPROACH, // Along the crest, clear of the steep east face
  hut: [2242, -9996, 2243, -10020], // West side of the hut, looking up the climbing approach
  furi: [1431.8, -5814.8, 1425, -5776], // Path 654 on the rim, clear of the ravine floor
};

const findPoi = (osm: Osm, kind: string, name?: RegExp) => osm.pois.find((p) => p.kind === kind && (!name || name.test(p.name)));

export function buildCheckpoints(osm: Osm | null, summit: Vec3, groundAt: (x: number, z: number) => number): Checkpoint[] {
  const P = (kind: string, name?: RegExp): Vec3 | null => {
    const p = osm ? findPoi(osm, kind, name) : undefined;
    return p ? [p.x, p.y, p.z] : null;
  };
  const where: Record<string, { at: () => Vec3 | null; radius: number }> = {
    stellisee: { at: () => [0, 0.8, 0], radius: 85 },
    zermatt: { at: () => P('church'), radius: 80 },
    furi: { at: () => P('viewpoint', /Furi/), radius: 70 },
    schwarzsee: { at: () => P('chapel', /Schwarzsee/), radius: 80 },
    hut: { at: () => P('hut', /Hörnli/), radius: 70 },
    summit: { at: () => summit, radius: 60 },
  };
  const out: Checkpoint[] = [];
  for (const s of CHECKPOINTS) {
    const w = where[s.id], p = w?.at();
    if (!p) continue;
    const pos: Vec3 = [p[0], groundAt(p[0], p[2]), p[2]];
    const approach = approaches[s.id];
    if (approach) {
      const [x, z, targetX, targetZ] = approach;
      const yaw = yawOf([targetX - x, 0, targetZ - z]);
      out.push({ ...s, pos, radius: w.radius, spawn: { pos: [x, groundAt(x, z), z], yaw } });
      continue;
    }
    // spawn a little way off, facing the place (and the Matterhorn behind it where that works)
    const toPeak: Vec3 = [summit[0] - pos[0], 0, summit[2] - pos[2]];
    const yaw = yawOf(toPeak);
    const back = 25;
    const sx = pos[0] - Math.sin(yaw) * back, sz = pos[2] + Math.cos(yaw) * back;
    out.push({ id: s.id, chapter: s.chapter, name: s.name, blurb: s.blurb, pos, radius: w.radius, spawn: { pos: [sx, groundAt(sx, sz), sz], yaw } });
  }
  return out;
}

/** Only first discoveries interrupt a walk. Explicit travel and Read bypass this check. */
export function shouldAutoRead(id: string, discovered: ReadonlySet<string>, player: Pick<PlayerState, 'activity' | 'grounded' | 'speed'>) {
  return !discovered.has(id) && player.activity === 'foot' && player.grounded && player.speed < 3;
}

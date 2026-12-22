// Obstacles: the solid things on the ground. Building footprints (polygons), tree trunks (circles) and lakes (deep
// water; frozen and walkable in winter). resolve() pushes a circle out of whatever it overlaps, a few passes so a
// corner between two houses settles; all lookups go through small grids.
import { GLADE } from '../features';
import type { GameData, Obstacles, Season, Trails } from '../types';
import { Buildings, CellGrid, pushOut, type Ring } from './geom';

type Lake = { ring: Ring; holes?: Ring[]; minX: number; minZ: number; maxX: number; maxZ: number };

export class WorldObstacles implements Obstacles {
  /** set every frame by the game: lakes are frozen (and walkable) in winter */
  season: Season = 'summer';
  readonly glade: typeof GLADE;
  private trees: Float32Array;
  private treeGrid: CellGrid;
  private lakes: Lake[] = [];

  /** trees: route.json [x, y, z, height]; the trunk collides as a circle a little wider than the trunk itself,
   *  since the drawn tree is a cone with its skirt at the ground */
  constructor(data: GameData | null, readonly buildings: Buildings, trees: number[][], trails?: Trails | null) {
    // The renderer consumes this same list so every visible trunk is solid.
    this.glade = !data ? [] : GLADE.filter(({ x,z }) => {
      if (!trails) return !buildings.at(x,z);
      const winter = trails.surfaceAt(x,z,'winter'), summer = trails.surfaceAt(x,z,'summer');
      return winter !== 'piste' && winter !== 'building' && winter !== 'road' &&
        summer !== 'path' && summer !== 'bikeTrail' && summer !== 'water';
    });
    trees = trees.concat(this.glade.map(t => [t.x, 0, t.z, t.height]));
    this.trees = new Float32Array(trees.length * 4);
    trees.forEach(([x, , z, h], i) => this.trees.set([x, z, Math.min(3, 0.3 + 0.1 * h), h], i * 4));
    let x0 = 0, z0 = 0, x1 = 1, z1 = 1;
    for (const [x, , z] of trees) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const g = (this.treeGrid = new CellGrid(x0 - 8, z0 - 8, x1 + 8, z1 + 8, 32));
    g.build((add) => {
      for (let i = 0; i < trees.length; i++) {
        const x = this.trees[i * 4], z = this.trees[i * 4 + 1], r = this.trees[i * 4 + 2];
        // padded so a player circle reaching in from the next cell still finds it
        CellGrid.boxCells(g, x - r - 1.5, z - r - 1.5, x + r + 1.5, z + r + 1.5, (c) => add(c, i));
      }
    });
    for (const a of data?.areas ?? []) {
      if (a.kind !== 'water' || !a.deep) continue;
      const l: Lake = { ring: a.ring, holes: a.holes, minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
      for (const [x, z] of a.ring) { l.minX = Math.min(l.minX, x); l.maxX = Math.max(l.maxX, x); l.minZ = Math.min(l.minZ, z); l.maxZ = Math.max(l.maxZ, z); }
      this.lakes.push(l);
    }
  }

  resolve(x: number, z: number, r: number, clearance = 0) {
    let nx = 0, nz = 0, hit = false;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      const push = (m: [number, number] | null) => { if (!m) return; x += m[0]; z += m[1]; nx += m[0]; nz += m[1]; moved = hit = true; };
      this.buildings.near(x, z, r, (f) => push(pushOut(x, z, r, f.ring)));
      const g = this.treeGrid, c = g.cellOf(x, z);
      if (c >= 0) for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const i = g.items[k];
        if (clearance > this.trees[i * 4 + 3]) continue;
        const tx = this.trees[i * 4], tz = this.trees[i * 4 + 1], tr = this.trees[i * 4 + 2] + r;
        const dx = x - tx, dz = z - tz, d2 = dx * dx + dz * dz;
        if (d2 < tr * tr) { const d = Math.sqrt(d2) || 1e-6; push([(dx / d) * (tr - d), (dz / d) * (tr - d)]); }
      }
      if (this.season === 'summer') for (const l of this.lakes) {
        // the shore is the edge: the centre stays out of the water (wading in to the ankles is fine)
        if (x < l.minX || x > l.maxX || z < l.minZ || z > l.maxZ) continue;
        push(pushOut(x, z, 0.05, l.ring, l.holes));
      }
      if (!moved) break;
    }
    const l = Math.hypot(nx, nz);
    return { x, z, nx: l > 0 ? nx / l : 0, nz: l > 0 ? nz / l : 0, hit };
  }

  roofAt(x: number, z: number): number | null {
    const f = this.buildings.at(x, z);
    return f ? this.buildings.roofHeight(f, x, z) : null;
  }

  /** true if (x, z) is open water this season (for the HUD / respawn checks) */
  inWater(x: number, z: number) {
    if (this.season === 'winter') return false;
    return this.lakes.some((l) => x >= l.minX && x <= l.maxX && z >= l.minZ && z <= l.maxZ && !!pushOut(x, z, 0, l.ring, l.holes));
  }
}


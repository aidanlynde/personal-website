# Play terrain (Explore mode)

Explore mode walks and rides on real 4 m ground instead of the tour's ~12 m far tile. The ground is baked once from
swisstopo's swissALTI3D (2 m) into `public/journey/play/` and streamed around the player by
`src/game/terrain/PlayTerrain.ts`. The tour never loads it; it is fetched on the first Explore entry.

## Re-running the bake

```
node journey-tools/play_bake.mjs        # from the repo root, a few minutes; needs the devDependency geotiff (and sharp)
```

- **Inputs**: the swissALTI3D tile list `journey-handoff/data/swisstopo/full_area_swissalti3d_0.5m.csv` (the 2 m
  GeoTIFF of each listed tile/year is used); `public/journey/route.json` (georef, sun, lake level, far tile rect);
  `h_far.png` / `m_far.png` (blended into at the edges, and the fallback where swissALTI3D has no data, i.e. Italy);
  `game.json` forest polygons (OSM) if baked, else the far tile's forest.
- **Download cache**: `journey-tools/cache/swissalti3d_2m/` (~146 tiles of 1 km, git-ignored). The first run fetches
  them from data.geo.admin.ch; later runs are offline.
- **Re-bake when** `h_far.png`/`m_far.png`, `route.json`'s georef or sun, or the forests in `game.json` change. The
  runtime needs no change unless the area or the format below changes.

## Area and format

- Area: world x -4200..4504, z -14100..1260 (17 x 30 chunks of 512 m; 466 have data, the rest are Italy or outside
  the swissALTI3D tile list and keep the far tile). Total ~11.3 MB.
- `index.json`: rect, chunk size, cell (4 m), packing, `exists` (one string per chunk row, `1` = chunk baked) and
  the coarse tile's sizes.
- `h_<cx>_<cz>.png`: heights, 131 x 131 = 129 x 129 samples (shared edges between neighbours) plus a 1-sample apron
  for normals. 16 bit in R/G like `h_*.png`: `h = (R*256 + G)/16 - 1800`, world y (lake = 0).
- `m_<cx>_<cz>.png`: 65 x 65 masks at 8 m, sample centres on the chunk's grid lines: R ambient occlusion
  (horizon-based, 12 directions out to 400 m), G sun (shadow march along `route.sunDir` out to 6 km),
  B forest (`uMaskKind = 2`).
- `h_coarse.png` (545 x 961, 16 m) / `m_coarse.png` (273 x 481, 32 m): the whole area, for distant rings and for
  ground queries before a chunk arrives.
- Heights blend into the far tile over 200 m at the area's edge and over 150 m next to missing data, so the far tile
  meets them without a step. swissALTI3D minus the far tile: median 0.1 m, 5-95 % -3.3..3.7 m.

## Runtime (src/game/terrain/PlayTerrain.ts)

- Rings around the player: 4 m chunks within 700 m, 8 m to 1.6 km (both from chunk PNGs), 16 m blocks of 4 x 4
  chunks from the coarse tile beyond, with hysteresis. Every mesh has a skirt; shared index buffers per LOD.
- Uses the far tile's terrain ShaderMaterial (`World.terrainMaterial`, sharing its uniforms) with per-chunk masks.
- The far tile sinks 80 m under the covered area (`Terrain.PLAY_SINK`, plus polygon offset) so it never pokes
  through; the near (Stellisee) and horn (Hörnli) detail tiles stay on top, the play surface easing to their
  heights at their edges.
- `Terrain.heightAt/groundAt` priority: near > horn > play > far. Without play data nothing changes.
- Hand-over is staged under a ~3 ms per-frame budget: coarse surface, distant blocks, incremental far-tile refit,
  then buildings, paths, rails, rivers and trees are re-seated on the new ground in 512 m buckets nearest first.
- After leaving Explore the play terrain stays attached (the tour then shows the same ground).

## Checks

```
node journey-tools/terrain-shots.mjs --s 13000 --name furi [--at x,z[,deg]] [--views "dist,h,deg;..."] [--tour]
node journey-tools/terrain-tour.mjs [--s 3000,9300,16100,20300]
```

Both are headless (dev server on :3001) and write to `journey-shots/terrain/`; they print settle time, hand-over
frame times, FPS (headless, indicative only) and console errors.

## Licences

swissALTI3D © swisstopo (open government data, free use with attribution); forests © OpenStreetMap contributors
(ODbL). Both are already credited on the page.

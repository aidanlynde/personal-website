# /journey: the living lithograph

A scroll journey over real swisstopo terrain, rendered live in WebGL2 as a four-ink stone lithograph. Self-contained:
nothing outside `src/app/journey/`, `src/journey/`, `public/journey/` and `journey-tools/` belongs to it. The plan and
the decisions behind it are in `JOURNEY_PLAN.md`.

## Architecture

```
journey-handoff/reference/  (git-ignored, from journey-handoff.zip)
        │  journey-tools/bake.py
        ▼
public/journey/  heights (h_*.png), masks (m_*.png: AO, baked sun shadow, forest/lake), clouds, figure, route.json
        │  src/journey/data.ts         fetch with real byte progress, decode heights to Float32
        ▼
src/journey/terrain.ts   meshes per tile (near / horn / far) and ground queries
src/journey/camera.ts    the prototype's camera path (stop-space progress 0..1) and per-aspect framing
src/journey/world.ts     scene + three passes per frame:
                           1. reflection (camera mirrored in the lake) → plates
                           2. scene → plates (MRT: ink coverage + normal/depth)
                           3. print → screen (inks on paper, misregistration, grain, line work)
src/journey/Stage.tsx    R3F canvas, loading, frame loop, window.__journey test hook
src/app/journey/         the route (noindex), DOM text and credits
```

**Plates, not colours.** Every material writes ink coverage for four plates (light, mid, shade, key) instead of
a colour. The print pass multiplies the inks onto paper, so every tone is an overprint of the four. Tints (fractions)
print as a lighter, grainy density of the same ink.

**Real data only.** The far terrain beyond the Swiss data uses Copernicus GLO-30 (the prototype's invented terrain is
replaced; see the bake log). The forest comes from the SWISSIMAGE colour below the tree line.

## Tuning

- **Inks and paper:** `src/journey/palette.ts`.
- **Light bands, snow line, depth planes, hatching, contours:** `TERRAIN_FRAG` in `src/journey/shaders.ts`. The band
  thresholds are the `light > …` comparisons, the three depth planes are set by `dist < 3200 / 9000`, and the snow
  line is the `uSnowLine` uniform (3050 m).
- **Sky bands:** `SKY_FRAG` (by elevation angle).
- **Grain, misregistration, line weight:** `PRINT_FRAG` (`crayon`, `uReg`, `edges`).
- **Style-frame variants:** `VARIANTS` in `palette.ts`.

## Re-running

```bash
python3 -I journey-tools/bake.py          # rebuild public/journey/ from the handoff (needs rasterio, pyproj, pillow)
npm run dev
node journey-tools/shots.mjs              # 5 stops × variants A/B/C × phone 1170×2532 + desktop 2560×1440
python3 -I journey-tools/sheets.py        # contact sheets + frame 0 next to the photo
```

`shots.mjs` options: `--stops 0,2 --variants A --sizes phone --out dir --tier low`. Set `JOURNEY_URL` if the dev server
isn't on port 3000. Page URL parameters for testing: `?p=0..1` (progress), `variant=A|B|C`, `t=<seconds>` (freeze
time), `tier=low|high`, `dpr=N`.

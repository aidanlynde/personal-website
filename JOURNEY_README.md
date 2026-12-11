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
        │  src/journey/data.ts         two loading stages with real byte progress, heights decoded to Float32
        ▼
src/journey/terrain.ts   meshes per tile (near / horn / far / outer) and ground queries
src/journey/camera.ts    the prototype's camera path (stop-space progress 0..1) and per-aspect framing
src/journey/world.ts     scene + three passes per frame:
                           1. reflection (camera mirrored in the lake) → plates
                           2. scene → plates (MRT: ink coverage + normal/depth)
                           3. print → screen (inks on paper, misregistration, grain, line work)
src/journey/progress.ts  scroll fraction → stop-space progress (leg lengths, rests at the stops)
src/journey/Stage.tsx    R3F canvas, loading, print-run intro, Lenis scroll, camera easing, altimeter,
                         window.__journey test hook
src/app/journey/         the route (noindex), DOM text and credits
```

**Plates, not colours.** Every material writes ink coverage for four plates (light, mid, shade, key) instead of
a colour. The print pass multiplies the inks onto paper, so every tone is an overprint of the four. Tints (fractions)
print as a lighter, grainy density of the same ink.

**Loading.** Stage 1 is what frame 0 needs: route, near and far terrain, clouds, figure (about 4.9 MB on the high
tier, 3.6 MB on the low one). The canvas starts on blank paper. Stage 2 (the peak at full resolution and the coarse
outer ring, 3.5 MB high / 1.8 MB low) streams in behind the print-run intro: the light, mid, shade and key plates
print one after another, each waiting for its share of stage 2 to arrive. Scrolling hurries the intro along.

**Scroll.** The page is 900svh tall; the canvas is fixed behind it. `progress.ts` maps the scroll fraction to stop
space, giving each leg its share of the scroll (the walk to the shore is short, the valley flight long) and a short
rest at each stop. The camera eases toward that value (`Stage.tsx`, `exp(-dt·4)`). The altimeter shows the trail's
altitude: it really does drop about 900 m into the valley before the climb to the hut.

**Real data only.** The far terrain beyond the Swiss data uses Copernicus GLO-30 (the prototype's invented terrain is
replaced; see the bake log). Beyond the far tile, an outer ring 100 × 100 km of Copernicus GLO-90 (about 220 m per
texel, bent by the earth's curvature) carries the view to the horizon from the summit. The forest comes from the SWISSIMAGE colour below the tree line.

## Tuning

- **Inks and paper:** `src/journey/palette.ts`.
- **Light bands, snow line, depth planes, hatching, contours:** `TERRAIN_FRAG` in `src/journey/shaders.ts`. The band
  thresholds are the `light > …` comparisons, the three depth planes are set by `dist < 3200 / 9000`, and the snow
  line is the `uSnowLine` uniform (3050 m).
- **Sky bands:** `SKY_FRAG` (by elevation angle).
- **Grain, misregistration, line weight:** `PRINT_FRAG` (`crayon`, `uReg`, `edges`).
- **Style-frame variants:** `VARIANTS` in `palette.ts`.
- **Scroll pacing:** `LEG` and `DWELL` in `progress.ts`; scroll length is `.track` in `journey.module.css`; camera
  easing and intro speed are in `Stage.tsx`.

## Re-running

```bash
python3 -I journey-tools/bake.py          # rebuild public/journey/ from the handoff (needs rasterio, pyproj, pillow)
npm run dev
node journey-tools/shots.mjs              # 5 stops × variants A/B/C × phone 1170×2532 + desktop 2560×1440
python3 -I journey-tools/sheets.py        # contact sheets + frame 0 next to the photo
node journey-tools/film.mjs --size desktop   # frame-stepped MP4 of the intro and the scroll (also --size phone)
```

`film.mjs` sets the clock, the intro and the progress for every frame, so it records smoothly even where WebGL runs in
software (headless Chromium without a GPU); it says nothing about real frame rate.

`shots.mjs` options: `--stops 0,2 --variants A --sizes phone --out dir --tier low`. Set `JOURNEY_URL` if the dev server
isn't on port 3000. Page URL parameters for testing: `?p=0..1` (progress), `variant=A|B|C`, `t=<seconds>` (freeze
time), `tier=low|high`, `dpr=N`, `nolowclouds`. `p` and `t` also skip the intro. The hook `window.__journey` has
`setProgress`, `setVariant`, `setTime`, `setIntro`, `map(u)` (scroll → progress), `frame()` and `info()`.

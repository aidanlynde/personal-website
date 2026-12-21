# Prompt for the coding agent

Paste everything below the line into your coding agent, in the repo for aidanlynde.com, with this folder copied into
the repo root as `journey-handoff/`.

---

You are building a new standalone page, `/journey`, on my personal site. This repo is the site. The page is a
scroll-driven journey that starts at the Stellisee lake above Zermatt, looking at the Matterhorn, travels along the
lake shore, flies up the valley past Schwarzsee to the Hörnli hut, follows the Hörnli ridge to the summit, and ends on
the summit panorama. It must look like real filmed footage, not a video game, and run smoothly on any phone and any
modern browser. Later this page will grow to hold the whole site, but for now only the journey matters. Keep it
isolated from the rest of the site's code (its own route and components, `noindex`) and don't change existing pages.

Everything you need is in `journey-handoff/`. Read these fully before doing anything:
- `docs/BUILD_SPEC.md`: the technical plan and the decisions already made, with the reasons. Follow it. If you
  believe a part is wrong, say why and propose an alternative before deviating.
- `data/camera_pose.json`: the calibrated real-world pose of my photo, which defines frame 0.
- `data/route_lv95.geojson`: the route and the five stops (Lake, Shore, Base, Ridge, Summit) in Swiss LV95
  coordinates.
- `data/swisstopo/`: download lists for the swisstopo elevation (swissALTI3D) and aerial imagery (SWISSIMAGE). The
  `corridor_*` lists are the high-resolution tiles along the route. Also here: my stitched-mosaic script
  (`swisstopo_prep.py`) and the extent of my existing 5 m DEM and 2.5 m orthophoto mosaics in
  `~/Downloads/climb_terrain/`.
- `reference/photo_stellisee.jpg`: my photo, the look target. `reference/prototype/`: a working WebGL prototype with
  the right camera path and terrain shapes but unrealistic surfaces, for reference only, not to ship.
  `reference/prototype_flythrough.mp4`: what the prototype looks like.

The decided approach: the journey is rendered offline in a path tracer (Blender Cycles scripted in Python by default)
from real swisstopo data, with real forests, materials, water, volumetric clouds and atmosphere. The browser plays it
as scroll-scrubbed footage, plus seamless ambient loops at each stop so the scene feels alive (water rippling, clouds
drifting, grass and trees moving). No real-time 3D on the page.

Work in these phases. Stop and show me results at every checkpoint marked STOP. Don't start expensive downloads or
long renders without my OK.

0. **Setup.** Check the machine (CPU/GPU, RAM, disk, OS) and install or verify Blender 4.2+, GDAL/rasterio, ffmpeg and
   Node. Decide Blender vs Unreal Engine per spec section 4 and record the decision. Create `journey-pipeline/` (not
   deployed) with a README. The photo's capture time and the computed sun position are already in
   `data/camera_pose.json`.
   STOP: report the machine, the plan and the disk space needed.
1. **Data.**
   - Download the corridor tiles (start with the 400 m lists) and swissTLM3D for the area, plus Copernicus GLO-30 for
     the Italian side.
   - Build terrain tiles, de-lit orthophoto textures, material masks, forest, path and lake vectors.
   - Refine the route to the real swissTLM3D hiking path.
2. **Look development.**
   - Build the scene and render the five stop poses as preview stills (draft quality, 16:9 and 9:16 crops).
   - Show frame 0 side by side with my photo, and the other stops next to real reference photos of those places.
   - Iterate on materials, vegetation, water, sky and atmosphere until they pass the checklist in spec section 8.

   STOP for my approval. Expect more than one round.
3. **Camera and timing.** Build the camera path per spec section 5 and render a low-resolution, low-sample preview of
   the whole journey (video). STOP for approval.
4. **Final render estimate.** Measure final-quality seconds per frame and project the total time and cost, with a
   cloud-GPU option. STOP for my go-ahead.
5. **Final renders.** The journey sequence plus the five seamless stop loops, then frame interpolation and encoding
   into the device variants (spec sections 6–7).
6. **Web player.**
   - Build `/journey` per spec section 7: the WebCodecs chunked-video scrubber with image-sequence fallback, stop-loop
     crossfades, device variants, loading strategy and CDN hosting.
   - Keep the prototype's overlay UI (top bar, altimeter, stop cards) as plain HTML over the footage.
   - swisstopo credit in the page footer.
7. **QA.** Test on real devices or BrowserStack against the budgets and acceptance list in spec sections 7–8. Fix,
   then report with numbers.

Rules:
- Real data and real materials. Never invent terrain where real data exists.
- Track every third-party asset's licence in `journey-pipeline/LICENSES.md`.
- Keep large media out of git; use the CDN.
- Make every pipeline stage re-runnable with one command.
- When you report, show images and videos, not descriptions, and say plainly what still looks fake.

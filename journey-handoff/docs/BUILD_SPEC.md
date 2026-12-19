# Journey page — build specification

This is the technical plan for `/journey`: a scroll-driven trip from the Stellisee lake up the Hörnli ridge to the
Matterhorn summit that looks like real filmed footage on any phone or browser. It is written for the coding agent
working in Aidan's site repo. Read `PROMPT.md` first.

---

## 1. The core decision: pre-rendered footage, not real-time 3D

The prototype in `reference/prototype/` renders the terrain live in WebGL. The landforms are right, because they come
from real swisstopo elevation data and a calibrated camera. The surfaces look like a low-resolution game, and live
rendering can't fix that on phones:

- **Data volume.** Photoreal terrain needs sub-metre geometry and 10 cm imagery along a 16 km route. That's gigabytes
  of data, tens of millions of triangles, forests of individually modelled trees, path-traced lighting, volumetric
  clouds and real water reflections. A phone GPU in a browser can't stream or shade any of that at 60 fps.
- **Why sites like igloo.inc look so good.** They are small, art-directed scenes built by studios over months. They
  are not 16 km of real mountain.

So the journey is rendered **offline** in a path tracer at film quality and delivered as video, the same way Apple's
product pages work. The browser only has to play and scrub footage, which every phone can do. Two kinds of footage:

- **The journey sequence** is the camera move from Lake to Summit, rendered frame by frame. Scroll position maps to
  frame number.
- **The stop loops** are seamless 8-second loops rendered from the exact camera pose at each of the 5 stops. In them
  the water ripples and glitters, clouds drift, and grass moves in the wind. When the scroll settles on a stop, the
  still frame crossfades into its loop. The loop's first frame is identical to the sequence frame, so the crossfade
  is invisible and it feels like live footage. The page opens on the Lake loop, which replaces the photo.

Honest limits of this approach:

- The camera can only follow the pre-planned path. The visitor can't look around freely. That's fine for this page.
- Changing the route or the camera means re-rendering. That's why the plan has preview checkpoints before any final
  render.
- Final rendering takes many GPU hours. See section 6.

---

## 2. Source data (all real, all free)

| Data | Use | Status |
|---|---|---|
| swissALTI3D 0.5 m DEM | geometry within the route corridor | download the 30-tile list in `data/swisstopo/corridor_400m_swissalti3d_0.5m.csv`; the 72-tile 1.5 km list is the generous option |
| swissALTI3D 2 m | geometry for the whole area | Aidan already has it as the stitched mosaic (`~/Downloads/climb_terrain/dem.png`, 5 m) and can re-run `swisstopo_prep.py` to get 2 m tiles |
| SWISSIMAGE 10 cm | colour along the corridor | `corridor_400m_swissimage_0.1m.csv` (30 tiles, roughly 100–300 MB each) |
| SWISSIMAGE 2–2.5 m | colour for the whole area | Aidan already has `ortho.jpg` (2.5 m) |
| swissTLM3D (swisstopo, free) | forest polygons, single trees and hedges, lakes, streams, **the real hiking paths** (the Hörnli route and the path past Schwarzsee), buildings (Hörnli hut, Schwarzsee hotel/chapel) | download the area from swisstopo |
| Vegetation height / forest structure | realistic tree heights and density | optional: the Swiss national forest inventory's vegetation height model, if its licence allows. Otherwise use TLM forest polygons plus density from the orthophoto |
| Copernicus DEM GLO-30 (free) | terrain beyond the Swiss border (the Italian side and the far ranges) | fill the no-data areas; it is only seen from far away |
| Reference photo | look-development target and the frame-0 composition | `reference/photo_stellisee.jpg` |

Credit "© swisstopo" (and Copernicus where used) on the page. Check every third-party asset's licence before shipping
(trees, cloud VDBs, PBR materials) and record it in `journey-pipeline/LICENSES.md`.

The route in `data/route_lv95.geojson` is a least-cost line on the DEM. Replace it with the real swissTLM3D path
geometry wherever they diverge by more than about 20 m, because the real trail is visible in the 10 cm imagery and
the camera must follow it.

---

## 3. Coordinates and the frame-0 camera

- **CRS.** Everything is EPSG:2056 (LV95). Pick a local scene origin and subtract it, for example the camera at
  E 2628100 / N 1095875 / 2537.8 m. Blender loses precision at millions of metres.
- **Frame 0** comes from `data/camera_pose.json`:
  - camera at E 2628100, N 1095875, elevation 2540.73 m (2 m above ground, on the east shore of the lake);
  - yaw 237.03° clockwise from grid north, pitch +0.03°, roll −0.33°;
  - the photo's vertical FOV is 66.55° (portrait).
- **Composition check.** The Matterhorn summit (E 2617045, N 1091675, 4478.4 m) must land where it sits in the photo
  (u 0.718, v 0.374 from the top-left, in the portrait frame). Verify this in the first preview still.
- **Sun.** The photo was taken on 30 July 2026 at 15:28 CEST (13:28 UTC). At the camera
  (WGS84 ≈ 46.01384 N, 7.80144 E) the sun was at:
  - elevation 53.9°;
  - azimuth 229.5° from true north, 229.3° from LV95 grid north, which is 7.8° left of the view direction.

  So the Matterhorn is backlit by a high sun almost straight ahead. That explains the hazy blue mountain and the
  glitter on the lake toward the camera. Use this exact sun (Blender's Sun Position add-on or pvlib) for the whole
  journey. It is a continuous afternoon, so a fixed sun is fine over the roughly one-hour fictional ascent. Values are
  in `data/camera_pose.json` → `sun`.

---

## 4. Scene build (Blender 4.2+ recommended; Unreal Engine 5 is an equal alternative)

Blender is recommended because the agent can script it end to end in Python (`blender -b -P script.py`), it is free,
and Cycles renders on Apple Silicon (Metal) and on NVIDIA GPUs (OptiX). Unreal Engine 5 (Lumen and Nanite, Megascans,
Cesium for Unreal or Landscape import) can look excellent and render faster. It is harder for an agent to drive
headlessly, but it's a valid choice if Aidan prefers it. Decide in Phase 0 and record why.

### 4.1 Terrain
- **Tiled meshes.** 0.5 m DEM in the corridor (decimate adaptively: full resolution within about 150 m of the camera
  path, reduced with distance), 2 m in the mid field, 10–30 m for the far horizon. Skirts or stitching so no cracks
  are ever visible from the path.
- **Micro-displacement.** Close to the camera, add detail (rock strata, scree, ridge-crest blocks) through material
  displacement driven by scanned PBR height maps. Use adaptive subdivision in Cycles, or real geometry, so the Hörnli
  ridge reads as broken rock and not smooth 0.5 m facets.
- **Rock outcrops.** Where the camera is within about 50 m of the ridge, place hand-picked scanned rock meshes, or
  displaced cards, along the crest. This is what sells the climb.

### 4.2 Surface materials (the key to realism)
The orthophoto is the macro colour: everything must keep its real colour pattern as seen from a distance. Close up,
real material detail takes over.

1. **De-light the orthophoto.** SWISSIMAGE has the flight-time sun and shadows baked in. Reduce the baked shading
   (e.g. divide by a shading estimate from the DEM at the flight's sun angle, or apply a large-radius
   luminance-flattening), so the path tracer's own sun produces the shadows.
2. **Material masks** from the orthophoto colour, slope, elevation, aspect and swissTLM3D land cover:
   - meadow (August alpine meadow: dry yellow-green and brown, not lawn green);
   - scree, rock (dark grey-brown gneiss and greenschist), snow and firn, glacier ice;
   - water, path, built.
3. **Tiling-free PBR materials per class** (scanned: Poly Haven CC0, or Megascans if the licence fits). Use
   stochastic or hex tiling and 2–3 scale layers to hide repetition. Blend by mask and by camera distance: the
   orthophoto tint dominates beyond about 300 m, the scanned detail dominates up close, and the orthophoto colour
   always modulates the hue.
4. **Snow:** subsurface scattering, blue in shade, sparkle. **Glaciers:** crevasses from the orthophoto, an icy
   specular response.

### 4.3 Vegetation
- **Forest.** Real stands (Zermatt's forests are mostly European larch and Swiss stone pine, up to about
  2,200–2,300 m) scattered from the swissTLM3D forest polygons, with density from the orthophoto canopy and heights
  from the vegetation height model if available. Use high-quality tree assets with wind animation for the loops,
  several variants each, and switch to lower levels of detail with distance.
- **Grass.** Alpine meadow grass and flowers (sparse, short, tufty, wind-animated), scattered only within the visible
  near field of the walking and low parts of the path, plus distance-faded micro-detail elsewhere.
- **Small rocks and boulders.** Scatter on scree and meadow by slope and by orthophoto brightness.

### 4.4 Water (Stellisee)
- **Shape.** The real lake outline from swissTLM3D, with the bed sculpted from the DEM so the shallow edges show.
- **Surface.** A real water shader: transmission with depth absorption toward a teal tint, Fresnel reflections, and
  wind ripples from an animated wave texture or ocean modifier, so the loops get moving ripples and sun glitter.
- **The Matterhorn reflection.** This is what Stellisee is famous for: in calmer patches the mountain reflects. Use
  the reference photo for the amount of ripple.
- **Shore.** Wet stones and grass overhanging the water.

### 4.5 Sky, clouds and atmosphere
- **Sky.** A physical sky (Nishita/Hosek or equivalent) with the sun from section 3, plus aerial perspective (a
  volume or mist pass) tuned so the far ranges fade to the pale blue-grey of the photo.
- **Clouds.** Volumetric cumulus (VDB clouds or procedural volumes) arranged to resemble the photo's sky for frame 0,
  drifting slowly in the loops. The camera passes near or through cloud during the ridge section.
- **Summit.** Wind-blown spindrift particles near the summit in the Summit loop.

### 4.6 Colour pipeline
- Render in the AgX view transform. Export 16-bit EXR or PNG masters.
- Grade in a final pass to match the reference photo's contrast and saturation at frame 0, then keep that grade
  consistent along the journey.

---

## 5. Camera path and timing

- **Base path.** `data/route_lv95.geojson`: the LineString, plus Point features for the stops Lake, Shore, Base
  (Hörnli hut), Ridge and Summit, and a spot for Aidan's cutout. Refine it to the real TLM trail.
- **Camera rules.** These come from the prototype, where they worked:
  - **Lake → Shore:** walking. Eye height 1.7 m, gentle bob, follows the shore path; the lake and mountain stay in
    view.
  - **Shore → Base:** drone flight. Climb to 120–250 m above ground, fly up the valley past Schwarzsee toward the
    Hörnli hut with the peak ahead, over forest.
  - **Base → Ridge → Summit:** follow camera 30–40 m above and about 60 m behind the climber on the crest, so the
    summit block sits in the upper third and the drop on both sides shows. Optionally go lower (8–15 m) where the
    crest is detailed enough.
  - **Summit:** hover about 30 m above the top, then a slow turn out over the panorama toward the lake side.
- **Smoothness.** Smooth curves (Bézier or Catmull–Rom), no jerks, and never clip terrain or trees. Add a line-of-sight
  check.
- **Timing.** About 720 rendered frames for the whole journey, split roughly as:

  | Segment | Share of frames |
  |---|---|
  | Lake → Shore | 15% |
  | Shore → Base | 35% |
  | Base → Ridge | 25% |
  | Ridge → Summit | 15% |
  | Summit reveal | 10% |

  Use frame interpolation (RIFE or Google FILM, both open source) to double to about 1,440 for desktop smoothness, and
  check interpolation artefacts on the trees.
- **Stop poses.** The five stop frames are exact poses, and each loop is rendered from that pose.

---

## 6. Rendering

- **Master format.** A square safe-area composition (e.g. 2400×2400) so one render can be cropped to 16:9 desktop,
  9:16 phone portrait and 4:3 tablet. Keep the subject inside the central safe zone, and check every stop pose in all
  three crops.
- **Draft passes.** Use EEVEE or Cycles at low samples and half resolution for the previews, which are the approval
  checkpoints.
- **Final passes.** Cycles with adaptive sampling and the OpenImageDenoise/OptiX denoiser, plus motion blur matched to
  the scroll speed (a short shutter).
- **Compute.** The cost is significant. Measure seconds per frame on Aidan's Mac at final quality on the five stop
  poses and report the projection *before* the full render:
  - journey: about 720 frames;
  - loops: 5 × 192 frames;
  - plus any re-renders.

  If it's more than about a day, propose a rented cloud GPU (e.g. RTX 4090 or A100 instances) or a render farm, with
  the estimated cost. Don't start a multi-day render without Aidan's OK.
- **Loops.** Make the loops seamless: periodic noise and wave phase, clouds that drift and wrap, or a crossfade of the
  last 1 s.

---

## 7. Web delivery (`/journey` page)

The page is a separate route, isolated from the rest of the site: its own components, no shared layout side effects,
and `noindex` until launch.

- **Player.** A full-screen `<canvas>` (or `<video>`) bound to scroll.
  - **Primary:** journey frames encoded as short-GOP video chunks (H.264 for compatibility, plus HEVC/AV1 variants
    where supported, with a keyframe every 6–12 frames, one chunk per segment). Demux with mp4box.js and decode with
    WebCodecs (`VideoDecoder`), keep a small cache of decoded frames around the scroll position, and draw to the
    canvas.
  - **Fallback** (no WebCodecs, or low memory): a WebP/AVIF/JPEG image sequence at reduced frame count and
    resolution, preloaded progressively (every 8th frame first, then fill in).
  - Benchmark both on real devices and keep whichever is smoother.
- **Stop loops.** Muted `autoplay playsinline loop` videos. When scroll velocity is about 0 near a stop, crossfade from
  the canvas frame to the loop; when scrolling resumes, crossfade back.
- **Variants per device.**

  | Device | Variant |
  |---|---|
  | Phone portrait | 720×1280 (1080×1920 on high-DPR phones with good bandwidth) |
  | Desktop | 1920×1080 (2560×1440 option) |
  | Tablet | 4:3 |

  Choose by viewport, DPR, `navigator.connection` and `deviceMemory`. Respect `prefers-reduced-motion` by showing the
  stop stills with a simple fade between stops.
- **Loading.**
  - Show the Lake stop still immediately: it is the LCP image, a preloaded AVIF of about 150 KB.
  - Start the Lake loop as soon as it has buffered.
  - Stream journey chunks in order.
  - Show unobtrusive progress.

  Never block scrolling. If frames aren't ready, show the nearest decoded frame.
- **Hosting.** Don't put the media in the git repo or serve it from Vercel functions. Use a CDN or object storage
  (Cloudflare R2 with a custom domain, Bunny, or Mux) with long cache headers and byte-range support.
- **Budgets** (cold load, mid-range phone on 4G):

  | Metric | Target |
  |---|---|
  | First frame visible | under 2.5 s |
  | Lake loop playing | under 4 s |
  | Scrolling | smooth (no frame-time spikes over 50 ms) on an iPhone 12-class device |
  | Total mobile media for the whole journey | about 60 MB or less, streamed, not all up front |
  | Desktop | 150 MB or less |
- **Overlay layer.** Keep the existing cards, altimeter and top bar from the prototype as plain HTML over the canvas,
  to be redesigned later. Aidan's cutout (`reference/aidan_cutout.png`) at the Shore stop is optional and can be
  composited in the render instead. It'll be revisited later with the site content.

---

## 8. Quality bar and acceptance

The goal is that a viewer would believe it's real footage. At each checkpoint, show Aidan side-by-side comparisons
with the reference photo and with real photos of the same places (search for "Hörnli ridge", "Schwarzsee Zermatt",
"Stellisee").

A stop fails review if any of these show:
- visible texture tiling, smeared orthophoto pixels, or stretched texels on steep faces;
- flat or plastic lighting;
- lawn-green grass;
- lollipop or billboard trees up close;
- water without depth or Fresnel;
- missing aerial perspective;
- polygon facets on the ridge.

Acceptance:
1. Frame 0 matches the reference photo's composition: summit position within 1% of frame size, and similar colour
   and contrast.
2. All five stop stills and loops are approved by Aidan.
3. The full journey plays smoothly on: iPhone (Safari), Android (Chrome), desktop Chrome, Safari and Firefox.
   Test on real devices or BrowserStack, and record the results in `journey-pipeline/QA.md`.
4. Performance budgets in section 7 are met (measure with Lighthouse plus the Performance panel on throttled mobile).
5. The pipeline is reproducible. `journey-pipeline/README.md` documents every step, and it must be possible to
   re-render after a camera change with one command per stage.

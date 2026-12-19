# /journey: Phase 0 plan (living lithograph)

Replaces the Blender video plan in `journey-handoff/PROMPT.md`. The handoff data, camera and route stay the
foundation. `JOURNEY_README.md` (architecture and tuning) will be written from this plan as the build lands.

## What recon found

- **Site.** Next 14 App Router, React 18, Tailwind, deployed on Vercel. Pages live under `/routes/*`. The homepage
  section cards link to `/routes/consulting`, `/routes/tools` and `/routes/travel`; Products is "Coming soon" with no
  page yet. `src/middleware.ts` only matches `/training`, so `/journey` is unaffected. The root layout's
  `globals.css` puts `display:flex; align-items:center` and Arial on `body`. `/journey` works around this inside its
  own root element instead of editing the global file.
- **Prototype** (`journey-handoff/reference/prototype/web/`, not `prototype_web/` as the pivot prompt says). Raw
  WebGL2 in one `index.html`. Worth porting:
  - `camAt()`: arc-length camera, eye height by section (1.8 m walk → 180 m drone → 8 m plus a 30–40 m follow cam on
    the ridge), look-ahead blend toward the summit, pitch caps, the summit turn, and terrain-clearance and
    line-of-sight guards.
  - `trailSmooth`, `heightAt` / `groundAt` over the three tiles, and the lake flood-fill mask.
  - `tiles.json` (camera-aligned frame, lake level y = 0, sun direction, georef) and `trail.json` (959 points, stops
    0 / 0.0144 / 0.8679 / 0.9339 / 1, the Aidan spot).
  - The cloud silhouettes in `plates/` with their photo UV boxes.
- **Heights** are RGB-packed (`(R·65536+G·256+B)/100 − 1000`): far 2048×2390 (8.8 MB), horn 1500×1800 (3.9 MB),
  near 1024² (1.3 MB). The colour orthophotos aren't needed: flat inks replace them, which saves about 4.5 MB.
- **Gap: the Italian side.** The prototype's far tile fills the no-data area beyond the Swiss DEM with *procedural*
  ridged terrain. It's only seen far away, but it's invented. Copernicus GLO-30 is reachable from here, so I'll swap
  in the real data during asset baking.
- **Gap: forests.** There's no swissTLM3D in the package, and swisstopo's server is blocked from this machine.
- **Browser here.** Headless Chromium has WebGL2 through SwiftShader, which is software rendering. Good enough for
  reproducible screenshots, but it says nothing about frame rate, so performance has to be measured on real devices.

## Files

```
src/app/journey/
  layout.tsx            route-only: metadata (robots noindex), route font, no shared layout changes
  page.tsx              server component: all card/label text as real DOM, text summary, credit;
                        dynamic(() => import('@/journey/Stage'), { ssr: false })
  journey.module.css    everything scoped under the route's root element
src/journey/            self-contained module, imported only by the route
  progress.ts           the single progress store (0..1), fed by Lenis; read by camera, inks, cards, sound
  camera.ts             TypeScript port of the prototype's camAt / trailSmooth / groundAt + per-aspect FOV/offset
  terrain/              heightmap → mesh per LOD tile and device tier; terrain.glsl (banded Lambert, snow rule,
                        baked AO/shadow, triplanar hatching, contours)
  sky/ clouds/ lake/    flat sky bands; cut-paper cloud cards at 3 depths and real altitudes; lake shader
                        (ripple lines + posterized mirrored reflection)
  figure/               flat two-ink print of the cutout at the trail's Aidan spot
  post/PrintPass.ts     depth+normal edge lines, ink separation into 4 plates, misregistration,
                        noise-dilated ink edges, paper fibre + grain (reduced-res where the style allows)
  intro/PrintRun.tsx    plates print in yellow → orange → blue → black, driven by real load progress
  ui/                   museum-label cards, elevation counter, hint, sound toggle (Phases 2–3)
  tier.ts               device tier: DPR cap 1.5 → 1.0 when frames run over 20 ms, mesh resolution, which tiles
public/journey/         baked runtime assets only (small; listed below)
journey-tools/
  bake.py               reference/ → public/journey/: 16-bit height PNGs per tier, Copernicus fill for Italy,
                        AO and fixed-sun shadow masks from the DEM, cloud silhouettes, posterized figure plate
  shots.mjs             Playwright: 5 stops × variants × {1170×2532, 2560×1440} → journey-shots/
JOURNEY_README.md       architecture, palette/band tuning, how to re-run bake.py and shots.mjs
```

**Data flow:** scroll → Lenis → `progress` → `camAt(progress)` sets the camera. The same `progress` drives the
shader uniforms (contour strength, ink states), the DOM cards and the sound. The print-run intro reads asset-load
progress, not a timer.

## Transfer budget before first interaction (target under 8 MB)

| Asset | Estimate |
|---|---|
| JS: three + fiber + lenis, tree-shaken, gzipped | ~250 KB |
| Near heights, 16-bit PNG | ~1 MB |
| Far heights, downsampled to ~1024 wide | ~1.5 MB |
| Horn heights (desktop tier full-res; phone tier half-res, ~0.8 MB) | ~3 MB |
| Baked AO + shadow masks, 2 channels, 8-bit | ~1.5 MB |
| Clouds, figure, paper texture | ~0.5 MB |
| **Total** | **~7–8 MB desktop, ~5 MB phone** |

The horn and far tiles stream behind the intro. This is tight, so I'll measure it in Phase 1 and report the real
number.

## Phase 1 deliverable

All five stops rendered in variants A (four inks), B (two inks: blue + orange) and C (four inks with strong
contours), at phone 1170×2532 and desktop 2560×1440. That's 30 screenshots from `journey-tools/shots.mjs`, plus a
side-by-side of frame 0 with the photo.

# journey-pipeline

The offline pipeline that turns swisstopo data into the footage for `/journey`. It is not deployed: nothing here is
imported by the Next.js app. The inputs live in `../journey-handoff/`. Read `docs/BUILD_SPEC.md` there first.

Large outputs (`work/`, `cache/`, `renders/`) are git-ignored and synced to object storage.

## Stages (one command each)

| # | Stage | Command | Status |
|---|---|---|---|
| 0 | Set up the env and verify tools | `./setup.sh` | done |
| 0b | CPU/GPU render benchmark | `.venv/bin/python bench_cycles.py -- 64` | done (see below) |
| 1 | Download the data | `make data` | not started |
| 1 | Build terrain, textures, masks and vectors | `make terrain` | not started |
| 1 | Refine the route to the TLM trail | `make route` | not started |
| 2 | Build the scene and render stop stills | `make stills` | not started |
| 3 | Camera path and preview video | `make preview` | not started |
| 4 | Final-quality timing and estimate | `make estimate` | not started |
| 5 | Final render, loops, interpolation, encoding | `make final` | not started |

## Tools (verified 2026-12-04)

Blender 5.3.0 as the `bpy` module (Cycles), GDAL 3.12 via rasterio 1.5, pyproj 3.8, ffmpeg 6.1, Node 22.
Decisions and their reasons are in `DECISIONS.md`, licences in `LICENSES.md`.

## Benchmark (Phase 0 container, 4 vCPU Xeon @ 2.3 GHz, no GPU)

`bench_cycles.py` renders a 1M-quad displaced terrain with a Nishita sky, a sun and a thin volumetric haze, at
1280×720 with 64 samples and OIDN: **30.5 s per frame**. The real scene (2400×2400, forests, volumetric clouds, water,
256+ samples) will cost one to two orders of magnitude more per frame, so this machine can't do the final renders.

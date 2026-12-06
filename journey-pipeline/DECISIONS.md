# Decisions

## D1. Blender (Cycles), not Unreal Engine 5. Decided in Phase 0 on 2026-12-04.

- The whole pipeline has to be scriptable headless with one command per stage (spec §8.5). Blender runs as a
  Python module (`bpy` from PyPI) or as `blender -b -P`. UE5 needs a GPU editor session, and Cesium/Landscape
  import and Movie Render Queue are hard to drive from an agent.
- Cycles renders on CPU, NVIDIA (OptiX/CUDA) and Apple Silicon (Metal) from the same .blend file, so drafts can run
  anywhere and finals can move to rented NVIDIA GPUs without changing the scene. UE5 would need a Windows or Linux
  GPU machine for every step.
- Licences: Blender is GPL and its output is unrestricted. UE5 is free under a revenue threshold but adds
  EULA terms for Megascans and other Fab content.
- Trade-off accepted: UE5 (Lumen/Nanite) would render faster. Cycles is slower but path-traced, which suits the
  "real footage" bar, and the cost is handled by renting GPUs (Phase 4).

## D2. Where each stage runs. Agreed with Aidan on 2026-12-06.

| Stage | Machine | Notes |
|---|---|---|
| Data prep (Phase 1) | Aidan's MacBook Pro (Apple M5, 16 GB, ~116 GB free) | Free; data stays local; deletable after encoding |
| Look-dev and preview renders (Phases 2–3) | Aidan's Mac (Cycles on Metal) | Fast enough for drafts |
| Timing test (Phase 4) | Both Macs and the friend's PC | Measure the heaviest frames, including peak VRAM |
| Final renders (Phase 5) | Friend's PC: RTX 3080 Ti (12 GB VRAM), Ryzen 9 5950X, 32 GB RAM | **Daytime only**, never overnight (it's in his room) |
| Overnight renders | Aidan's Mac | Can share the frame list with the PC |
| Hosting the finished footage (Phase 6) | Cloudflare R2, free tier | Not Railway (no CDN, billed egress, shares the backend) |

What follows for the render tooling:
- **VRAM budget:** the scene must fit in about 10 GB on the GPU (leaving headroom on the 12 GB card), checked on the
  heaviest frames in Phase 4. The 16 GB Mac uses the same budget.
- **Daytime sessions:** the render command takes a time limit (e.g. `--hours 8`), stops cleanly between frames, skips
  frames already on disk and resumes the next day. Stopping it any time loses at most the frame in progress.
- **Shared frame list:** the PC and the Mac can work through the same frame list in parallel without clashing.
- **Portable bundle:** one folder (the .blend file with packed or relative assets, the render script and a
  one-page guide) that copies to Windows and runs with one command.
- **Fallback:** if the measured total is too long, rent a cloud GPU for the remainder, or shorten the stop loops.

## D3. Blender version

Blender 5.3 (bpy 5.3.0) rather than the 4.2 LTS the spec names, because 4.2's bpy wheel needs Python 3.11 and the
Blender download site is blocked from the container. 5.x is a superset for everything the spec uses (Cycles,
adaptive subdivision, Nishita sky, AgX, OIDN). If a render node runs a Blender binary, pin it to 5.3 too.

## D4. Full Blender pipeline, confirmed by Aidan on 2026-12-06.

Alternatives considered and rejected: Google Earth Studio (tested by Aidan, judged not good enough), stock or drone
footage (not continuous), and live 3D tiles in the browser. The whole journey is rendered in Blender Cycles, with
final renders on the friend's RTX 3080 Ti in daytime sessions, however long that takes.

Stops and scroll speed are set in the web player, so they stay adjustable after rendering. The camera path and the
per-stop loops are baked in. Stop loops are optional per stop and can be faked in the browser if render time runs
short.

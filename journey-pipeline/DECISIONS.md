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

## D2. Where each stage runs. Proposed; waiting for Aidan.

The Phase 0 machine is a cloud container with 4 Xeon vCPUs, no GPU, 15 GB RAM and about 58 GB free disk. It is
ephemeral: anything not pushed or uploaded is lost.

- Data prep (Phase 1): OK here once the network allows data.geo.admin.ch. Outputs must be synced to object
  storage (proposed: Cloudflare R2, the same bucket as the CDN media) so they survive the container.
- Look-dev previews (Phases 2–3): possible here with Cycles on the CPU but slow (EEVEE needs a GPU and won't
  start here). Better on Aidan's Mac (Metal) or on a rented GPU.
- Final renders (Phase 5): a rented GPU or a render farm only.

## D3. Blender version

Blender 5.3 (bpy 5.3.0) rather than the 4.2 LTS the spec names, because 4.2's bpy wheel needs Python 3.11 and the
Blender download site is blocked from the container. 5.x is a superset for everything the spec uses (Cycles,
adaptive subdivision, Nishita sky, AgX, OIDN). If a render node runs a Blender binary, pin it to 5.3 too.

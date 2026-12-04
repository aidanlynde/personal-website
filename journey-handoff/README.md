# journey-handoff

The handoff package for the `/journey` page on aidanlynde.com: the scroll-driven, photoreal trip from Stellisee up
the Hörnli ridge to the Matterhorn summit.

**How to use it**
1. Copy this folder into the root of your site repo as `journey-handoff/`. Keep `reference/prototype/` out of the
   deploy; your agent can move it.
2. Open your coding agent in the repo and paste the text from `PROMPT.md` (everything below the line).
3. The photo's capture time (30 Jul 2026, 15:28) and the exact sun position are already in
   `data/camera_pose.json`.

**What's inside**
- `PROMPT.md`: the instructions for the coding agent.
- `docs/BUILD_SPEC.md`: the full technical plan, covering why it's pre-rendered, the data, the scene build, the camera,
  rendering, web delivery and the quality bar.
- `data/camera_pose.json`: the solved real-world camera of your photo (LV95 position, yaw, pitch, roll, field of view),
  plus the capture time and the sun position.
- `data/route_lv95.geojson`: the route and the five stops in Swiss coordinates.
- `data/swisstopo/`: your full download lists, the high-resolution corridor subsets (30 or 72 tiles instead of 298),
  the mosaic script and the extent of your existing mosaics.
- `data/photo_skyline_v.npy`: the photo's traced skyline (used for the calibration).
- `reference/`: your photos, the cutout of you, the WebGL prototype (code plus data) and its flythrough video.

**What to expect**
- **Your time.** Several review rounds at the look-development stage.
- **Rendering cost.** A real decision. The agent measures the cost before rendering, and a cloud GPU may be needed for
  the final render.
- **The result.** Footage that streams and scrubs on any phone.

# Explore mode: the Zermatt game

The scroll journey (/journey) stays the default experience everywhere. On desktop, an **Explore** button (or `E`)
drops you into the same printed world at the spot the tour is showing, as a small free-roam game: walk, mountain
bike (summer), ski (winter), ride the real lifts, climb the Hörnli ridge and paraglide off the top. The journey's
content lives at checkpoints in the world; a minimap and a quick-travel map make every card one click away. `Esc`
flies you back into the tour at the matching chapter. Phones get the tour, and Explore explains it needs a computer.

Tone: an indie game in the lithograph style, not a simulator. Low-poly, flat inks, ink outlines, arcade physics that
feel right rather than realistic, no score pressure. References: Lonely Mountains: Downhill (bike feel, ride
anywhere, trails are faster), A Short Hike (exploration, gliding, the peak always in view), Grand Mountain Adventure
(lifts and pistes), Steep (map and sport switching), Bruno Simon's portfolio (content as places in the world), Slow
Roads (calm, almost no HUD).

## Experience

- **Entering**: from any point in the tour the camera comes down from the drone shot to a chase camera behind your
  figure on the trail, in one continuous move (1.6 s, no cut, no fade). A short controls card shows the first time.
- **Leaving**: `Esc` or "Back to tour": the camera rises and flies to the tour's camera at the trail point nearest
  you, and the page scrolls to match. Never a fade.
- **Quick travel** (map, `M`): pick a checkpoint and the camera hops there on an arc over the map (1.2-3.2 s).
- **Checkpoints** (content): arriving within the radius opens that chapter's card (same content as the tour);
  walking away closes it. First arrival shows "Discovered". All are travelable from the start, so no content is
  ever locked; undiscovered ones read as such on the map.

| Checkpoint | Real place | Chapter (card) |
|---|---|---|
| Stellisee | the lake (tour start) | about: who I am |
| Zermatt | St. Mauritius church square | projects: what I build |
| Furi | the gorge suspension bridge | videos |
| Schwarzsee | Maria zum Schnee chapel | tools |
| Hörnli Hut | the hut, 3260 m | travel: where I have been |
| Matterhorn | the summit, 4478 m | summit: Lynde Engineering, what we work on and sell |

## Activities

| | How to start | Controls | Feel |
|---|---|---|---|
| **On foot** | default | WASD/arrows walk (camera-relative), Shift run, Space hop | slopes over ~38° slide you; deep water stops you |
| **Mountain bike** (summer) | `Q` anywhere below ~3000 m without snow | W pedal, S brake, A/D steer, Shift tuck/sprint, Space bunny hop | gravity along the slope, trail grip and low rolling resistance, meadow slower, scree rough; airtime off lips; crash on hard landings or head-on hits, respawn on the trail a moment back |
| **Skiing** (winter) | `Q` anywhere on snow | A/D carve, S skid/brake (hockey stop), Shift tuck, Space hop, W skate on the flat | carving vs skidding by ski angle; groomed pistes fast, powder slower; tuck faster but wider turns |
| **Lifts** | `F` at a lift station (open this season) | none (Space skips ahead) | sit in the real cabin/chair along the real cable, cinematic camera, real ride compressed to ~15-25 s |
| **Climb** | `F` at the Hörnli Hut | W/S up and down the Hörnligrat, Shift faster | roped pair, hand-over-hand; on a rail along the real route; camera off the ridge so the face never fills the frame |
| **Paraglide** | `F` at a takeoff: the summit, Rothorn, Gornergrat, Riffelberg | A/D bank, W speed bar, S brakes / flare | trim 37 km/h, sink 1.3 m/s, glide ~7 (game-tuned), bank lag ~0.6 s, ridge lift on windward slopes, a few thermals marked by circling birds; land by flaring under 2 m/s; touching down puts you on foot |

`Q` toggles foot <-> the season's sport. The season toggle stays available: switching season while riding swaps
the bike for skis (or back). `R` respawns at the last safe point. `M` map. `Esc` closes the map / card, then leaves.
Mouse drag orbits the camera (it recentres after ~2 s); no pointer lock. Gamepad (standard mapping): left stick,
RT pedal / speed bar, LT brake, A hop, X interact, Y switch, View map, Menu back, right stick orbit.

## World and data

- **Frame**: world metres, x/z horizontal, y up, Stellisee surface y = 0 (altitude = y + 2537.8). Georef in
  public/journey/route.json (`georef.world_to_lv95`). Yaw 0 faces -z and grows turning right (src/game/types.ts).
- **Terrain today**: near tile (Stellisee, 1.4 m), horn tile (summit, 2 m), far tile (24 x 28 km, ~23 m samples,
  meshed at ~40 m), outer ring. The valley and Schwarzsee are far-tile only: too coarse to ride on.
- **Play terrain (new)**: swissALTI3D 2 m (swisstopo open data) baked to 4 m height chunks over the play area
  (x -4200..4400, z -14100..1100 world metres, about 8.6 x 15 km), streamed around the player with LOD rings and
  blended into the far tile; heights also drive the physics (`Ground`). Italy (south of the border) keeps the far tile.
- **Game data (new)**, public/journey/game.json from OpenStreetMap (ODbL, already credited on the page): ski pistes
  (piste:type=downhill with difficulty, ref, name, areas), MTB trails (mtb:scale, route=mtb: Sunnegga, Riffelberg,
  Moos, Blauherd trails), aerialways with real durations and seasons, the Gornergrat rack railway, land cover
  (forest, scree, bare rock, glacier, water, meadow) for surface grip and the map; hand-placed paraglider takeoffs and
  the landing meadow behind Zermatt station (OSM has none here).
- Existing: osm.json (buildings, lifts, rail, water, pois, footpaths, the trail), route.json trees.

## Architecture (src/game/)

```
types.ts          shared contracts: Ground, Trails, Obstacles, InputState, PlayerState, AvatarPose, CamView, Checkpoint
store.ts          gameStore (HUD state, React via useGame), live (per-frame numbers), commands (HUD -> game)
Game.ts           the loop: modes tour/entering/explore/leaving, camera hand-over, quick travel, checkpoints
view.ts           blendViews / hopLift: one continuous camera move between any two views
input.ts          keyboard, mouse-drag orbit, gamepad
player/           Player + one controller per activity (foot, bike, ski, lift, climb, glide), fixed 120 Hz step
camera.ts         chase camera per activity (springs, look-ahead, speed FOV, terrain collision, orbit + recentre)
avatar/           hand-built figures and gear, animated from AvatarPose, writing the print's plates
trails/           game.json loader, Trails (spatial index, surfaces), Obstacles (buildings, trees, water), markers
terrain/          play-area height chunks: streaming, LOD meshes, Ground over them
checkpoints.ts    the content places
ui/               GameHud (Explore button, HUD, minimap, map + quick travel, cards, controls, prompts, toasts)
```

- The Stage calls `game.update(dt, time, tourCam)` every frame; it returns null in tour mode, else a `GameFrame`
  ({view, k, lift}) that `World.render(..., frame)` blends with the journey camera (k 0..1).
- World additions: `world.gameLayer` (THREE.Group drawn into the plates), `world.sunDir`.
- Every scene material writes two targets (shaders.ts header): plates (sage, pine, slate, ink coverage) and geo
  (view normal + linear depth). The print pass draws the ink outlines from geo, so solid meshes get outlined for free.
  Only four inks; there is no orange or red. Lines and markers use MaxEquation blending and geo w = -60000 (no outline).
- The HUD never touches the world: it sends `commands` and reads `gameStore` / `live`.
- Testing: `window.__journey.game` is the Game; `node journey-tools/game-smoke.mjs --s <metres> --keys "KeyW+ShiftLeft:3000,KeyA:500"`
  enters, drives, screenshots into journey-shots/game/, leaves, and prints console errors.

## Performance

60 fps on an M-series laptop at 1440p. Terrain chunks: LOD0 4 m within ~700 m, LOD1 8 m to ~1.6 km, LOD2 16 m
beyond, far tile past the play area. Height chunks stream in (~30-60 KB each); the initial explore load stays under
~2 MB. Physics is O(1) per step (heightfield, spatial hash). No physics engine.

## Out of scope for this build

Touch controls, multiplayer, scores and leaderboards, audio (hooks left for later), procedural foliage beyond the
existing trees.

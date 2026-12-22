# Journey delivery plan · start here

> **Resume note** · Local branch `claude/nice-fermi-15b9ek`. Use the latest local Journey commit. The summit playtest entry below supersedes the earlier jump challenge tasks. Read the log at the bottom before picking work. The first priority is a visitor finding Aidan’s work, then having an interesting first minute on the mountain. Keep the printed Alps and quiet exploration. Leave race expansion parked.

This is the execution order for the current pass. GAME_PLAN.md describes the original architecture. JOURNEY_PLAYTEST.md records earlier behavior, including bugs already fixed. Check the current build before treating those as open issues. The ordinary homepage and /journey are separate routes. Keep the homepage intact.

## Run and resume

1. In the same checkout run `git status -sb` and `git log -5 --oneline`. Preserve existing changes. These checkpoints are local. A different machine needs the commits transferred first. Avoid checking out an older remote over this work. Leave archived Blender work alone.
2. Use the repo Node environment and existing dependencies. Start `npm run dev -- --hostname 127.0.0.1 --port 3001` if needed. Open http://127.0.0.1:3001/journey in a WebGL-capable desktop browser. Verify Winter on load and switch to Summer. Tour scrolls. E opens Explore, Esc closes a reader or returns to Tour, M opens the map, H shows controls, Q changes sport, WASD moves. A fine pointer and width of at least 520px enable play. On touch, test chapter access instead.
3. Pick one unchecked task, inspect the named files and reproduce first. Make a focused change, run the checks below, play it, record what changed and what remains, and commit only relevant paths. Check the local HEAD and working tree before handing off. No model needs to redeploy, rebake terrain, change dependencies or add a backend for these tasks.
4. **Usage** · At handoff planning the account meter showed 80% weekly and 90% five-hour remaining. This is a snapshot shared across tasks. Recheck the provider meter at milestones. If low, finish the current safe slice, log failing checks and commit. Do not spend a reset or buy credits. No secrets or account IDs in the log.

## Findings from the visitor pass

- At 765 × 725 the first screen explains Aidan’s role beautifully. The most obvious interaction is Explore. I could not jump straight to work or contact from that opening. The document measured roughly 86 viewport heights. A wheel burst from 2.6 to 6.8 screens left me looking at scenery at both ends. I had to reverse to 4.3 to read About. The chapter ticks give little hint of the time commitment.
- Entering Explore on About correctly paused and displayed About, but I had to dismiss the same information I had just read. Preserve the explicit reader on arrival requested by Aidan. Give it a useful next step and a clear dismissal. The six section buttons are worth keeping.
- Walking the lake offered a dashed line and a pole. Cycling brought me right up to it. The map put Projects 4.3 km away and Contact 11.8 km away. At 22 km/h even a straight trip to Projects would take almost 12 minutes. A minimap by itself cannot explain why someone should go there.
- Quick travel from the bike to Projects correctly opened the card. Closing it put me on foot facing plain buildings and an empty slope. There was no obvious street or activity. Project names, roles and years gave me little basis to choose a case study. At the summit the newsletter gets first billing even when I choose Contact.
- Earlier passes reached all six stops, both race lines, the summit glide and a wipeout. This is one evaluator on a local build. Do not infer production FPS, touch behavior or visitor conversion from it.

## Model routing

Use the inexpensive Claude model available for isolated tasks marked **Basic**. Give it the ticket ID, file boundary and acceptance check. Reserve **Fable or Astra** for coupled changes involving movement, timing, camera, spatial reasoning, artistic direction or diagnosis across files. These are work assignments, not claims about provider benchmarks. A single model can work serially. Avoid simultaneous edits to Game, Stage, Overlay or shared CSS.

**Starter prompt for a basic model**

> Read JOURNEY_HANDOFF.md and the last two commits. Pick the first open Basic ticket whose dependencies are complete. Reproduce, implement only that ticket, run the specified tests and inspect the result in the browser. Commit with the ticket ID and append a brief handoff. If the fix needs shared game state or shader changes, document the repro for Fable or Astra.

**Starter prompt for Fable or Astra**

> Read the latest status and pick the first open advanced ticket. Trace the current state transitions and measure the problem before changing it. Preserve the reader, bookmark and race contracts. Compare the same route before and after. Commit a tested slice, record the result, and break remaining isolated work into Basic tasks.

## Ordered backlog and acceptance checks

### 1 · Make work easy to find

- [x] **A1 · Basic** Give the Tour opener visible Projects and Contact shortcuts using scrollToChapter and the existing chapter IDs in src/journey/Overlay.tsx. Replace the hut placeholder with useful truthful guidance. Use the print palette. Verify both links at desktop and phone widths, keyboard activation, and no click targets behind Explore.
- [x] **A2 · Basic** In src/journey/cards.tsx and chapters.tsx add concise verified descriptions to the featured projects. Pull only from existing detail pages. Show the problem and what Aidan shipped. Keep project deep links, roles and a clear all-projects action. Make work/contact and email easy to find before newsletter signup. Check short screens. Do not invent metrics or publish an unavailable video.
- [x] **A3 · Basic** In src/game/ui/ExploreEntry.tsx use section names first in the touch sheet and preserve place names as context. Check all six links and prevent E while typing or a sheet is open. Keep a keyboard-visible close action and restore focus.
- [ ] **A4 · Fable or Astra** Review Overlay.tsx, Stage.tsx, progress.ts and chapters.ts together. Provide a persistent compact chapter index in Tour. Rebalance empty stretches using measured wheel traces. Keep the seamless landscape for slow readers and offer a short route to work for skimmers. A direct selection should settle on readable content without flying through several other cards. Test fast reversals, resize, reduced motion, keyboard focus and short viewports. Keep one chapter interactive at a time.
- [ ] **A5 · Basic** After A4, audit all links, browser Back, newsletter availability messaging without sending data, keyboard focus and tab order. Record real defects with viewport and steps. Check Travel pin details can be closed without exiting the parent reader.

### 2 · Give free roam a first minute

- [x] **B1 · Basic** In src/game/checkpoints.ts add a short, truthful, location-specific suggestion per stop. Show it in ui/GameHud.tsx immediately after dismissal while stationary. Hide on movement, other overlays and race entry. Prioritize an actionable existing prompt. No extra modal, blocking tutorial or timed text over reading.
- [ ] **B2 · Fable or Astra** Author and verify spawn headings in checkpoints.ts and Game.openSpawn. Account for asynchronously loaded obstacles and terrain. At Stellisee face the shoreline path clear of poles. At Zermatt face a real traversable street. At Furi face the crossing, at Schwarzsee frame the chapel exit, at the hut show the climbing approach, at the summit face the open valley. Walk forward for five seconds at every spawn in both seasons. No walls, sliding, camera clipping or surprise card reopen.
- [ ] **B3 · Fable or Astra** Build one optional 20–40 second lakeshore excursion before scaling up. Pick a visible landmark based on actual terrain, mark a few bends with restrained trail paint or cairns, give feedback on arrival and a direct Projects action. Keep steering fully manual and leaving the path harmless. Show distance and bearing to a chosen stop on the minimap with a cancel action. Retain instant travel for readers. First-time players should see where to go without H or M.
- [ ] **B4 · Basic** After B3 stabilize the HUD at 520, 765 and 1440px. Group reading/map actions, de-emphasize worldwide downhill advertising, hide idle speed, avoid covering canopy or ground ahead. Explain Q, movement and orbit once, only when useful. Verify contrast against snow, dark roofs and water.
- [ ] **B5 · Fable or Astra** Tune the free bike separately from the race. Compare acceleration, countersteering, braking, slope transitions and camera lag on the lake and in town. Walk and ride across tile seams, inspect obstacle resolution and recover from stuck positions. Preserve 120 Hz fixed steps and direct input over assistance. Compare with the existing handling tests. Do not import race steering, timers or wipeouts into roaming.
- [ ] **B6 · Fable or Astra** Once the lake loop is fun, repeat the pattern selectively. Try a town street to a project, Furi bridge crossing, hut climb into summit glide and landing, winter carve and lift return. Verify the route start and finish exist before adding text. Each needs one visible goal, a way out, and one optional connection to content. No portfolio locks or grind.

### 3 · Protect the handoffs and ship cleanly

- [ ] **C1 · Fable or Astra** Fix only reproduced handoff defects. Game.ts owns transitions and command draining. Stage owns the tour bookmark in viewport units. Overlay owns Lenis, inert and visibility. Explicit travel opens exactly one paused reader. Esc dismisses it once, proximity revisits allow Read again, and moving fast never steals focus. Default Back restores the entry point even after multiple jumps. View in tour explicitly seeks the corresponding chapter. Travel belongs to the hut in Explore and appears early in Tour. Test held input, rapid E/M/Esc, resize during pause, season switch, tab blur and repeated mode changes.
- [ ] **C2 · Basic** Keep controller tests reproducible on a clean checkout. Add narrowly scoped regression cases for any fixes. Check journey-tools scripts against current accessible names and remove machine-specific browser paths where practical. Keep screenshots and temporary output out of Git.
- [ ] **C3 · Fable or Astra** Profile a production build separately from dev. Capture three cold and three warm traces for entry, travel, movement, flight and retry. Record device, resolution, p50/p95 frame interval, longest stall and input-to-first-turn. Aim for p95 under 18 ms at 60 Hz and response under 50 ms. Isolate minimap, play tile uploads, reflection, shader passes and world layers before trading away detail. Inspect dark valley artifacts during flight and dispose resources on repeated mounts.
- [ ] **C4 · Basic + human review** Run the matrix below and report defects by severity. Ask five unfamiliar visitors to identify Aidan’s work, open a project, find contact, start moving and return to their reading spot. Target four of five without coaching, with work reachable within 15 seconds. Record voluntary repeats and wrong turns, not just completions. Do not claim these sessions happened until run.

## Verification and release gates

Run `bash journey-tools/check-game.sh` from repo root or use the equivalent commands below. The TypeScript checks and pure simulations do not require a running browser.

```bash
set -e
node_modules/.bin/tsc --noEmit --pretty false
out=$(mktemp -d)
node_modules/.bin/tsc --module commonjs --target es2020 --skipLibCheck --resolveJsonModule --esModuleInterop --outDir "$out" journey-tools/*.test.ts
NODE_PATH="$PWD/node_modules" node --test "$out"/journey-tools/*.test.js
git diff --check
git diff --cached --check
```

Run local ESLint on touched TS/TSX paths. Run npm run build before release with the dev server stopped or in an isolated checkout to avoid .next conflicts. Record environmental failures separately. No production release is requested.

| Scenario | Pass condition |
| --- | --- |
| Tour from first paint | Identity and direct work path visible. Slow, burst and reversed scroll never leave a ghost card. Keyboard reaches visible content only. |
| About → E → Projects → Travel → Contact → Esc → Back | One paused reader, usable links, no HUD over it. Back returns to About. Repeat with View in tour and expect Contact instead. |
| Free movement | Walk, bike, orbit, brake, switch sport, climb, glide, ski and take a lift. No unexpected input after dismissing a menu. Revisit a stop and use Read again. |
| Optional summer race | Launch from reader and free roam. Steer both branches, time a jump, verify gate feedback, pause, R, rock strike, off-trail tumble and return to start. Finish saves a local best. Exit restores original free-roam position. |
| Layout and resilience | 390 × 844 touch sheet, 520 × 650, 765 × 725, 1440 × 900, reduced motion, zoom, keyboard, controller, unavailable storage and slow tiles. No clipped actions or error spam. |

## Progress log

- **7288e3d** · Tour handoff, paused checkpoint readers, quick travel, movement and camera changes, six-section reader navigation, Schwarzsee Rush with independent steering, optional sound, local best, wipeout and reset. Eleven simulation tests passed in the prior pass. Recheck after edits.
- **Planning checkpoint** · Current visitor pass verified opening, skipped About on burst scroll, reversed, entered About, walked and biked by the lake, traveled to Projects, walked in town and selected Videos. Remaining coverage is listed above. Next up A1.

- **First implementation pass** · A1–A3 and B1 implemented. The section index and instant camera seek from A4 are in. Manual scroll timing still needs review. Tested desktop Projects, Sections → Contact, About → E → dismiss → walk → Esc → About. At 390 × 844 tested all six sheet destinations and inspected Projects and Contact. This was a resized desktop browser, not touch hardware. Contact now leads with booking and email. The old form never subscribed anyone, so the newsletter is clearly marked coming soon. No provider was connected. The lake hint appeared, speed was hidden at rest. Check other stops and controller hints next. C2 now has a portable simulation runner. TypeScript and eleven tests passed. Usage snapshot after this pass was 74% weekly and 76% five-hour remaining.
- **B2 and B4 partial** · After c60ee63, tested the six summer readers. Zermatt now looks between chalets and has a building-clearance regression test. Furi starts on the rim at path 654 instead of looking straight into a cliff. No bridge deck was verified. Both allowed five seconds of forward walking. Reload the tab after spawn changes as hot reload can retain old checkpoints. Read and downhill actions hide during climb, lift and glide. The glide keeps map access without covering the canopy. Verified Videos → Explore → walk → map → Contact → F glide → Esc → Videos. Investigate the black flecks over distant mountains in flight, hut wall and unmarked ground in town. Repeat in winter. TypeScript, targeted lint and 12 tests passed. Meter showed 71% weekly and 59% five-hour remaining.

### Lake handoff · after 18a1b75

- **B3 playable first route** · Reload, select About, press E and dismiss the paused card. Follow three posts toward the pennant. The heading-up map zooms in and shows a flag, bearing, remaining metres and a dismiss button. The 72 m summer approach took 26 seconds holding W. Steering stays manual. Arriving offers Projects without interrupting play. First playtest caught travel being ignored outside the reader or map. Fixed in Game.command. Repeated the walk, clicked Projects, saw the Zermatt reader, dismissed it and returned to About with Esc. The regression test then caught an edge case in the original 70 m discovery radius. Expanded it to 85 m to include the whole arrival circle. TypeScript, 13 tests, targeted ESLint and whitespace checks passed. The final radius adjustment was checked by simulation only.
- **Next Basic task** · B4 can begin for this route. Check the minimap, flag action, hide button and speed at 520 × 650 and 765 × 725. Test keyboard and winter, capture overlaps and adjust hud.module.css only. Test that dismissing guidance persists during that Explore visit, with a fresh start after returning to Tour. Then A5 link inventory. Leave game commands and physics alone.
- **Next Fable or Astra task** · Finish A4 scroll pacing, then B2 winter approaches. B3 currently guides only to the lake flag. Generalize to a user-selected destination only after checking the first walk with a new visitor. A straight heading reaches the lake flag easily. Consider a second bend if it feels too passive. Keep the first flag visible and keep fast travel available. Validate B5 before expanding B6. Production profiling and the full regression matrix remain open.
- **Usage update** · Last account check showed 71% weekly and 53% five-hour remaining. Local commits only. Read git log and status on resume. The preview used port 3001. No deployment or credit purchase.

### A4 · Tour pacing

- Shortened travel gaps and three scenic holds. About, Travel and Projects now pin at 2.10, 6.57 and 15.45 screens instead of 4.3, 16.6 and 44.7. Scroll range ends at 35.08 screens. The portfolio reading durations remain intact. Reduced motion holds one composition per chapter. The test runner now discovers all journey-tools/*.test.ts files.
- Replayed three pages down, five down, five up at 863 × 725. Previously the first two stops were empty. Now only About → Travel → About was interactive. Tested Projects at 520 × 580, entered its reader, reset viewport, dismissed, biked and returned to Projects. 15 tests, TypeScript and targeted lint passed. Reduced motion was tested in the timeline only. Check actual OS preference, touch and initial load next. A wheel input before hydration can still be reset to the top.

### B5 · Free bike after 414217f

- Removed passive steering, increased pedal and braking response and tied chase direction to the bike so rolling backwards cannot flip the view. The downhill run and ski model remain separate. Deterministic flat-ground comparison after two seconds went from 3.77 to 5.29 m/s. Camera heading error after 400 ms of steering fell from 0.183 to 0.102 radians. After 1.25 s of braking against held throttle the bike stopped instead of rolling at 1.82 m/s. Fixed the uphill rollback case. TypeScript, targeted lint and 17 tests passed.
- Browser replay from Projects in town with W for four seconds, A for 440 ms then S for 1.1 s showed 27 → 21 km/h before and 33 → 11 km/h after. This is a spot check on uneven terrain. Countersteered and stopped beside the lake. Winter switched to skis. Still test tile seams, jumps and stuck recovery. Winter hut allowed movement but faced a wall and steep drop.

### B2 · Ridge approaches and boarding after fdb9de0

- Walked all six winter stops for five seconds. Town and Furi stayed clear, the chapel has a flag near the path and the lake walk works. The old summit dropped to 4,440 m. A new approach follows the crest and stayed near 4,476 m after five seconds in both seasons. F still launches the wing. The hut now starts west of its footprint, facing the climb with room to walk. Verified the summer hut and chapel walks, plus the winter hut. The hut wall remains visible to the right.
- F used to show 220 km/h for an instant on starting the climb. Joining a lift or climb now sets the interpolation origin before measuring velocity. Verified F at the hut in summer and added a first-step climb test plus hut clearance. 19 tests, TypeScript and targeted ESLint passed. Lift boarding still needs a real browser ride. Meter showed 66% weekly and 26% five-hour remaining.

### C3 · Summit artifact isolated after 25af089

- Repeated the summer summit approach for five seconds at 863 × 725. Suppressing distant buildings and trees made no difference, so that experiment was reverted. Screen-space cloud stippling created isolated depth changes that printed as black crosses. Cloud silhouettes now erode in texture space. Verified clear views both walking and after launch at roughly 60 km/h. A thin floating line and a straight cloud edge may still be visible. 19 tests, TypeScript and shader-file lint passed. This was a visual comparison in dev. Production frame profiling remains open.

### Current handoff · C1 after 2060885

- **Repro and fix** · About → E → dismiss → Q → W 15 s → S 2 s → Q → Shift+S 4.7 s → S 4.4 s. Before, walking back across the boundary stole focus by reopening About. Repeated the same route after the change and retained movement, Read and the shore action. A new discovery on foot at walking pace still opens once. Read, direct travel and chapter entry still open paused readers even after discovery. Discovery lives for the loaded game and resets on reload. Verified Read → Travel → About → Contact → View in tour. Only Summit was interactive at the end.
- **Checks** · 20 tests, TypeScript, targeted ESLint and whitespace checks passed. Run bash journey-tools/check-game.sh for all suites including Tour. Browser testing used the dev build on port 3001. Local commits only. The account meter showed 64% weekly and 11% five-hour remaining at this checkpoint.
- **Next Fable or Astra** · Start with C3 production measurements before optimizing. Use a separate output directory or checkout so the live dev server keeps its build. Next verify B5 seams and recovery, the remaining C1 held-input, blur and rapid-toggle cases, then B3 selected destinations. A4 needs an OS reduced-motion check and early scroll preservation. B2 has summer and winter coverage with the new hut and summit positions. Avoid repeating the full walks unless changing spawns. Keep B6 optional until feedback on the lake route.
- **Next Basic** · B4 compact HUD and A5 link and keyboard audit remain appropriate. Verify the 520 × 580 Projects footer sits clear of map credits. Update the fallback verification commands if adding suites. Record any new failures with the device and exact inputs.

### Latest direction · Tour first, open mountain second

- **C3 in progress** · Use /journey?profile=1 on the production build. Bottom left reports the last three seconds of actual frame intervals including stalls, in ms. Compare the same route at native settings and &dpr=1 before changing rendering quality. Record entry, moving and idle separately. No frame cap changes yet. Isolate builds from dev by copying src, types, backend/src/training and root configs into a temporary directory with public and node_modules symlinked. Use npm run build then npm start -- --hostname 127.0.0.1 --port 3101.
- **Visitor flow** · Default new visitors to winter, retain saved season and URL overrides. Winter ice now renders without the reflection pass. Removed the timed Explore teaser. Stronger scroll cue and summit Play action. Keep Explore accessible throughout.
- **Next advanced work, Fable or Astra** · Prioritize this over earlier route expansion. Give summit Play a direct paraglider launch distinct from normal checkpoint readers. Add dive and flare with meaningful vertical control, skydive and redeploy at any height, equip skis or bike midair without losing momentum. Handle safe landing, crash and retry. Test a full descent, equipment switches and Tour return. Then tune substantially faster ski and bike acceleration and sustained speed together with camera lookahead and collision substeps. Add manual grabs, spins and flips with clean landing feedback and combinations. Author visible jump lines with alternate approaches and safe runouts throughout the map, starting at the lake and Schwarzsee. Match rendered ramps to physics. Preserve free choice and keep the timed race separate. Basic models can handle control legends, trick names, placement data after geometry is proven, and repeatable QA. These mechanics remain open.
- **Checkpoint** · TypeScript, targeted ESLint and 20 tests passed. Last meter check showed 3% five-hour and 63% weekly remaining. Check production preview and summit layout before signing off.

### Production baseline · 3083e6f

- Built successfully in /private/tmp/journey-prod.4nunC9 and started on port 3101. In-app browser, 1294 × 1087 drawing buffer, winter selected on fresh load. A three-second opening sample showed 343 frames and 8.3 / 10.8 / 170.8 ms median, p95 and max. E → dismiss About → Q → W 6.3 s gave 360 frames and 8.3 / 8.5 / 9.2 ms in the latest window. Speed was only 14 km/h. Check the ski skate cap before blaming the steady frame rate. The long opening stall still needs isolation. These are spot samples, not three cold and warm traces. Five-hour allowance reset to 90%, weekly 61%.

### Faster snow and bike pass

- W on skis had a hard 4 m/s cutoff. Replaced with progressive thrust and faster tuck, increased pedal power and grip response, strengthened both brakes and raised hop height. Tuned steering after the original steering regression failed at the new bike speed. Flat six-second simulations now reach 45.7 km/h on bike and 42.2 km/h skiing. All 22 tests passed.
- Fresh production copy on port 3102. Confirmed visible ice and scroll cue. Repeat E → Esc → Q → W 6.3 s gave 42 km/h versus 14 before. Measured 8.3 / 8.5 / 9.3 ms on the ski stretch, then jumped and braked. First Tour sample showed 8.3 / 10.3 / 241.7 ms so opening hitch remains.

### Terrain streaming

- Split summit geometry and normal generation into batches and refit only the affected outer terrain. Production reload at 1294×1087 recorded 8.3 / 10.4 / 83.8 ms. Still a visible opening spike. This is a single warm sample, so repeat cold and warm runs before drawing conclusions.

### Summit flight

- Play at the summit launches into flight. E keeps the checkpoint reader. Fixed a production bug where terrain refinement reset the flying player to foot and opened Contact instead. F cuts or redeploys the wing, Q equips seasonal gear, HUD selects either sport in flight. W accelerates, Shift dives, S flares.
- Verified in production on port 3104. Cut, redeployed, switched gear and deployed again. Shift+W descended 107 m in 4.2 seconds at up to 131 km/h horizontal speed. Esc returned to Tour. Opening 8.3 / 9.9 / 87.3 ms, launch 8.2 / 12.6 / 60.1 ms, sustained dive 8.3 / 9.1 / 9.6 ms. 23 tests passed.

### Free-roam freestyle

- E from the opening → close About with Esc → Q for skis in winter → W straight ahead. Two striped pads on this line launch at speed, with a return jump and a fourth pad in Zermatt. Cross in the arrow direction above 4 m/s. Space also works anywhere for smaller hops. The pads apply a launch impulse, with no effect on walking or the timed downhill race.
- Tap J for a 360 or K for a backflip in the air. On a controller use LB or RB. Chain after each rotation. A late rotation triggers a tumble and recovery. The camera holds the travel heading. These are timed moves, with no persistent score.
- 26 tests passed including ski and bike combos and a late flip crash. Production port 3105 browser confirmed both Landed messages on separate ski runs at 35–38 km/h. First approach showed a half-buried pad, so the deck now follows slope and the arrows use paper white. Two more opening windows were 8.3 / 9.7 / 116.6 and 8.3 / 10.3 / 113.3 ms.
- **Latest production** · Port 3106 confirmed full deck across the shoreline and landed a backflip. Native opening 8.3 / 9.8 / 107.1 ms, entry and riding 8.3 / 9.1 / 41 ms, landing 8.3 / 9.1 / 17.7 ms. DPR 1 at 863×725 opened at 8.3 / 9.9 / 74.7 and 8.2 / 10.6 / 83.8 ms. Entry and riding 8.3 / 11.6 / 45.7 ms, landed 360 at 8.3 / 9.1 / 11.2 ms. Keep native quality given the similar moving p95. These short samples do not isolate GPU time.
- **Fable or Astra next** · Trace the remaining 75–117 ms startup and 41–60 ms entry peaks, including mesh uploads and shader compilation. Ride the return and town pads before adding mountain lines. Check flight to landing on steep slopes. Prototype player-controlled rotation and landing alignment beyond these two timed moves.
- **Cheaper models** · Capture repeat cold and warm timings on other devices, test gamepad prompts and summer bike runs, record clipping coordinates, and add regression fixtures. Keep physics changes separate from content work.
- **Usage snapshot Dec 19** · 59% five-hour and 56% weekly remaining. Recheck live before budgeting another pass.

### Mountain lines · terrain and physics

- Added 24 directional jumps on four 400 m descents. One stripe for smaller jumps, two for big air. Normal hops still use their original landing limits. Marked jumps allow extra impact relative to their launch energy and preserve more speed on a clean landing. Shift now cuts bike drag while pedalling.
- Scouted baked 4 m play chunks using the game triangle interpolation and OSM surfaces. Simulated W and Shift+W on all four centre lines with Player, TrailIndex, WorldObstacles and route trees in both seasons. All 16 traces passed 405 m without crashing. Tucked maxima ranged from 76 to 87 km/h, long flights up to 1.9 s. This does not certify every side jump or streamed terrain seam. 28 tests passed including takeoff direction, width and combo landing events.

### Freestyle loop and playtest

- L opens Jump lines or use the new map tab. Choose a marker or list entry. W starts the drop, T retries without going through the reader. J / K chain in flight. Score per unique landed jump is 100 or 150 for big air plus 100 × moves². Best is local per line and season. Free roam continues past the last lip. No timer or steering assist.
- Production 3107 in the in-app browser. High Wire on skis registered a spin into a flip for 550, then 700 after a second landing. Retry reset points and kept best. Steered left on Double Take for two landings. The Switch backflip registered 200. M → Projects opened the Zermatt reader and cleared the line. On summer Meadow Flow a 360 scored 200 and the right fork launched. Riding p95 around 9–10 ms in these short windows. Found a season race when selecting a line immediately after toggling. Changed gameplay to follow the selected season while visuals ease. Lifted the chase camera and added a closer jump minimap for split visibility. 29 tests passed.

### Latest verification · production preview 3108

- After 0b4976e and d701f91, verified L → High Wire, 550-point ski combo, immediate summer → Meadow Flow with 200-point bike flip and immediate winter → High Wire with the 550 best restored. Both directions retained the HUD. Split chevrons and flags were visible. Returned the preview to the winter opening without diagnostics.
- Added journey-tools/freestyle.test.ts. The regular check-game script now samples the baked play chunks and replays a backflip from 38 m uphill at every new lip with both sports and both tuck states. All 96 approaches passed with real obstacles. 30 tests, typecheck, targeted ESLint and production build passed. Individual approaches do not guarantee every possible link between jumps.
- **Performance open** · Earlier 3107 moving windows showed ~8.3 ms median. Later in the same in-app browser, 3108 sustained ~33.3 ms median, ~34 ms p95 on both sports. Retested 3107 and pre-line 3106 and got ~33.3 ms there too. DPR 1 on 3108 also stayed near 33.3 ms. Cause unknown. Do not promise 120 FPS or cut resolution on this evidence.
- **Next Fable or Astra** · Compare foreground frame pacing against a minimal animation in the same browser and an independent browser on the same display. Test more linked steering paths, then add shaped takeoffs and manual trick control. Existing pads apply an impulse at a painted lip. **Cheaper models** can add recorded route inputs, keyboard/controller help and map label checks. Keep checkpoint readers separate from freestyle, and keep the untimed open exit.
- **Usage snapshot Dec 19** · 33% five-hour and 52% weekly remaining. Existing training edits belong to separate work and were left out of the Journey commits.

### Frame ceiling and ride cleanup

- Foreground in-app browser, same tab. A standalone HTML page animating one square via requestAnimationFrame returned 33.3 ms median at 383×725 and 960×725. Journey at the same sizes returned 33.3 ms median. High Wire riding p95 34.4 ms. The 30 FPS ceiling also affects an almost empty page. No separate browser was available to isolate browser versus OS policy. Preserve rendering quality. The game still simulates at 120 Hz.
- Hid Tour actors, tracks and route ink in Explore. Removed in-world piste/bike ribbons and checkpoint beacon threads. Kept terrain, weather, physical cables and map navigation. Replaced station signs with roofed terminals and added a Kumme approach from Jump lines.
- Removed procedural camera shake. Camera looks along the slope, independent of vertical launch velocity. Faster edge changes, less powder friction and more tuck speed. Six-second flat speed now 59.2 km/h skis and 50.9 km/h bike. Shaped 8 m approaches use shared surface heights and speed-sensitive launches. Increased compression allowance for marked landings after the faster High Wire test exposed a hard landing. All 30 tests including 96 terrain approaches passed.

### Trick control and linked runs

- Tap J for a left spin, D+J for a right spin, K for a backflip or S+K for a frontflip. Hold to chain, release to finish the current rotation. Direction is sampled at the start of each move. The last 160 ms of a trick accept a queued press. Hold Space on the shaped approach for extra pop. Crossing the lip still launches without Space. These are complete rotations with landing timing, not manual control of every degree.
- Production 3111 on High Wire. Checked the snow bank and clean approach, held J across two rotations and landed at 57 km/h for 550 points. Changed carving direction and opened Jump lines. Kumme showed the expected prompt, F boarded a moving gondola. Initial approach put the roof above the camera on a steep slope. Moved the arrival to the uphill side.
- Added held trick direction/release coverage and full 405 m centre runs to the suite. Faster skiing and biking cleared all individual jumps but exposed bad linked landings on High Wire and Meadow Flow. Moved the first High Wire lip 4 m uphill and last Meadow Flow lip 6 m uphill. All 16 full runs plus 96 individual approaches passed. High Wire simulation reached 94 km/h tucked on skis and 83 km/h tucked on bike.
- Final production build on port 3112. Verified unobstructed gabled station, booth, open entry and Ride Kumme prompt. A summer bike S+K frontflip scored 250. Restored the winter Tour. Build, targeted ESLint, typecheck and 31 tests passed. Desktop Explore requires a wide enough viewport. This run used 960 × 725.
- **Next Fable or Astra** · Compare standalone RAF cadence with Journey in a second browser on the same display. Check camera height over convex terrain, then refine trick release timing and edge grip across bumpy transitions. **Cheaper models** · Check station foundations and alignment on steep or built-up sites, add controller prompts and record missed jumps by season. The shared terminals are visual models, not new collision buildings. The rendered ramps are a height overlay on the DEM, with game-assisted launches at the lip.
- **Usage snapshot** · 8% five-hour and 48% weekly left. Preserve the separate training work.

### Current direction supersedes the jump challenge plan

Open-world first. Removed jump selection, scoring, bests, L/T shortcuts and retry UI. Keep the terrain features as ordinary scenery and rideable jumps. Minimap detects them by proximity. Kumme is available directly in M. Future work should scatter more terrain features on natural checkpoint approaches and lift exits. Avoid new challenge menus. Skydive now tracks the body and velocity with compensation for vertical lag. 30 tests passed. Usage 3% five-hour, 47% weekly.

### Dec 19 · Summit playtest and free roam

- Enter via Contact → Play the game. Hold W to leave the summit, F to cut, A/D to steer. F reopens the wing. Q switches to skis in winter. Freefall now hides the wing and cords, spreads the limbs and shows clearance over terrain or roofs. Below 100 m the readout calls for deployment. Speed still measures horizontal travel.
- Production playtest on 3114 showed the full diver and the slope through a turn at 375 m and 240 m clearance. Reopened at 139 km/h. Switching to skis exposed a separate camera lag problem. Long drops on skis and bikes now ease toward the velocity vector and compensate for vertical lag.
- Free roam supports unmarked ridge launches. Ski or ride downhill above 9 m/s with a drop greater than 2 m over 10 m and 10 m over 32 m. Press F when offered. Other interactions take priority. Wind-relative launch speed preserves momentum. No new event, marker, score or timer.
- 35 tests passed with TypeScript, targeted ESLint and diff checks. Coverage includes flat versus steep terrain on both sports and camera framing through a summit cut, turn and switch at 30, 60 and 120 simulated FPS. These are simulation rates, not a rendering benchmark.
- Next manual check for Fable or Astra is to tune ridge eligibility on varied real slopes and verify prompt stability around lift exits. Cheaper models can expand regression cases for shallow ledges and competing interactions. Keep training edits separate. Usage snapshot 73% five-hour and 96% weekly remaining.

### Dec 19 · Wing dive and landing controls

- Supersedes the high-altitude ski switch above. The camera now follows descent velocity under the open canopy. Winter Q and the HUD unlock skis only within 30 m of skiable terrain. Tune SKI_EQUIP_HEIGHT in src/game/types.ts. Winter hides and blocks bike selection. Summer keeps bike access.
- Production preview on 3116. Verified the pilot near centre at 130 km/h holding Shift+W, Q blocked at 435 m and no winter bike chip. Tested the low-altitude unlock in simulation. All 38 tests passed including 30/60/120 FPS framing, plus TypeScript, targeted ESLint and production build. Usage snapshot 65% five-hour and 95% weekly remaining.

### Dec 19 · Winter landing from the summit

- Reproduced in production on 3116. Shift with A, then W, then a sustained right spiral into the face. The old crash left the pilot sliding on foot. The first fix on 3117 landed on skis but sometimes chose a ledge with a second drop a few seconds later.
- Winter open-wing snow contact now goes straight to skis when the slope and approach allow it. Q remains available within 30 m. Both paths absorb vertical impact and carry speed along the snow. Unopened freefall, wall impacts and obstructions trigger a short crash with a stable heading and a recovery message.
- Recovery searches for a clear downhill path out to 64 m ahead. On extreme faces the search can move the rider as far as 480 m to reach a usable slope. If no full path qualifies it tries a shorter ledge, then the existing safe point. Successful landings and recoveries start a new local reset history. Subsequent skiing still has ordinary crash physics.
- Keep the real terrain test in journey-tools/freestyle.test.ts. It samples five approaches with and without a low Q attempt, at 30/60/120 FPS, then checks four seconds of skiing and a local reset. Terrain streaming and held steering through touchdown still need browser coverage.
- Final browser check on 3119 supersedes the earlier preview. Held Shift+A, Shift+W and Shift+D through a spiral impact. Recovered stationary at 3,594 m. W reached 47 km/h in four seconds. R returned to 3,594 m and held through Shift+D. Crash recovery and ski resets hold until forward input or a hop to prevent unattended repeat falls. Production build, TypeScript, targeted ESLint and all 43 tests passed. Usage snapshot 42% five-hour and 91% weekly remaining.

### Priority · Hörnli ridge to Zermatt
Winter launch now aims along Hörnli. Tested four headings on real terrain. At -2.95 radians both sustained Shift+W and a timed cut/redeploy reached skis without a crash. Summit-only HUD bearings point toward Hirli, Hörnli piste, Furi, Blatten and Zermatt. Ski contact absorbs small rolls. Next verify in browser and refine the actual skiing line all the way to town. Keep 3119 as original preview. 1% five-hour and 85% weekly left.

### Hörnli to Zermatt · production playtest

- Latest local preview is http://127.0.0.1:3123/journey. The existing desktop entry requires a fine pointer, hover and at least 520 CSS pixels of width. Widen the panel before launching. Winter → Contact ↓ → Play the game.
- The summit invitation names the route. Use W + Shift along the ridge, F to cut and F again to reopen with room to spare. Land under the wing or press Q within 30 m. Follow the blue minimap line or choose your own turns with A/D. Carry speed with W across the flat by Hirli and brake with S before the tighter bends at Furi.
- Tuned edge grip and absorption over small rolls, shortened camera look-ahead at low speed and compensated for vertical lag. The route and bearings are visual guidance only. No automatic steering in production.
- Manual desktop production run at 1100 × 720 went through freefall, redeployment, automatic ski contact at about 95 km/h and linked turns by Hirli to the Hörnli piste cue. The full 6.35 km ski leg into Zermatt was simulated using the actual terrain, obstacles, player and chase camera. No crash or reset. Camera framing threshold violations fell from 111 frames to zero. All 44 tests, type checks, targeted lint and production build passed.
- Next manual check is the lower section through Furi and Blatten into town with keyboard steering. Review the flat approach to Hirli with first-time players. Keep steering in the regression test only. Usage remaining at handoff was 62% five-hour and 78% weekly.

### Lower mountain and lift travel

- The approach to Hirli rises about 22 m. Skating now carries across mellow rises and snow drag tapers on flats. The 60 Hz replay tests minimum speeds on the Hirli rise and the Zermatt runout. Hold W across each. S still matters at the Furi bend.
- M shows open lift bases or tops sorted by distance, with the selected cable highlighted. Travel uses lift IDs and keeps F on the chosen line at shared bases. Top starts wait for W on winter skis where allowed. Portfolio pages remain available at their physical locations and through the tour.
- Explore uses instanced ride geometry and the game cable paths. Tour symbols stay in the tour. Return strands have their own cable. Traffic is limited to nearby open lines. No scripted steering in the game.
- Station checks cover both seasons with real building footprints, trees and water. All 45 tests passed. Browser playtest notes follow separately.

### Summit to town · keyboard playtest and corrections

- Completed the descent by keyboard on the isolated 3124 test build with movement paused between inputs and route bearings visible. No automatic steering. Shift + W gave a wing landing at 100 km/h, then W held 81–84 across the Hirli rise. Saw empty chairs and moving gondolas while skiing. Reached the Projects prompt near the church on skis at 60 km/h. This took multiple crash recoveries.
- The first house above Furi and a bend past Blatten were very tight. Widened the suggested line, moved the Furi brake warning about 200 m earlier, added a town brake cue and adjusted the last approach. The map is guidance only. Tap S ahead of the bends and leave room to turn.
- A crash on the last corner sent the skier back roughly 650 m because safe points required a mapped piste. Clear snow now counts with a 12 m forward clearance check. The regression pushes reset in town and checks for a ski restart within 100 m. This is a test threshold on that run, not a universal cap.
- Corrected double slope adjustment on the downhill ski and reduced camera lead when the arm retracts. The updated full descent replay covers 6.37 km of skiing without a crash. All 45 tests, TypeScript, targeted lint and diff checks passed.
- Normal build 3125 showed 43 winter lifts. Tested M → Hirli base → F, then M → lift tops → Hirli → W. The top start held until push-off and reached 85 km/h after about six seconds. The final route and camera corrections were replayed offline. Next human check should repeat the Furi and Blatten bends without pauses.
- Latest normal production preview is http://127.0.0.1:3126/journey. Verified Hirli lift-top travel, push-off and linked turns at 90 km/h there. Left the tab ready at Hirli. Usage remaining at handoff was 9% five-hour and 70% weekly.

### Explore lift network and boarding pass

- M now opens a map without a sidebar. Switch between bases and tops, pan or zoom, then select a station. Explore shows eight main winter routes spanning about 1.65–3.73 km each. Summer filters closed lifts. Tour is unchanged.
- Tuned all 16 approaches and exits. Base travel places you 19 m out facing the entry with room for the camera and a clear walk in. Press F to ride. A short fade covers boarding and unloading. A continuous walk-on animation remains optional. Winter exits hold on skis until W.
- Hohtälli ran up to 16 m below ground. The baked cable profiles now account for both strands, terrain and roofs. Regenerate src/game/cableHeights.json with journey-tools/liftClearance.ts after moving stations or changing terrain. The camera tracks the vehicle directly and fast-forward eases near stations.
- Browser playtest on the development preview at http://127.0.0.1:3127/journey covered all eight winter base views and prompts, the Zermatt walk-in, rides on Zermatt–Furi, Hirli and Hohtälli, Space fast-forward and ski exits. Port 3126 has the earlier build. All 45 tests, TypeScript and targeted lint passed. Automated checks cover open directions and seasons at both ride speeds.
- Next manual check for a lower-cost model or tester is to ride the remaining five routes and check summer labels at narrow desktop widths. Reserve camera or clearance regressions for Fable or Astra. Usage remaining was 80% five-hour and 66% weekly.

### Continuous lift boarding and unloading

- Replaced the station fades and camera resets with a ground approach, pose blend, ride, and runout in LiftTrip. F commits to boarding. Space accelerates only the moving cable. The rider steps into an open cabin or approaches a chair from the side. Winter uphill exits slide clear and hold for W. Quick travel still uses its own transition.
- Vehicles wait in open bays. The first and last 6 m connect to platform height after applying cableHeights.json. Keep the overhead profile bake independent of these dock points. The station test checks reduced clearance only inside those 6 m, plus rider movement, framing and uninterrupted camera state through fast-forward in every open direction and season.
- Personally rode Schwarzsee, Trockener Steg, Glacier Ride, Furggsattel and Kumme in winter on the local development preview. Replayed each after adding split doors and side framing. The last Glacier Ride and Kumme passes verified the wider shot and slower approach. Left http://127.0.0.1:3127/journey ready for F at the Schwarzsee base. TypeScript, 45 tests, targeted lint and diff checks passed.
- Remaining visual QA for a lower-cost model or tester includes summer bikes, downhill rides and approaches from beside the station. The automatic approach assumes a clear path and does not navigate around obstacles. Reserve changes to that path or camera collision for Fable or Astra. Remaining usage at this checkpoint was 58% five-hour and 62% weekly.

### Tour landing and summit

- The Tour is now the priority. Removed the top Sections and Explore controls and the hero shortcuts. E still enters Explore on desktop. The first visible game invitation is at the summit. Email remains in About and at the summit, Projects is chapter 04.
- Reused PixelMorph beside Aidan in ink and slate, with the mountain first. The standard homepage keeps its original defaults. Sun and snowflake buttons retain accessible season names. The two paper signs share styling and the landing sign scrolls to About.
- Verified winter and summer, clicking through to About, E and Escape, the mobile layout at 390 px, and the desktop summit launch into the Hörnli paraglide on port 3127. All 45 tests, TypeScript and targeted lint passed. Next content pass should review About and Projects for a first-time visitor. Remaining usage during this pass was 46% five-hour and 60% weekly.

### Tour camera and name composition

- Centered the existing Journey pixel animation alongside both lines of the name and increased its box from .74em to 1.22em. The homepage is unaffected.
- The camera now lifts above the lake outlet before the terrain floor drops. The descent after Travel gets another 129 vh, with a slower drop from Findeln and an earlier look toward the church. The peak change in view direction between 7100 m of trail and town fell from 1.32 to .41 degrees per vh in the route sampler. The summit turn starts 260 m sooner. The total scroll is now 3658 vh, previously 3508.
- Replaced the frame-dependent spring and 60-degree heading snap. Replayed the winter Tour through all chapters in the development preview, including reverse scrolling and the summit turn. Left http://127.0.0.1:3127/journey at Stellisee. This pass measured movement per scroll distance, not production frame rate.
- All 48 checks passed plus TypeScript and targeted lint. New tests use the route, terrain and landmarks to sample the flight every quarter vh and check flick response at 30, 60 and 120 Hz. Next visual QA can check the summer descent and phone touch momentum. Remaining usage was 19% five-hour and 56% weekly.

### Journey opening and responsive cards

- The lake crossing now has a single gradual turn and 20 vh more room before About. Peak opening turn per vh fell from .65° to .17° in the route sampler. Scroll to continue eases over 2.65 seconds. About begins at 230 vh and the full Tour spans 3678 vh.
- A rotating pixel knot sits beside the landing name. The original morph now appears beside the name in About. Tour cards center on both axes, with the summit centered as a group. On short screens the reader scrolls internally until the content ends.
- Checked the winter preview from 320×568 to 1280×800, including resizing mid-card and scrolling through the last Projects link into Videos. Physical phone touch momentum remains unverified. TypeScript, targeted lint and all 48 tests passed, including new opening turn checks. Remaining usage at this check was 80% five-hour and 53% weekly.

### About card details

- Added the supplied headshot as a 23 KB WebP, aligned the animated glyph to the name baseline, split the roles and added five static pixel links with accessible names. The landing title stays unchanged.
- Checked desktop, 375×667 and 320×568. Verified winter terrain after restoring the temporary preview public symlink. Sync individual public files through the link, never replace the directory. All 48 checks, TypeScript and targeted lint passed. Remaining usage was 75% five-hour and 52% weekly.

### Stellisee artwork and Travel

- Replaced the knot with an animated pixel mountain, changed the season icons to pixel art, restored the color headshot and removed the Zermatt subtitle. Terrain credits fade after 4 px and return at the top. Removed the dashed camera path in both terrain passes and suppressed faint footpath ink in winter.
- Travel fills the card. Pin details open on demand. Verified the fallback map with Oahu, the lake shoreline, About and Zermatt in the browser. Mapbox uses the existing custom style. NEXT_PUBLIC_MAPBOX_API_KEY was absent locally. Once supplied in the ignored project .env.local, load only the public token into the isolated preview, restart and verify tiles, controls and pins at phone and desktop sizes. Never commit the token.
- TypeScript, targeted lint and 48 tests passed. Remaining usage was 62% five-hour and 50% weekly.

- Refined PixelPeak with a hand-shaped Stellisee profile, steep summit, broken snow bands and a narrower turn. Checked the animation over the lake. TypeScript, targeted lint and 48 tests passed. Remaining usage was 58% five-hour and 49% weekly.

### Alpine scene and live Mapbox verification

- Replaced the rotating solo peak with three ridges, drifting clouds and a rippling lake reflection. Checked desktop and 390 px wide.
- The public token is now configured locally and in the isolated preview. Verified custom Mapbox tiles and Oahu on desktop. Fixed cropping on resize and verified Hawaii through Japan fit at 390 px, then opened Tokyo and closed its details. TypeScript, targeted lint and 48 tests passed. Remaining usage was 49% five-hour and 48% weekly.

### Seasonal faces and globe albums

- Winter shivers and chatters, summer pants and sweats. Both respect reduced motion. Mapbox now opens in globe projection. Drag to spin, zoom to separate overlapping icons, or open a numbered icon and use the destination picker to see nearby trips. The tokenless fallback stays flat.
- Verified 57 local image paths and metadata for 19 trips. In the browser switched seasons, spun to Tokyo, advanced photos, returned to the same orientation, and checked Zermatt thumbnails, switching to Naples and keyboard arrows at desktop and compact widths. Touch swiping still needs a physical phone check. All 48 tests, TypeScript and targeted lint passed. Remaining usage was 34% five-hour and 45% weekly.

### Seasonal inks and globe gestures

- Seasonal faces use terrain inks with stippled shading. Click the globe to enable wheel and trackpad zoom. Escape or leaving the map releases it. Touch pan and pinch target the Mapbox canvas. Single pins point to the saved coordinates and groups separate as you zoom.
- Verified Tour scrolling before activation, a stationary page while zooming into separate Zermatt and Chamonix markers, Escape, and keeping zoom on resize to 390 px. Physical multitouch is still unverified. TypeScript, targeted lint and 48 tests passed. Remaining usage was 18% five-hour and 43% weekly.

### Short About and steady winter face

- The cold face stays still while blinking and chattering. The About intro now connects building and exploring to Zermatt. Used Palleto from the original About page in the facts row to avoid repeating Vestian. Confirm this is still the current project before publishing.
- Checked About at 320×568, 375×667 and 1280×800. TypeScript, targeted lint and 48 tests passed. Remaining usage was 11% five-hour and 42% weekly.

### Journey content and summit handoff

- About now says Building / Since 2013. Shortened the bio and removed the hut caption. Added pixel headings, a visual Projects gallery with in-place details and original outbound links, YouTube copy, and a toolbox with local HEIC conversion. Interpreted Toledo and Squash as Palleto and Slush from the annotated card. Confirm those names and project statuses before publishing.
- Summit leads with Lynde Engineering. How I work opens the four packages, process, FAQs and the live calculator in the reader. Pricing and converter code are shared with the standalone routes. Play sits below the offers. The physical shop and future paid tools are teasers only. The newsletter collects email addresses, with no automatic sends.
- Verified TypeScript, targeted lint and all 48 Journey tests. Playwright Chromium at 1024×844 and 390×844 covered four project details and back, tools and converter navigation, signup UI with a stub, service navigation and estimate changes. Verified both sample PDFs contain only the proposal and preserve the summit position. Still check a real HEIC batch, touch hardware and Explore dialogs. No production writes.
- Local preview on 127.0.0.1:3127 uses an isolated Next copy. Its temporary CRM_API_URL points to the existing newsletter router on 127.0.0.1:4017 with local PostgreSQL. Initialized newsletter storage only, leaving unrelated training migrations alone. Tested blank validation and duplicate handling through the local Next proxy and removed the one generated test row. Normal development uses the existing backend on 4000. Check the production CRM_API_URL and newsletter endpoint before release.
- Usage snapshot at handoff was 78% of the five-hour window and 36% of the weekly allowance remaining. Recheck live limits before a longer pass.

### Research gallery

Chapter 04 now switches between Featured and Research projects in the shared Tour and Explore reader. All eight tiles show short summaries. Research uses the three original charts, the energy paper link, and repository links from the original project pages, including both auth templates. Project details return to their originating gallery.

Verified the gallery at 390 and 768 CSS pixels in Chromium, with TypeScript, lint and 48 Journey tests passing. External destinations were copied from the original routes and were not live-tested. Usage at this checkpoint was 67% remaining for five hours and 35% remaining weekly.

### Featured roles and Peanuts

The four featured summaries now state Aidan’s role in both views. Peanuts has blue courthouse artwork and a private client note with a CEO mail link. Verified the gallery, Peanuts reader, mailto destination and Back at 390 and 768 CSS pixels under reduced motion. TypeScript, lint and all 48 Journey tests passed.

### Project roles and services

Featured roles appear separately from descriptions. Consultant opens the existing Calendly booking URL. Peanuts lists the security audit, MVP build and ongoing support and opens the same services and calculator used at the summit. Active markers are green and Peanuts shares the muted Federated Learning palette. Verified the booking target and services → calculator → services → Peanuts → Projects at 390 and 768 px. TypeScript, lint and 48 tests passed.

### Journey previews, toolbox and game entry

- The Projects route and Journey now share PalletoCover, based on the live site's koi photo, five swatches and Wet Pavement, Bright Fish caption. No App Store screenshot assets needed.
- Videos uses the original work and wander clips. Tested manual play and pause at 390 and 768 px, automatic pause when leaving the chapter or entering Explore, and playback on return. Reduced motion starts with posters.
- Tools features a clickable HEIC converter preview, My Gym Tracker and the free developer tools teaser. Federated Learning stays in Projects. Verified the converter shortcut, shelf navigation and summit game entry with the skier button.
- TypeScript, targeted lint and 48 tests passed. Usage snapshot was 28% remaining for five hours and 29% weekly.

### Winter snow and carving

Winter snow now reaches farther down the valley and across steep faces, with lighter shadows and broken forest cover. The wind field in player/ski.ts and TERRAIN_FRAG drives powder and ice. Keep those formulas together. Groomed runs have less grip variation and tucking reduces the change in drag to protect high-speed wing landings. Snow depth is simulated through shading, turns and resistance. Ground heights are unchanged.

SkiTracks stamps both edges into a rolling 38.4 m terrain texture. Carves load the outer edge and braking broadens the scrape. Tracks clear on return to Tour or Summer. Also corrected the streamed map line stride in World.seatBucket to match six values per segment. Verified with check-game.sh (50 tests including landing and summit-to-town coverage), targeted ESLint and a Chromium ski preview on the lower mountain.

### Slow scrolling and first paint

Journey readers now travel as native sticky sheets. Wheel and touch input stay with the page until a tall reader pins. Only the explicit Continue button animates scroll. Keep the cards independent of camera catch-up opacity and avoid sampling canvas colours during motion.

The HTML includes the title and responsive WebP captures of the actual lake scene at t=0 (1280×800 and 490×940, low tier, both seasons). Regenerate from the terrain canvas if the opening composition changes. The rendered world starts at the current scroll position. Shared terrain files preload, images decode as each arrives, and Travel, video posters and game HUD wait until needed. Low-tier DPR tops out at 1.15.

Verified with 50 tests, targeted lint, and journey-tools/reader-scroll.mjs in Chromium. The script holds back terrain, pauses and reverses across all six readers, then releases the download at Summit. Live wheel and emulated touch checks kept About aligned and Explore returned to About. Physical iOS and Android performance remains unmeasured.

### Freestyle controls and side hits

In Explore, use WASD for the approach and press arrows in the air for spins, flips or diagonal corks. Release to level out. E/R tweak, T tucks, Y spreads, X resets and F interacts. The camera follows travel independently. A straight 10 m drop is survivable on skis and bikes. Extreme impacts and badly unfinished rotations still bail.

Seven rock kickers flank the descent. Three fallen logs have pine glades, with five metal rails including one to the right about 85 m down each jump park. Approach straight above 3 m/s and tap Space to pop off. The feature placements live in src/game/features.ts and jumps.ts.

All 55 checks passed with targeted lint. Replays cover both sports on each new feature and the summit route into Zermatt. Chromium smoke test covered a keyboard spin and right tweak in the glade. Full terrain coverage was tested offline with loaded chunks. Check the feel on a hardware GPU when tuning further.

### Air grabs and linked terrain

Press Space again in flight for a random grab. Tap for a short hold or keep pressing through the trick. The rider releases before touchdown. Skis get mute, tail and safety grabs. Bikes get seat and tire grabs. Hold down plus left or right for a rodeo and tap Space to add a grab. The launch press alone never triggers a grab.

Explore now has 23 more lines alongside pistes. Each starts with a fallen log, rail, box or pipe and leads to a rock takeoff 66 m downhill. Short bars mark grinds on the minimap. Tree islands are filtered against mapped routes and buildings before rendering and collision. Only nearby feature instances draw.

All 56 checks and targeted lint passed. The terrain replay links each new grind to its jump in both seasons with loaded terrain. In Chromium, the Furi line at (1568, -4928), yaw 1.773, gave a clean log slide, Space pop, rodeo and tail grab via keyboard events. The crossed mute was also visually checked in the chase camera. Real-device frame rates remain unmeasured.

### Matterhorn recovery and ski grabs

Failed winter summit flights restart on skis at Meadow Flow. Press W to ride straight to the first jump 42 m ahead. Clean landings still feed the Hörnli route. The contact shadow follows the ground independently of rider rotation. Mute, safety and tail grabs use a sideways reach and staggered legs.

All 57 checks and targeted lint passed. Terrain replay covers cutting the wing, recovering and landing the first jump. Chromium chase camera checks covered the restart and all three grabs. The rig test sweeps full rotations on a slope. Physical devices remain untested.

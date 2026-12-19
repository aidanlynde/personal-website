# Journey playtest and redesign plan

Local development build at `47a876f` · December 17, 2026

**Keep the illustrated Alps. Change what happens in the first ten seconds of play.** A rider should see a path they want to take, feel the first turn immediately and know what they're trying to reach. Reading gets its own quiet moment before that ride.

## What happened in play

I scrolled about 4.25 screens into About, entered Explore, used quick travel to visit all six destinations, switched to a bike, launched the paraglider and left in flight. Back to Tour landed around screen 83 of 85 and put the summit newsletter in front of me again. A second pass covered the lake, town and a window resize. The observations below are from summer in the Codex browser. Winter, lifts, the complete climb, gamepads, phone behavior and production performance still need separate tests.

| Stop | What I saw | First improvement |
|---|---|---|
| Stellisee · About | The lake reflection and mountain silhouette sell the whole concept. A vertical post filled the center of one starting view and obscured the player. | Test the camera behind every spawn. Start facing a rideable lakeside bend. |
| Zermatt · Projects | Quick travel opened Projects. After closing it I faced a grassy slope and blank walls. The map calls this 04 and the reader calls it 02/06. | Face down the main street toward a landmark. Use place and content names, drop competing numbers. |
| Furi · Videos | The chapter opens, but mostly promises future content. | Offer a short bridge crossing with an obvious finish. Keep the copy short until there is a film. |
| Schwarzsee · Tools | Q dismissed Tools and mounted the bike. I reached 19 km/h by the chapel with very little indication of the best line. | Keep Q inactive while reading. Frame the first downhill turn and mark the exit. |
| Hörnli Hut · Travel | At 639 × 725 the world map and minimap competed, and the card overlapped the climb prompt. The tour's hut text is still a placeholder. | Give Travel the full reader. After dismissal show one climb prompt. Replace the placeholder. |
| Matterhorn · Contact | The player was moving at 20 km/h behind the newsletter without a movement command on arrival. Launching was the highlight. A dark stippled mass obscured the valley and the minimap covered part of the canopy. | Use a stable launch pose, test the airborne render layers individually, and give the horizon priority. |

At narrow desktop width, selecting the Stellisee map marker once took me to Zermatt. The list worked. Recheck hit areas under zoom before treating this as a confirmed mapping defect. The map labels crowd together and the legend overlaps the list panel.

## 1 · Make reading and playing mutually exclusive

Implement first in `src/game/Game.ts`, `store.ts`, `ui/GameHud.tsx`, `ui/GameCard.tsx`, `src/journey/Stage.tsx` and `Overlay.tsx`.

- **Tour → Explore.** Save a bookmark with chapter, relative scroll within its reading interval or gap, camera distance and focus target. Stop scroll inertia, make the tour inert and clear held keys. If entering from a visible content chapter, land at its associated checkpoint. Between chapters, drop onto the nearby trail. Keep a short camera handoff, with reduced-motion support.
- **Arrival → reader.** Explicit travel always opens the selected content once after landing, including revisits. Pass the destination ID through the transition. Do not depend on an incidental radius test. Settle the player on safe ground before the first simulation step. A first deliberate on-foot arrival also opens the reader. At speed or in flight offer a prompt to stop and read. Never interrupt a run for a flyover.
- **Reader → play.** Show one scrollable, keyboard-accessible dialog over a composed still view. Keep its title and bottom action visible. Hide minimap, speed, season switch, prompts, controls and discovery toast. Pause physics and camera input, including controller input. Keep links, forms and the travel map functional. Escape or “Start exploring” dismisses it. Clear held input and require a fresh press. Provide “Read again” nearby. First-use hints come afterward, one at a time.
- **Play → map or help.** Give one state authority over the active surface. Escape closes only that surface. Reject or queue travel during entry, cancel old arrivals when superseded and reset arrival state on exit. Today the HUD can open a map during entry while travel only accepts requests in Explore. Help and cards can also mount together.
- **Back to Tour.** Restore the bookmark by default even after several jumps. Recalculate pixels after resize, update Lenis, camera and chapter together, then reveal the tour and restore focus. Offer “View this chapter in tour” as an explicit alternative using the chapter ID. Nearest trail position cannot recover intent. Travel appears early in the tour but belongs to the hut in Explore.

The current game freezes for a map or flight between stops, but keeps updating behind a card. A 60–80 m horizontal trigger ignores altitude, walking away or switching activity closes the card, and leaving clears the visible card without consistently resetting its trigger. In the tour, scroll decides which content is interactive while camera lag separately controls opacity. Couple focus and hit testing to actual visibility. Hidden sections should be inert.

**Acceptance test** — Start mid-About, jump via the list to all six places in both directions, read and close each, then return. Repeat from Travel, an empty stretch and Summit using map pins. Confirm exactly one reader per arrival, no drift for 10 seconds, no background shortcuts, no repeated card after dismissal and the original tour framing on exit. Repeat with rapid E/M/Escape, resize, reduced motion, held movement, email focus and tab navigation. Test at 600, 639, 1024 and 1512 CSS pixels wide.

## 2 · Measure stalls separately from control response

Short samples from a temporary frame meter in Stage, removed after the test. Each sample spanned roughly 2.5 seconds. Sizes below are drawing-buffer pixels. These are browser frame callbacks, not GPU completion times or end-to-end input latency.

| Scene | Buffer | Frames/s | 95th percentile interval | Longest interval |
|---|---|---:|---:|---:|
| Summit tour | 958 × 1087 | 117 | 9.3 ms | 79.1 ms |
| Summit Explore | 958 × 1087 | 116 | 12.4 ms | 26.6 ms |
| Lake bike | 958 × 1087 | 120 | 9.0 ms | 10.4 ms |
| Larger cycling sample | 1512 × 900 | 119 | 9.2 ms | 32.2 ms |
| Town on foot | 2268 × 1350 | 119 | 9.2 ms | 20.6 ms |

These samples do not reproduce sustained low FPS. They miss cold-start costs and cannot establish the cause of a hitch. Record three cold and three warm runs in the production build on the target display. Include first E, opening M, long jumps, town turns, lake reflection, winter snow and summit launch. Log frame intervals, long tasks, input-to-first-visible-turn, terrain builds, map work, draw calls and GPU time where available. Target p95 under 18 ms at 60 Hz, no repeated 50 ms stalls and visible steering within 50 ms.

- **Handling first.** Bike steering takes 200 ms to reach full lock and 400 ms to reverse at the current rate. Bike and ski camera yaw takes 250 ms to close half the gap. Foot follow can take 2.5 seconds to close half. Test a faster initial steering response, quicker reversal, immediate rider lean and a shorter chase delay. Keep damping on bumps. Let explicit input beat trail assist. Compare the same slalom for missed turns and countersteering. Keep the fixed 120 Hz physics step.
- **Tour latency.** Wheel smoothing, a second camera spring, direction smoothing and a 0.9 s panel fade can stack. Drive camera and chapter visibility from a shared progress value. Test a quick flick and reversal. A chapter should be readable when the camera arrives.
- **Profile before reducing detail.** Compare minimap on/off, map generation, chunk construction, lake reflection and print passes separately. If map-bound, cache local tiles and refresh the background at 10–15 Hz while drawing the player every frame. If GPU-bound, scale reflection and internal resolution before compromising ink edges. If travel spikes dominate, prepare destination terrain during the flight and budget mesh uploads. Re-measure each change.

## 3 · Build one excellent run before expanding

Prototype a **45–90 second Schwarzsee descent**. Scout the real terrain and ride it end to end before placing markers. Show the first bend from the reader background. Offer “Ride downhill” and “Free explore”. Start already mounted, facing downhill. Teach steering on a broad turn, then give a choice between an easy sweeping line and a rocky shortcut. Rejoin for a small jump and a visible finish. One button restarts immediately without repeating the reader or flight.

Use printed trail posts, tire marks, stronger ground contact, wind and freewheel sound with mute. Put a small finish stamp on the map. Keep times optional and all portfolio content accessible. Test with five first-time players. Aim for four to find the route unaided and three to voluntarily retry. If they miss the first bend, fix sightlines and steering before adding more routes.

Then pair the hut climb with a summit glide to a visible landing meadow. Let players launch directly from the summit too. Use the same route language for winter carving and a short lakeside introduction. Preserve quiet free roam throughout. Defer more sports, large progression systems and a visual overhaul until the first run earns a replay.

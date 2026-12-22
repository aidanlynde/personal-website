# Snow Bunny 🐰

**A new mountain every day.** Paraglide off the summit through the rings, land on the meadow, then ski the run:
gates, carrots, kickers and tricks, to the finish. Three runs a day, your best one goes on the public leaderboard,
and a spoiler-free result to share, Wordle-style. Plays on a computer (keyboard or gamepad) and on a phone (touch).

Built from the ski and paraglide mechanics and the four-ink lithograph look of the Explore game on
aidanlynde.com/journey, with a bunny instead of the skier and one extra spot ink (carrot orange).

## Run it

```bash
npm install
npm run dev            # http://localhost:3100
```

Other scripts:

```bash
npm run build && npm start      # production build
npm run typecheck
npm run sim -- 30               # an autopilot flies and skis the next 30 days' mountains; all should finish
npm run sim -- 2027-02-14       # one day, with an event log
node scripts/shots.mjs          # screenshots of the running app (desktop + phone) into shots/
```

`?day=YYYY-MM-DD` on the page loads another day's mountain (handy for testing; the server only accepts scores for a
day while it is "today" somewhere on Earth).

## Deploy (snowbunny.app)

It is a plain Next.js 14 app, so Vercel is the easy path:

1. Push this folder as its own repository (or point a Vercel project at this folder as the root directory).
2. Create a Postgres database (Neon, Supabase, Vercel Postgres or Railway all work) and set `DATABASE_URL`. The
   table creates itself on first use. Without `DATABASE_URL` the leaderboard lives in memory, which is fine locally
   but resets on every deploy and isn't shared between serverless instances.
3. Set `NEXT_PUBLIC_EPOCH` to launch day (YYYY-MM-DD). That day is puzzle #1. It defaults to 2026-12-22.
4. Add `snowbunny.app` as the project's domain and point the DNS at Vercel.

## How it works

```
src/game/
  daily.ts        today's key (local calendar date, like Wordle), puzzle numbers, the server's open window
  rng.ts          FNV hash + mulberry32: the date seeds everything
  course.ts       the daily mountain: grade profile, winding line, gorge and launch peak, kickers, gates, carrots,
                  rings, trees, wind, sun, conditions and a name. Pure and deterministic (the server rebuilds it)
  scoring.ts      points, the run summary, and validation of a summary against the day's course
  sim/            headless physics at a fixed 120 Hz, ported from the site: ski.ts (carve/skid/hockey stop/tuck/
                  skate), glide.ts (wing polar, bank, speed bar, flare), tricks.ts, common.ts; run.ts is the state
                  machine: launch -> glide -> touchdown -> ski -> finish, crashes and respawns, scoring events
  render/         the lithograph: every material writes ink coverage for four plates (sage, pine, slate, ink) plus
                  a carrot spot plate, and geometry for the outline pass; world.ts prints them onto paper.
                  scene.ts builds the terrain, ranges, forest and props; bunny.ts the bunny, wing and ski tracks
  camera.ts       chase camera (summit shot, glide, ski, finish orbit)
  input.ts        keyboard, gamepad, touch
  Game.ts         the loop and the HUD store
src/ui/           React: title card, HUD, touch pad, results, share text, leaderboard
src/app/api/leaderboard/route.ts   GET the board, POST a run, PATCH your name
src/lib/store.ts  Postgres (or in-memory) storage: one row per player per day keeps their best run
```

**Fair-ish scores.** The client never sends its total. It sends the run summary (rings, carrots, which gates were
clean, the moves landed off each kicker, wipeouts, time); the server rebuilds the day's course, rejects anything the
course doesn't allow (more rings than exist, a kicker scored twice, an impossible time) and computes the score itself.
That stops casual tampering, not a determined cheat who replays a perfect summary; a replay check (sending inputs and
re-simulating on the server) would be the next step if the board needs it.

**Scoring.** Ring 150 · gate 100, +25 per gate in a clean streak (to +100) · carrot 25 · sky carrot (above each
kicker's landing) 75 · spin 200, flip 300, the jump's total multiplied by the number of moves in it · airtime 40/s ·
time bonus 10 per second under 1.25 × par · wipeout −100. Tricks only score off kickers (hop tricks are for style),
and each kicker counts once (your best landing on it).

**Tuning.** Course shape and feature counts: `makeCourse` in `course.ts`. Points: `POINTS` in `scoring.ts`. Runs per
day: `ATTEMPTS`. Inks: `render/palette.ts`. Snow, light bands and piste markings: `TERRAIN_FRAG` in `render/shaders.ts`.

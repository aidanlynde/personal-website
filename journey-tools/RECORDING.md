# Real-time recordings of /journey

`film.mjs` frame-steps a deterministic render; these two tools instead record what a reader actually sees,
in real time with real input, so pacing, smoothness and glitches can be judged.

## Record

Needs the dev server running (default `http://localhost:3001/journey`, or set `JOURNEY_URL` / `--url`).

```
node journey-tools/record.mjs --scenario opening       # steady | opening | flick | jump | drag | all (default), comma lists ok
node journey-tools/record.mjs --scenario steady --from 0.5 --to 1   # part of the page (fractions); --max 240 s cap
```

- Headless Chromium on the GPU (ANGLE/Metal). It checks the WebGL renderer and the idle frame rate first and
  falls back to a headed window at x=2000 if it gets a software renderer or < 45 fps (`--headed` forces it).
- Input is real: `page.mouse.wheel` notches (drive Lenis), End/Home keys, a mouse drag.
- Video: CDP `Page.startScreencast` JPEG frames with their own timestamps, assembled into a 30 fps CFR MP4
  (each frame is held until the next one arrived, so timing is true even when capture is uneven).
- Telemetry: an in-page rAF loop records `t, scrollY, progress, s, cam pos, cam dir, alt` every frame, plus a
  header with chapter offsets, camera anchors, renderer and frame pacing.
- Output: `journey-shots/rec/<scenario>.mp4` and `<scenario>.telemetry.json` (git-ignored). `--keep-frames`
  keeps the raw JPEGs; `--seed` changes the wheel cadence.

Scenarios: `steady` (reader-pace wheel bursts top to bottom), `opening` (first 15%), `flick` (3 fast flicks
down and 2 up from just before Zermatt), `jump` (End, wait, Home, wait), `drag` (look-around drag in a card-free
row, then steady scrolling).

## Analyse

```
node journey-tools/motion.mjs journey-shots/rec/opening.mp4 [--telemetry file.json] [--top 10]
```

Writes `<name>.motion.csv` (per video frame: motion energy, scroll px/s, camera m/s and deg/s, scrollY, s,
chapter, camera stretch), `<name>.chart.png` and `<name>.sheet.png` (a frame every 0.5 s, labelled; split into
`.sheet-N.png` for long runs), and prints a summary: frame pacing, camera speed per chapter and per trail
stretch, and ranked glitch candidates:

- motion spike: frame difference > 4x the median of the surrounding second
- camera teleport: `s` jumps > 150 m in one frame
- camera freeze: progress exactly still for >= 8 frames while the page scrolls
- camera jerk: speed changes by > max(30 m/s, 6x the local median change) in one frame
- frame stall: > 50 ms between animation frames

Caveats: camera angular speed comes from `info().cam`, which leaves out the drag look-around and the idle
sway. Some 30 fps frames repeat their predecessor when the screencast delivered nothing new in that 33 ms;
these are filled in for the motion statistics and counted in the summary. If the dev server hot-reloads during a
run, stalls can come from that, so re-record before you trust a stall.

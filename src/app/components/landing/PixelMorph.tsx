"use client";

import { useEffect, useRef, useState } from "react";

/*
  Pixel-art "life" icons that rebuild themselves into one another.
  Each icon is a 16×16 bitmap: "#" = main pixel, "o" = accent pixel, "." = empty.
  On a change every block flies from a spot in the old icon to a spot in the new one,
  with its own start delay and a slight arc, so the shape comes apart and reassembles.

  <PixelGlyph icon="music" />  morphs whenever `icon` changes (used by the rotating headline).
  <PixelMorph />               cycles through the life icons on its own (used in the hero).
*/

const GRID = 16;

export const LIFE_ICONS = {
  laptop: [
    "................",
    "..############..",
    "..#..........#..",
    "..#.ooo......#..",
    "..#.....ooo..#..",
    "..#.oo.......#..",
    "..#.....oooo.#..",
    "..#.ooo......#..",
    "..#..........#..",
    "..############..",
    "................",
    ".##############.",
    "################",
    "################",
    ".##############.",
    "................",
  ],
  music: [
    "................",
    ".....##########.",
    ".....##########.",
    ".....#........#.",
    ".....#........#.",
    ".....#........#.",
    ".....#........#.",
    ".....#........#.",
    ".....#........#.",
    "..####.....####.",
    ".#####....#####.",
    "######...######.",
    "######...######.",
    ".####.....####..",
    "................",
    "................",
  ],
  plane: [
    ".......##.......",
    "......####......",
    "......####......",
    "......####......",
    "......####......",
    "....########....",
    "..############..",
    "################",
    "##....####....##",
    "......####......",
    "......####......",
    "......####......",
    ".....######.....",
    "....########....",
    "....##....##....",
    "................",
  ],
  mountain: [
    "................",
    "............oo..",
    "...........oooo.",
    "...........oooo.",
    "......#.....oo..",
    ".....###........",
    "....#####.......",
    "....######..#...",
    "...########.###.",
    "..##############",
    ".###############",
    "################",
    "################",
    "################",
    "................",
    "................",
  ],
  palette: [
    "................",
    ".....######.....",
    "...##########...",
    "..##o###o#####..",
    ".##############.",
    ".#o#########o##.",
    "################",
    "#######...######",
    "#######...#####.",
    ".##############.",
    ".####o###o####..",
    "..###########...",
    "....#######.....",
    "................",
    "................",
    "................",
  ],
  camera: [
    "................",
    "................",
    "....####........",
    "...######.......",
    ".##############.",
    ".##############.",
    ".#####....###o#.",
    ".####.oooo.####.",
    ".####.oooo.####.",
    ".####.oooo.####.",
    ".#####....#####.",
    ".##############.",
    ".##############.",
    "................",
    "................",
    "................",
  ],
  book: [
    "................",
    "................",
    ".####......####.",
    "#....##..##....#",
    "#.oo...##...oo.#",
    "#......##......#",
    "#.ooo..##..ooo.#",
    "#......##......#",
    "#.oo...##...oo.#",
    "#......##......#",
    "#.ooo..##..ooo.#",
    "#......##......#",
    "#####..##..#####",
    ".....######.....",
    "................",
    "................",
  ],
} as const;

export type LifeIcon = keyof typeof LIFE_ICONS;

const HERO_CYCLE: LifeIcon[] = ["laptop", "music", "plane", "mountain", "palette", "camera"];

type Px = { x: number; y: number; accent: boolean };

function pixelsOf(rows: readonly string[]): Px[] {
  const out: Px[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < GRID; x++) {
      const c = row[x];
      if (c === "#" || c === "o") out.push({ x, y, accent: c === "o" });
    }
  });
  // Drop every icon so its lowest blocks sit on the grid's bottom row; with the glyph's
  // bottom edge on the text baseline, every icon then stands on the line like a letter.
  const drop = GRID - 1 - Math.max(...out.map((p) => p.y));
  for (const p of out) p.y += drop;
  // Order by angle around the centre so neighbouring blocks travel to neighbouring spots.
  const c = (GRID - 1) / 2;
  return out.sort((a, b) => Math.atan2(a.y - c, a.x - c) - Math.atan2(b.y - c, b.x - c) || a.y - b.y);
}

const PIXELS = Object.fromEntries(
  Object.entries(LIFE_ICONS).map(([k, rows]) => [k, pixelsOf(rows)])
) as Record<LifeIcon, Px[]>;

type Particle = { from: Px; to: Px; delay: number; arc: number };

function pairUp(a: Px[], b: Px[]): Particle[] {
  const n = Math.max(a.length, b.length);
  const out: Particle[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      from: a[Math.floor((i * a.length) / n)],
      to: b[Math.floor((i * b.length) / n)],
      delay: Math.random() * 380,
      arc: (Math.random() - 0.5) * 3.2,
    });
  }
  return out;
}

const HOLD_MS = 2300;
const MOVE_MS = 760;
const MORPH_MS = MOVE_MS + 380; // longest delay + travel
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// "light" = white blocks with a soft glow, for use on the photo; "dark" = ink on a light page.
const TONES = {
  alpine: { main: [21, 23, 27], accent: [79, 112, 137], glow: "" },
  light: { main: [255, 255, 255], accent: [155, 227, 181], glow: "rgba(255,255,255,0.55)" },
  dark: { main: [26, 26, 26], accent: [46, 125, 80], glow: "" },
} as const;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** One pixel icon; rebuilds itself into the new icon whenever `icon` changes. Size it with CSS. */
export function PixelGlyph({ icon, tone = "light", className }: { icon: LifeIcon; tone?: keyof typeof TONES; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ morphTo: (next: LifeIcon) => void } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const colors = TONES[tone];

    // Size is read from CSS and re-read on resize, so the glyph can scale with its text.
    let size = 0;
    let cell = 0;
    let gap = 0;
    let last: { x: number; y: number; col: readonly number[] }[] = [];
    const fit = () => {
      const css = canvas.clientWidth;
      if (!css || css === size) return false;
      size = css;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(css * dpr);
      canvas.height = Math.round(css * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cell = css / GRID;
      gap = cell * (cell >= 5 ? 0.12 : 0.1);
      return true;
    };
    const draw = (px: { x: number; y: number; col: readonly number[] }[]) => {
      last = px;
      ctx.clearRect(0, 0, size, size);
      ctx.shadowColor = colors.glow || "transparent";
      ctx.shadowBlur = colors.glow ? Math.max(2, cell * 0.6) : 0;
      for (const p of px) {
        ctx.fillStyle = `rgb(${p.col[0]},${p.col[1]},${p.col[2]})`;
        ctx.fillRect(p.x * cell + gap / 2, p.y * cell + gap / 2, cell - gap, cell - gap);
      }
    };
    const still = (name: LifeIcon) =>
      draw(PIXELS[name].map((p) => ({ x: p.x, y: p.y, col: p.accent ? colors.accent : colors.main })));

    let current: LifeIcon = icon;
    let raf = 0;
    fit();
    still(current);
    const ro = new ResizeObserver(() => {
      if (fit()) draw(last);
    });
    ro.observe(canvas);

    api.current = {
      morphTo(next) {
        if (next === current) return;
        cancelAnimationFrame(raf);
        if (reducedMotion() || document.hidden) {
          current = next;
          still(current);
          return;
        }
        const parts = pairUp(PIXELS[current], PIXELS[next]);
        current = next;
        const start = performance.now();
        const frame = (now: number) => {
          const t0 = now - start;
          draw(
            parts.map((p) => {
              const t = ease(Math.min(1, Math.max(0, (t0 - p.delay) / MOVE_MS)));
              const dx = p.to.x - p.from.x;
              const dy = p.to.y - p.from.y;
              const len = Math.hypot(dx, dy) || 1;
              // bow each block's path sideways a little so they swirl rather than slide
              const bow = Math.sin(Math.PI * t) * p.arc;
              const fc = p.from.accent ? colors.accent : colors.main;
              const tc = p.to.accent ? colors.accent : colors.main;
              return {
                x: p.from.x + dx * t + (-dy / len) * bow,
                y: p.from.y + dy * t + (dx / len) * bow,
                col: fc.map((v, k) => Math.round(v + (tc[k] - v) * t)),
              };
            })
          );
          if (t0 < MORPH_MS) raf = requestAnimationFrame(frame);
          else still(current);
        };
        raf = requestAnimationFrame(frame);
      },
    };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      api.current = null;
    };
    // The canvas is set up once per tone; icon changes go through morphTo below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tone]);

  useEffect(() => {
    api.current?.morphTo(icon);
  }, [icon]);

  return (
    <span className={`pixel-glyph ${className ?? ""}`} aria-hidden="true">
      <canvas ref={canvasRef} />
    </span>
  );
}

/** Hero glyph: cycles through the life icons, pausing while off screen or in a hidden tab. */
export default function PixelMorph({ tone = "light", start = "laptop" }: { tone?: keyof typeof TONES; start?: LifeIcon } = {}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [i, setI] = useState(() => Math.max(0, HERO_CYCLE.indexOf(start)));

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion()) return;
    let visible = true;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (visible && !document.hidden) {
          setI((n) => (n + 1) % HERO_CYCLE.length);
          schedule(HOLD_MS + MORPH_MS);
        }
      }, ms);
    };
    const io = new IntersectionObserver(([e]) => {
      const was = visible;
      visible = e.isIntersecting;
      if (visible && !was) schedule(900); // coming back into view
    });
    io.observe(el);
    const onVis = () => !document.hidden && visible && schedule(900);
    document.addEventListener("visibilitychange", onVis);
    schedule(HOLD_MS);
    return () => {
      clearTimeout(timer);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <span ref={ref} className="pixel-glyph-wrap">
      <PixelGlyph icon={HERO_CYCLE[i]} tone={tone} />
    </span>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

/*
  A small pixel-art "life" icon that rebuilds itself into the next one.
  Each icon is a 16×16 bitmap: "#" = main pixel (white), "o" = accent pixel (mint), "." = empty.
  On every transition each block flies from a spot in the current icon to a spot in the next,
  with its own start delay and a slight arc, so the shape comes apart and reassembles.
*/

const GRID = 16;

const ICONS: { label: string; rows: string[] }[] = [
  {
    label: "shipping products",
    rows: [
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
  },
  {
    label: "making music",
    rows: [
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
  },
  {
    label: "seeing the world",
    rows: [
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
  },
  {
    label: "chasing summits",
    rows: [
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
  },
  {
    label: "making art",
    rows: [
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
  },
  {
    label: "capturing moments",
    rows: [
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
  },
];

type Px = { x: number; y: number; accent: boolean };

function pixelsOf(rows: string[]): Px[] {
  const out: Px[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < GRID; x++) {
      const c = row[x];
      if (c === "#" || c === "o") out.push({ x, y, accent: c === "o" });
    }
  });
  // Order by angle around the centre so neighbouring blocks travel to neighbouring spots.
  const c = (GRID - 1) / 2;
  return out.sort((a, b) => Math.atan2(a.y - c, a.x - c) - Math.atan2(b.y - c, b.x - c) || a.y - b.y);
}

const ICON_PIXELS = ICONS.map((i) => pixelsOf(i.rows));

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
const WHITE = [255, 255, 255];
const MINT = [155, 227, 181];

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * `variant="glyph"` renders just the icon, sized by CSS (e.g. inline with a headline);
 * `variant="card"` wraps it in a glass card with a caption.
 */
export default function PixelMorph({ variant = "glyph" }: { variant?: "glyph" | "card" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [labelIdx, setLabelIdx] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Size is read from CSS and re-read on resize, so the glyph can scale with its text.
    let size = 0;
    let cell = 0;
    let gap = 0;
    let last: { x: number; y: number; col: number[] }[] = [];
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

    const draw = (px: { x: number; y: number; col: number[] }[]) => {
      last = px;
      ctx.clearRect(0, 0, size, size);
      ctx.shadowColor = "rgba(255,255,255,0.55)";
      ctx.shadowBlur = Math.max(2, cell * 0.6);
      for (const p of px) {
        ctx.fillStyle = `rgb(${p.col[0]},${p.col[1]},${p.col[2]})`;
        ctx.fillRect(p.x * cell + gap / 2, p.y * cell + gap / 2, cell - gap, cell - gap);
      }
    };
    const still = (i: number) =>
      draw(ICON_PIXELS[i].map((p) => ({ x: p.x, y: p.y, col: p.accent ? MINT : WHITE })));

    fit();
    let current = 0;
    still(current);
    const ro = new ResizeObserver(() => {
      if (fit()) draw(last);
    });
    ro.observe(canvas);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => ro.disconnect();

    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let visible = true;
    let morphing = false;

    const morph = () => {
      if (!visible || document.hidden) return; // resumes via the observer / visibility handler
      const next = (current + 1) % ICONS.length;
      const parts = pairUp(ICON_PIXELS[current], ICON_PIXELS[next]);
      const start = performance.now();
      morphing = true;
      setLabelIdx(next);

      const frame = (now: number) => {
        const t0 = now - start;
        draw(
          parts.map((p) => {
            const t = ease(Math.min(1, Math.max(0, (t0 - p.delay) / MOVE_MS)));
            const x = p.from.x + (p.to.x - p.from.x) * t;
            const y = p.from.y + (p.to.y - p.from.y) * t;
            // bow each block's path sideways a little so they swirl rather than slide
            const bow = Math.sin(Math.PI * t) * p.arc;
            const dx = p.to.x - p.from.x;
            const dy = p.to.y - p.from.y;
            const len = Math.hypot(dx, dy) || 1;
            const fc = p.from.accent ? MINT : WHITE;
            const tc = p.to.accent ? MINT : WHITE;
            return {
              x: x + (-dy / len) * bow,
              y: y + (dx / len) * bow,
              col: fc.map((v, k) => Math.round(v + (tc[k] - v) * t)),
            };
          })
        );
        if (t0 < MORPH_MS) {
          raf = requestAnimationFrame(frame);
        } else {
          current = next;
          still(current);
          morphing = false;
          timer = setTimeout(morph, HOLD_MS);
        }
      };
      raf = requestAnimationFrame(frame);
    };

    const resume = () => {
      if (visible && !document.hidden && !morphing) {
        clearTimeout(timer);
        timer = setTimeout(morph, 900);
      }
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      resume();
    });
    io.observe(canvas);
    document.addEventListener("visibilitychange", resume);
    timer = setTimeout(morph, HOLD_MS);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);

  if (variant === "glyph") {
    return (
      <span className="pixel-glyph" aria-hidden="true">
        <canvas ref={canvasRef} />
      </span>
    );
  }
  return (
    <div className="pixel-card" aria-hidden="true">
      <canvas ref={canvasRef} className="pixel-canvas" />
      <span key={labelIdx} className="pixel-label">
        {"// "}
        {ICONS[labelIdx].label}
      </span>
    </div>
  );
}

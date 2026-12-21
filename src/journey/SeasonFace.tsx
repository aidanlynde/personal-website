'use client';

import { useEffect, useRef } from 'react';
import type { Season } from './Overlay';
import { INKS } from './palette';
import styles from './overlay.module.css';

const grid = 40;
const cold = [INKS.black, INKS.blue, '#526d87', '#859bad', '#b6c2c8', INKS.paper];
const hot = [INKS.black, INKS.mid, '#768a74', INKS.light, '#c7c7ac', INKS.paper];

function draw(ctx: CanvasRenderingContext2D, season: Season, t: number) {
  const winter = season === 'winter';
  const palette = winter ? cold : hot;
  const [ink, shadow, , , , highlight] = palette;
  const white = '#f3f0e6';
  const shiver = winter && t % 3.6 < 1.35;
  const breath = Math.round(Math.sin(4*t));
  ctx.clearRect(0, 0, grid, grid);
  ctx.save();
  ctx.translate(shiver ? Math.round(Math.sin(39*t)) : 0, winter ? 0 : breath);
  const rect = (color: string, x: number, y: number, w: number, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  // Quantized lighting and a one-pixel outline.
  for (let y = 3; y <= 36; y++) {
    for (let x = 3; x <= 36; x++) {
      const r = Math.hypot(x-19.5, y-19.5);
      if (r > 17) continue;
      // Keep the halftone fixed on the face while it moves.
      const stipple = ((x*13 + y*7 + x*y*3) % 17) / 17 - .5;
      const light = Math.hypot(x-16, y-12) + 4*stipple;
      const shade = r > 16 ? 0 : r > 15 ? 1 : light < 9 ? 4 : light < 15 ? 3 : light < 21 ? 2 : 1;
      rect(palette[shade], x, y, 1);
    }
  }
  for (const flip of [false, true]) {
    ctx.save();
    if (flip) { ctx.translate(grid, 0); ctx.scale(-1, 1); }
    // Worried eyebrows lift during a shiver or pant.
    const brow = (winter ? 11 : 12) - (shiver || (!winter && breath < 0) ? 1 : 0);
    rect(ink, 9, brow+2, 4, 2);
    rect(ink, 12, brow+1, 3, 2);
    rect(ink, 14, brow-1, 2, 3);
    if (winter && t % 4.3 < 4.1) {
      rect(ink, 12, 16, 4, 5);
      rect(ink, 13, 15, 2, 7);
      rect(highlight, 13, 16, 1);
    } else {
      rect(ink, 10, 17, 3, 2);
      rect(ink, 12, 18, 5, 2);
      rect(shadow, 10, 21, 5);
    }
    ctx.restore();
  }
  if (winter) {
    const jaw = shiver ? Math.round(Math.sin(27*t)) : 0;
    rect(ink, 9, 24, 22, 7+jaw);
    rect(ink, 11, 23, 18, 9+jaw);
    rect(white, 11, 24, 18, 7+jaw);
    rect(white, 10, 25, 20, 5+jaw);
    rect(shadow, 10, 27, 20);
    for (let x = 13; x < 29; x += 4) rect(shadow, x, 24, 1, 7+jaw);
    for (const [x,y,h] of [[7,11,6],[18,4,8],[30,9,5],[5,27,8],[31,28,6],[26,34,5]]) {
      rect(highlight, x-1, y, 3, 2);
      rect(white, x, y, 1, h);
      rect(highlight, x+1, y+1, 1, h-2);
    }
    const star = 4 + Math.round(2*Math.sin(t*3));
    rect(white, 31, star, 5);
    rect(white, 33, star-2, 1, 5);
  } else {
    rect(ink, 12, 24, 16, 6);
    rect(ink, 14, 23, 12, 9);
    rect(ink, 17, 28, 11, 7+breath);
    rect('#bb8070', 18, 28, 9, 7+breath);
    rect('#89594e', 20, 35+breath, 5);
    rect('#714d45', 22, 28, 1, 4);
    for (const [x,phase] of [[6,0],[32,.5]]) {
      const y = 10 + Math.floor(14*((t*.63+phase)%1));
      rect(INKS.blue, x-2, y+2, 5, 5);
      rect(cold[3], x-1, y, 3, 6);
      rect(white, x-1, y+3, 1, 2);
    }
  }
  ctx.restore();
}

export default function SeasonFace({ season }: { season: Season }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, elapsed = 0, last = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      clearInterval(timer);
      if (!visible || motion.matches || document.hidden) return;
      last = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        elapsed += (now-last)/1000;
        last = now;
        draw(ctx, season, elapsed);
      }, 1000/18);
    };
    draw(ctx, season, 0);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(canvas);
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      observer.disconnect();
      motion.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [season]);
  return <canvas className={styles.face} ref={ref} width={grid} height={grid} aria-hidden />;
}

'use client';

import { useEffect, useRef } from 'react';
import styles from './overlay.module.css';

// A small cutout of the Stellisee skyline. Draw whole pixels so the moving
// cloud banks and lake reflection stay crisp at the same scale as the rocks.
const grid = 48;
const inks = ['#15171b', '#2e4054', '#526d87', '#96abba', '#e3e0d6', '#f6f5ef'];
type Point = [number, number];

function draw(ctx: CanvasRenderingContext2D, time: number) {
  ctx.clearRect(0, 0, grid, grid);
  const bar = (color: number, x: number, y: number, width: number, height = 1) => {
    ctx.fillStyle = inks[color];
    ctx.fillRect(x, y, width, height);
  };
  // Scan-convert the outlines to avoid antialiasing along shared ridges.
  const facet = (color: number, points: Point[]) => {
    const ys = points.map(p => p[1]);
    for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
      const xs: number[] = [];
      points.forEach(([x0,y0], i) => {
        const [x1,y1] = points[(i+1) % points.length];
        if ((y0 > y) !== (y1 > y)) xs.push(Math.round(x0+(y+.5-y0)*(x1-x0)/(y1-y0)));
      });
      xs.sort((a,b) => a-b);
      for (let i = 0; i < xs.length; i += 2) bar(color, xs[i], y, xs[i+1]-xs[i]);
    }
  };
  const drift = Math.round(3*Math.sin(time*.54));
  for (let y = -5; y <= 5; y++) {
    const r = Math.round(Math.sqrt(29-y*y));
    bar(2, 11-r, 12+y, 2*r+1);
  }
  bar(3, 4+drift, 13, 8);
  bar(3, 6+drift, 12, 4);
  bar(3, 34-drift, 10, 9);
  bar(3, 37-drift, 9, 4);

  // Two lower summits frame the high, windward snow face.
  facet(0, [[1,31],[9,21],[12,19],[15,22],[24,9],[26,8],[31,18],[34,21],[38,16],[47,30],[47,34],[1,34]]);
  facet(2, [[2,31],[12,20],[17,26],[11,33]]);
  facet(4, [[4,29],[12,20],[10,25],[8,25]]);
  facet(1, [[12,20],[16,25],[10,31],[13,25]]);
  facet(2, [[30,28],[38,18],[46,31],[37,33]]);
  facet(4, [[32,27],[38,18],[37,23],[35,23]]);
  facet(1, [[38,18],[46,31],[39,27]]);
  facet(0, [[5,33],[15,23],[24,10],[26,9],[32,21],[43,34]]);
  facet(1, [[9,33],[25,10],[30,20],[40,33]]);
  facet(3, [[8,33],[18,20],[25,10],[23,20],[25,23],[19,30],[22,26],[17,33]]);
  facet(5, [[13,27],[25,10],[22,18],[19,20],[20,18]]);
  facet(4, [[11,32],[22,21],[19,26],[17,26]]);
  facet(2, [[25,11],[30,21],[28,20],[32,27],[27,22]]);
  facet(2, [[18,33],[26,25],[28,28],[26,27]]);
  facet(3, [[30,32],[33,28],[37,32]]);
  bar(0, 1, 33, 46);
  for (let y = 0; y < 8; y++) {
    const x = 3+2*y;
    const ripple = Math.round(2*Math.sin(time*2+y*1.8));
    bar(y%2 ? 2 : 3, x, 34+y, 48-2*x);
    bar(1, 16+y+ripple, 34+y, 16-2*y);
    bar(4, 13+y+ripple, 34+y, 5);
  }
  for (const [x,y] of [[4,26],[8,28],[42,25],[45,29]]) {
    bar(0, x, y, 1, 35-y);
    bar(0, x-1, y+2, 3, 2);
    bar(0, x-2, y+4, 5, 2);
  }
}

export default function PixelPeak() {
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
        draw(ctx, elapsed);
      }, 1000/10);
    };
    draw(ctx, 0);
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
  }, []);
  return <canvas className={styles.peak} ref={ref} width={grid} height={grid} aria-hidden />;
}

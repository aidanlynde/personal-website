'use client';

import { useEffect, useRef } from 'react';
import styles from './overlay.module.css';

const grid = 44;
const ink = ['#15171b', '#2e4054', '#526d87', '#96abba', '#e3e0d6'];

// A trefoil cast in the same inks as the terrain. Stamp circular sections
// into a tiny depth buffer so the ribbon passes over and under itself.
function draw(ctx: CanvasRenderingContext2D, depth: Float32Array, time: number) {
  depth.fill(-Infinity);
  ctx.clearRect(0, 0, grid, grid);
  const angle = time * .24, tilt = .42 * Math.sin(time * .55);
  const ca = Math.cos(angle), sa = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt);
  const radius = 3.15;
  for (let i = 0; i < 260; i++) {
    const t = i * Math.PI * 2 / 260;
    const u = (Math.sin(t) + 2 * Math.sin(2*t)) * 5.9;
    const v = (Math.cos(t) - 2 * Math.cos(2*t)) * 5.9;
    const w = -Math.sin(3*t) * 6.5;
    const x = grid/2 + ca*u - sa*(ct*v-st*w);
    const y = grid/2 + sa*u + ca*(ct*v-st*w);
    for (let row = Math.max(0,Math.floor(y-radius)); row < Math.min(grid,y+radius); row++) {
      for (let col = Math.max(0,Math.floor(x-radius)); col < Math.min(grid,x+radius); col++) {
        const dx = col+.5-x, dy = row+.5-y;
        const h = radius*radius - dx*dx - dy*dy;
        if (h <= 0) continue;
        const dz = Math.sqrt(h), z = st*v + ct*w + dz;
        const index = row*grid + col;
        if (depth[index] >= z) continue;
        depth[index] = z;
        const light = (.55*dz-.45*dx-.7*dy)/radius;
        ctx.fillStyle = ink[light < .28 ? 0 : light < .6 ? 1 : light < .83 ? 2 : light < .97 ? 3 : 4];
        ctx.fillRect(col,row,1,1);
      }
    }
  }
}

export default function PixelKnot() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const depth = new Float32Array(grid*grid);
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
        draw(ctx,depth,elapsed);
      }, 1000/24);
    };
    draw(ctx,depth,0);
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
  return <canvas className={styles.knot} ref={ref} width={grid} height={grid} aria-hidden />;
}

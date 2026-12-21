'use client';

import { useEffect, useRef } from 'react';
import styles from './overlay.module.css';

const grid = 44;
const ink = [[21,23,27], [46,64,84], [82,109,135], [150,171,186], [227,224,214]];

// Horizontal rings form a miniature relief. The summit hooks over the east
// face, then flares out into four ridges and a thin cutaway base.
const rings = Array.from({ length: 73 }, (_, row) => {
  const h = row / 72;
  const radius = 1.5 + 11*h + 8*h**5;
  return Array.from({ length: 96 }, (_, i) => {
    const a = i * Math.PI / 48;
    const ridge = Math.cos(4*a) + .28*Math.sin(9*a + h*3) + .18*Math.sin(17*a);
    const r = radius * (.86 + .14*ridge) + .35*Math.sin(45*h + a*4);
    return {
      x: r*Math.cos(a) + 5*(1-h)**6 - 1.5*Math.sin(h*Math.PI),
      z: r*Math.sin(a),
      y: 5 + 29*h,
      snow: h < .22 + .14*ridge + .04*Math.sin(23*a) || (h > .62 && ridge > .84),
    };
  });
});

function draw(image: ImageData, depth: Float32Array, time: number) {
  const angle = .45 + .65*Math.sin(time*.36);
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const pixels = image.data;
  pixels.fill(0);
  depth.fill(-Infinity);
  const paint = (index: number, color: number) => {
    const offset = 4*index;
    pixels[offset] = ink[color][0];
    pixels[offset+1] = ink[color][1];
    pixels[offset+2] = ink[color][2];
    pixels[offset+3] = 255;
  };
  for (let row = rings.length-1; row >= 0; row--) {
    const ring = rings[row];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i+1) % ring.length];
      const x = p.x*ca - p.z*sa, z = p.x*sa + p.z*ca;
      const dx = (q.x-p.x)*ca - (q.z-p.z)*sa;
      const dz = (q.x-p.x)*sa + (q.z-p.z)*ca;
      if (dx >= 0) continue;
      const light = dz / Math.hypot(dx,dz);
      const shade = light > .6 ? 3 : light > 0 ? 2 : light > -.75 ? 1 : 0;
      const col = Math.round(22+x), y = Math.round(p.y+z*.28);
      for (let j = 0; j < 2; j++) {
        for (let k = -1; k <= 0; k++) {
          const index = (y+j)*grid + col+k;
          if (z <= depth[index]) continue;
          depth[index] = z;
          paint(index, Math.min(4, shade + (p.snow ? 2 : 0)));
        }
      }
    }
  }
  // Outline only the outer silhouette so the interior keeps its blue planes.
  for (let i = grid; i < depth.length-grid; i++) {
    if (Number.isFinite(depth[i])) continue;
    if (Number.isFinite(depth[i-1]) || Number.isFinite(depth[i+1]) ||
        Number.isFinite(depth[i-grid]) || Number.isFinite(depth[i+grid])) paint(i, 0);
  }
}

export default function PixelPeak() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const image = ctx.createImageData(grid, grid);
    const depth = new Float32Array(grid*grid);
    const render = (time: number) => {
      draw(image, depth, time);
      ctx.putImageData(image, 0, 0);
    };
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
        render(elapsed);
      }, 1000/16);
    };
    render(0);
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

'use client';

import { useEffect, useRef } from 'react';
import styles from './overlay.module.css';

const grid = 44;
const ink = [[21,23,27], [46,64,84], [82,109,135], [150,171,186], [227,224,214]];

// Profile from Stellisee. Each ledge gives the drop from the summit,
// left skyline, near ridge, right skyline and depth in sprite pixels.
// The summit leans left over the steep wall above the lower shoulder.
const ledges = [
  [0,  -3, -3, -2,  0],
  [3,  -5, -1,  0,  2],
  [6,  -7,  0,  2,  3],
  [7,  -6,  1,  3,  4],
  [10, -6,  1,  4,  5],
  [14, -7,  2,  7,  7],
  [18, -8,  1,  8,  9],
  [21,-11,  0, 10, 11],
  [23,-11, -2, 13, 12],
  [26,-15, -3, 15, 14],
  [29,-19, -6, 19, 16],
];

const rings = Array.from({ length: 88 }, (_, row) => {
  const y = row / 3;
  const end = ledges.findIndex(([drop], i) => i > 0 && drop >= y);
  const a = ledges[end-1], b = ledges[end];
  const t = (y-a[0]) / (b[0]-a[0]);
  const [, left, ridge, right, depth] = a.map((v, i) => v + t*(b[i]-v));
  const corners = [[right,0], [ridge,depth], [left,0], [(left+right)/2,-depth]];
  return Array.from({ length: 96 }, (_, i) => {
    const face = Math.floor(i/24), u = (i%24)/24;
    const [x0,z0] = corners[face], [x1,z1] = corners[(face+1)%4];
    // Broken snow ledges cut diagonally across the two exposed faces.
    const strata = y + (face === 1 ? -6 : 5)*u + .6*Math.sin(i*2.3);
    const gully = Math.sin(i*1.56 + y*.32) + .55*Math.sin(i*3.17 - y*.8);
    const rock = .38*gully*Math.sin(Math.PI*u);
    return {
      x: x0 + u*(x1-x0),
      z: z0 + u*(z1-z0) + rock,
      y: 4 + y,
      snow: y < 1 || (face === 1 && y > 6 && (strata%5 < 1 || gully > 1.2)) ||
        (face === 0 && (u > .9 || (y > 12 && strata%7 < .85))),
    };
  });
});

function draw(image: ImageData, depth: Float32Array, time: number) {
  const angle = .38*Math.sin(time*.43);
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
      const light = -dz / Math.hypot(dx,dz);
      const shade = light > .94 ? 3 : light > .12 ? 2 : light > -.85 ? 1 : 0;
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

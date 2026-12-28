'use client';
// Everywhere I've been, on a globe in the same inks as the landscape. It turns slowly by itself; drag to spin it, pick a
// place to open its photos. Drawn on a plain canvas, so it needs no map service.
import { geoDistance, geoGraticule10, geoOrthographic, geoPath } from 'd3-geo';
import { useEffect, useRef } from 'react';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import { tour } from './chapters';
import styles from './tour.module.css';

type Topology = { transform: { scale: number[]; translate: number[] }; arcs: number[][][]; objects: { land: Shape } };
type Shape = { type: 'GeometryCollection'; geometries: Shape[] } | { type: 'Polygon'; arcs: number[][] } | { type: 'MultiPolygon'; arcs: number[][][] };
type Land = { type: 'MultiPolygon'; coordinates: number[][][][] };

/** TopoJSON land to GeoJSON: undo the deltas, then join each ring's arcs (~i is arc i backwards). */
function unpack(t: Topology): Land {
  const { scale, translate } = t.transform;
  const arcs = t.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]); });
  const ring = (ids: number[]) => ids.flatMap((i, n) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; return n ? a.slice(1) : a; });
  const polygons = (g: Shape): number[][][] => (g.type === 'GeometryCollection' ? g.geometries.flatMap(polygons) : g.type === 'Polygon' ? [g.arcs] : g.arcs);
  return { type: 'MultiPolygon', coordinates: polygons(t.objects.land).map((p) => p.map(ring)) };
}
let world: Promise<Land> | null = null;

const START: [number, number] = [38, -24];
const short = (d: Destination) => d.name.split(',')[0];

export default function Globe({ index, open }: { index: number; open: (d: Destination) => void }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const pins = useRef<(HTMLButtonElement | null)[]>([]);
  const turnTo = useRef<(d: Destination) => void>(() => {});

  useEffect(() => {
    const el = box.current!, c = canvas.current!, pen = c.getContext('2d')!;
    const projection = geoOrthographic().clipAngle(90).precision(0.4), path = geoPath(projection, pen), net = geoGraticule10();
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let land: Land | null = null, size = 0, frame = 0, last = 0, dirty = true;
    let lon = START[0], lat = START[1], vLon = 0, vLat = 0;
    let goal: [number, number] | null = null, over = false;
    let grab: { id: number; x: number; y: number; t: number; mouse: boolean; moved: boolean } | null = null;
    const widths = pins.current.map(() => 0);

    // the grain of the print, so the globe sits in the same picture
    const speck = document.createElement('canvas');
    speck.width = speck.height = 160;
    const sp = speck.getContext('2d')!, dots = sp.createImageData(160, 160);
    for (let i = 0; i < dots.data.length; i += 4) { dots.data[i] = 227; dots.data[i + 1] = 224; dots.data[i + 2] = 214; dots.data[i + 3] = Math.random() * 62; }
    sp.putImageData(dots, 0, 0);
    const grain = pen.createPattern(speck, 'repeat')!;

    const measure = () => {
      size = el.clientWidth;
      const k = Math.min(2, devicePixelRatio || 1);
      c.width = c.height = Math.round(size * k);
      pen.setTransform(k, 0, 0, k, 0, 0);
      projection.translate([size / 2, size / 2]).scale(size / 2 - 2);
      pins.current.forEach((p, i) => { widths[i] = p?.firstElementChild?.scrollWidth || (p?.firstElementChild as HTMLElement | null)?.offsetWidth || 0; });
      dirty = true;
    };
    const draw = () => {
      const r = size / 2 - 2, m = size / 2;
      projection.rotate([lon, lat]);
      pen.clearRect(0, 0, size, size);
      pen.beginPath(); pen.arc(m, m, r, 0, 7); pen.fillStyle = '#d3d8da'; pen.fill();
      pen.beginPath(); path(net); pen.strokeStyle = '#4c5d7030'; pen.lineWidth = 0.8; pen.stroke();
      if (land) { pen.beginPath(); path(land); pen.fillStyle = '#5d7086'; pen.fill(); }
      // shade the side away from the sun
      const g = pen.createRadialGradient(m + r * 0.38, m - r * 0.42, r * 0.35, m + r * 0.1, m - r * 0.1, r * 1.28);
      g.addColorStop(0, '#2a3d5200'); g.addColorStop(1, '#2a3d5299');
      pen.beginPath(); pen.arc(m, m, r, 0, 7); pen.fillStyle = g; pen.fill();
      pen.fillStyle = grain; pen.fill();
      pen.strokeStyle = '#15171b'; pen.lineWidth = 1.5; pen.stroke();

      // the pins, and as many names as fit without touching
      const centre: [number, number] = [-lon, -lat], taken: [number, number, number, number][] = [];
      const spots = DESTINATIONS.map((d) => ({ at: projection(d.coordinates)!, far: geoDistance(d.coordinates, centre) }));
      spots.forEach(({ at, far }) => { if (far < 1.4) taken.push([at[0] - 5, at[1] - 5, at[0] + 5, at[1] + 5]); });
      spots.forEach(({ at: [x, y], far }, i) => {
        const pin = pins.current[i];
        if (!pin) return;
        const up = far < 1.4;
        pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        pin.dataset.up = String(up);
        const name = [x + 8, y - 11, x + 12 + widths[i], y + 11] as [number, number, number, number];
        const fits = up && far < 1.15 && !taken.some((t, k) => name[0] < t[2] && name[2] > t[0] && name[1] < t[3] && name[3] > t[1] && !(k < spots.length && t[0] === x - 5 && t[1] === y - 5));
        pin.dataset.named = String(fits);
        if (fits) taken.push(name);
      });
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const v = tour.view(now), dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (v.stop !== index || v.here <= 0 || !size) return;
      if (goal) {
        const k = still.matches ? 1 : 1 - Math.exp(-dt * 4.5), turn = ((goal[0] - lon + 540) % 360 + 360) % 360 - 180;
        lon += turn * k; lat += (goal[1] - lat) * k; vLon = vLat = 0; dirty = true;
      } else if (!grab) {
        // left alone it drifts; let go, it runs on and eases back into the drift. Arriving gives it a little spin.
        const drift = over || still.matches ? 0 : 3.2 + 46 * (1 - v.here);
        const k = 1 - Math.exp(-dt * (over ? 7 : 1.9));
        vLon += (drift - vLon) * k; vLat += -vLat * k;
        if (over && Math.abs(vLon) + Math.abs(vLat) < 0.4) vLon = vLat = 0;
        lon += vLon * dt; lat = Math.max(-62, Math.min(62, lat + vLat * dt));
        if (Math.abs(vLon) + Math.abs(vLat) > 0.02) dirty = true;
      }
      if (dirty) { dirty = false; draw(); }
    };
    turnTo.current = (d) => { goal = [-d.coordinates[0], Math.max(-62, Math.min(62, -d.coordinates[1] * 0.8))]; };

    const down = (e: PointerEvent) => {
      if (e.button) return;
      grab = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, mouse: e.pointerType === 'mouse', moved: false };
      goal = null;
    };
    const move = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y;
      if (!grab.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        // up and down belongs to the tour on a touchscreen
        if (!grab.mouse && Math.abs(dy) > Math.abs(dx)) { grab = null; return; }
        grab.moved = true; el.dataset.held = '1';
        el.setPointerCapture(grab.id);
      }
      const k = 115 / size, dt = Math.max(4, e.timeStamp - grab.t) / 1000;
      lon += dx * k; vLon = vLon * 0.5 + ((dx * k) / dt) * 0.5;
      if (grab.mouse) { lat = Math.max(-62, Math.min(62, lat - dy * k)); vLat = vLat * 0.5 - ((dy * k) / dt) * 0.5; }
      grab.x = e.clientX; grab.y = e.clientY; grab.t = e.timeStamp;
      dirty = true;
    };
    const up = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      if (e.timeStamp - grab.t > 90) vLon = vLat = 0;
      vLon = Math.max(-260, Math.min(260, vLon));
      grab = null; delete el.dataset.held;
    };
    const enter = (e: PointerEvent) => { over = e.type === 'pointerenter' && e.pointerType === 'mouse'; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('pointerenter', enter); el.addEventListener('pointerleave', enter);
    const watch = new ResizeObserver(measure);
    watch.observe(el); measure();
    document.fonts?.ready.then(measure);
    world ??= fetch('/world-110m.json').then((r) => r.json()).then(unpack);
    let live = true;
    world.then((w) => { if (live) { land = w; dirty = true; } }).catch(() => { world = null; });
    frame = requestAnimationFrame(tick);
    return () => {
      live = false; cancelAnimationFrame(frame); watch.disconnect();
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      el.removeEventListener('pointerenter', enter); el.removeEventListener('pointerleave', enter);
    };
  }, [index]);

  return (
    <div ref={box} className={styles.globe} data-nodrag role="group" aria-label="Globe of places I’ve been">
      <canvas ref={canvas} aria-hidden="true" />
      {DESTINATIONS.map((d, i) => (
        <button key={d.name} type="button" ref={(e) => { pins.current[i] = e; }} aria-label={`Photos from ${d.name}`}
          onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) turnTo.current(d); }} onClick={() => open(d)}>
          <span>{short(d)}</span>
        </button>
      ))}
    </div>
  );
}

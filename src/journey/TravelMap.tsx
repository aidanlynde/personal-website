'use client';
// The travel map inside the journey. Uses the site's Mapbox style when NEXT_PUBLIC_MAPBOX_API_KEY is set; without
// it, an ink-on-paper world map so the chapter still works (local dev, previews). The tour owns wheel input until the globe is activated.
import 'mapbox-gl/dist/mapbox-gl.css';
import Image from 'next/image';
import { PixelGlyph } from '@/app/components/landing/PixelMorph';
import { memo, useEffect, useRef, useState } from 'react';
import Map, { Marker, NavigationControl, type MapRef } from 'react-map-gl';
import { ComposableMap, Geographies, Marker as SvgMarker } from 'react-simple-maps';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import styles from './cards.module.css';

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_API_KEY;
// Both readers use the same projection. Reuse its outlines rather than fetching and
// projecting the world again on the frame that opens the hut.
let outlines: string | undefined;
function Land({ path }: { path: string }) {
  useEffect(() => { if (path) outlines = path; }, [path]);
  return <path d={path} fill="#cfcabb" stroke="#e3e0d6" pointerEvents="none" />;
}

const Countries = memo(function Countries() {
  const [world, setWorld] = useState<unknown>(null);
  useEffect(() => {
    if (outlines) return;
    const abort = new AbortController();
    fetch('/world-110m.json', { signal: abort.signal }).then(r => r.json()).then(t => {
      setWorld({ ...t, objects: { countries: t.objects.countries } });
    }).catch(() => {});
    return () => abort.abort();
  }, []);
  if (outlines) return <Land path={outlines} />;
  return world ? <Geographies geography={world}>
    {({ geographies }) => <Land path={geographies.map(g => g.svgPath).join(' ')} />}
  </Geographies> : null;
});

// Merge icons in screen space, so a zoom separates individual trips.
function pinsFor(map: MapRef) {
  const center = map.getCenter();
  const pins: { x: number; y: number; trips: Destination[] }[] = [];
  for (const trip of DESTINATIONS) {
    const [lng, lat] = trip.coordinates;
    const rad = Math.PI / 180;
    const dot = Math.sin(center.lat*rad)*Math.sin(lat*rad)
      + Math.cos(center.lat*rad)*Math.cos(lat*rad)*Math.cos((lng-center.lng)*rad);
    if (dot < .1 && map.getZoom() < 5) continue;
    const { x, y } = map.project(trip.coordinates);
    const pin = pins.find(p => Math.hypot(p.x-x,p.y-y) < 38);
    if (pin) pin.trips.push(trip);
    else pins.push({ x, y, trips: [trip] });
  }
  return pins.map(p => p.trips);
}

function Album({ trip, close, open, nearby }: { nearby: Destination[]; trip: Destination; close: () => void; open: (d: Destination) => void }) {
  const [index, setIndex] = useState(0);
  const count = trip.images.length;
  const other = DESTINATIONS.filter(d => !nearby.includes(d));
  const option = (d: Destination) => <option key={d.name}>{d.name}</option>;
  const step = (by: number) => setIndex(i => (i+count+by)%count);
  const start = useRef(0);
  const back = useRef<HTMLButtonElement>(null);
  useEffect(() => { back.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className={styles.album} aria-label={trip.name} onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        step(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }}>
      <div className={styles.albumTop}>
        <button ref={back} onClick={close} type="button">← Globe</button>
        <select aria-label="Destination" value={trip.name} onChange={e => open(DESTINATIONS.find(d => d.name === e.target.value)!)}>
          {nearby.length > 1 ? <>
            <optgroup label="At this marker">{nearby.map(option)}</optgroup>
            <optgroup label="Other trips">{other.map(option)}</optgroup>
          </> : DESTINATIONS.map(option)}
        </select>
      </div>
      <div className={styles.photo} onTouchStart={e => { start.current = e.touches[0].clientX; }}
        onTouchEnd={e => {
          const delta = start.current - e.changedTouches[0].clientX;
          if (Math.abs(delta) > 40) step(Math.sign(delta));
        }}>
        <Image src={trip.images[index]} alt={trip.name + ' — photo ' + (index+1)} fill sizes="(max-width: 860px) 100vw, 860px" loading="eager" draggable={false} />
        <button type="button" aria-label="Previous photo" onClick={() => step(-1)}>←</button>
        <button type="button" aria-label="Next photo" onClick={() => step(1)}>→</button>
        <span aria-live="polite">0{index+1} / 0{count}</span>
      </div>
      <div className={styles.albumDetails}>
        <div className={styles.albumStrip}>
          <span>{Math.abs(trip.coordinates[1]).toFixed(2)}° {trip.coordinates[1] < 0 ? 'S' : 'N'} · {Math.abs(trip.coordinates[0]).toFixed(2)}° {trip.coordinates[0] < 0 ? 'W' : 'E'}</span>
          {trip.images.map((src, i) => (
            <button type="button" key={src} aria-label={'Show photo ' + (i+1)} aria-pressed={index === i} onClick={() => setIndex(i)}>
              <Image src={src} alt="" fill sizes="68px" />
            </button>
          ))}
        </div>
        <p className={styles.albumStory}>{trip.description}</p>
      </div>
    </section>
  );
}

/** `initial`: open this place's album first. `titled`: the map names itself; off where something else already does. */
export default function TravelMap({ initial = null, titled = true }: { initial?: Destination | null; titled?: boolean }) {
  const [sel, setSel] = useState<Destination | null>(initial);
  const [zoomActive, setZoomActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pins, setPins] = useState<Destination[][]>([]);
  const signature = useRef('');
  const mapRef = useRef<MapRef>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const nearby = useRef<Destination[]>([]);
  const open = (d: Destination) => {
    if (!sel) {
      trigger.current = document.activeElement as HTMLElement;
      nearby.current = [];
    }
    setSel(d);
  };
  // Mapbox handles the gesture itself. Keep the browser from scrolling the
  // document at zoom limits, including trackpad pinch (a ctrl+wheel event).
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = surface.current;
    if (!zoomActive || !el) return;
    const contain = (event: WheelEvent) => event.preventDefault();
    const release = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoomActive(false);
    };
    el.addEventListener('wheel', contain, { passive: false });
    window.addEventListener('keydown', release);
    const blur = () => setZoomActive(false);
    window.addEventListener('blur', blur);
    return () => {
      el.removeEventListener('wheel', contain);
      window.removeEventListener('keydown', release);
      window.removeEventListener('blur', blur);
    };
  }, [zoomActive]);
  const refresh = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = pinsFor(map);
    const key = next.map(group => group.map(d => d.name).join('|')).join('/');
    if (key !== signature.current) { signature.current = key; setPins(next); }
  };
  const overviewZoom = useRef<number | null>(null);
  const frame = () => {
    const map = mapRef.current;
    if (!map) return;
    const { clientWidth, clientHeight } = map.getContainer();
    const diameter = Math.min(clientWidth, clientHeight) * .86;
    if (!diameter) return;
    // Fit the whole globe on resize only while viewing the overview.
    const fit = Math.log2(Math.PI * diameter / 512);
    if (overviewZoom.current === null || Math.abs(map.getZoom() - overviewZoom.current) < .05) {
      map.jumpTo({ zoom: fit });
    }
    overviewZoom.current = fit;
    refresh();
  };
  return (
    <div className={styles.mapGrid}>
      <div ref={surface} className={styles.map}
        onPointerDownCapture={e => {
          if (TOKEN && !failed && e.pointerType !== 'touch' && e.button === 0) setZoomActive(true);
        }}
        onPointerLeave={e => { if (e.pointerType !== 'touch') setZoomActive(false); }}
        style={{ visibility: sel ? 'hidden' : 'visible' }} aria-hidden={!!sel}>
        {TOKEN && !failed ? (
          <Map ref={mapRef}
            initialViewState={{ longitude: -38, latitude: 35, zoom: 1 }}
            projection={{ name: 'globe' }}
            onLoad={({ target }) => {
              target.setFog({ color: '#b9d0db', 'high-color': '#526d87', 'space-color': '#15212e', 'star-intensity': .14 });
              frame();
            }}
            onResize={frame}
            onMove={refresh}
            onError={e => {
              if ('status' in e.error && (e.error.status === 401 || e.error.status === 403)) { setFailed(true); setZoomActive(false); }
            }}
            mapStyle="mapbox://styles/aidanlynde/cm23trh5i00do01p3fe7o6ocy"
            mapboxAccessToken={TOKEN}
            scrollZoom={zoomActive}
            dragPan
            touchZoomRotate
            cooperativeGestures={false}
            dragRotate={false}
            touchPitch={false}
            style={{ width: '100%', height: '100%' }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            {pins.map(group => {
              const d = group[0];
              return (
                <Marker key={d.name} longitude={d.coordinates[0]} latitude={d.coordinates[1]} anchor="center" offset={[0, group.length === 1 ? -23 : 0]}>
                  <button type="button" title={group.map(t => t.name).join(' · ')}
                    aria-label={'Photos from ' + group.map(t => t.name).join(', ')} className={styles.mpin} data-single={group.length === 1}
                    onClick={e => { e.stopPropagation(); trigger.current = e.currentTarget; nearby.current = group; setZoomActive(false); setSel(d); }}>
                    {d.emoji}{group.length > 1 && <span>{group.length}</span>}
                  </button>
                </Marker>
              );
            })}
          </Map>
        ) : (
          <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 160 }} width={800} height={400} style={{ width: '100%', height: '100%' }}>
            <Countries />
            {DESTINATIONS.map((d) => (
              <SvgMarker key={d.name} coordinates={d.coordinates} onClick={() => open(d)} style={{ cursor: 'pointer' } as React.CSSProperties}>
                <circle r={sel === d ? 7 : 4.5} className={sel === d ? styles.svgPinOn : styles.svgPin} />
                <circle r={12} fill="transparent" aria-label={d.name} role="button" tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(d); }
                  }} />
              </SvgMarker>
            ))}
          </ComposableMap>
        )}
      </div>
      {sel ? (
        <Album key={sel.name} nearby={nearby.current} trip={sel} open={open} close={() => {
          setSel(null);
          requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
        }} />
      ) : (titled || (TOKEN && !failed)) && (
        <h2 className={styles.mapLabel}>{titled && <>02 / Travel <PixelGlyph icon="plane" tone="alpine" /></>}
          {TOKEN && !failed && <>
            <span className={styles.wheelHint}>{zoomActive ? 'Scroll to zoom · Esc to exit' : 'Click to zoom'}</span>
            <span className={styles.touchHint}>Pinch to zoom</span>
          </>}
        </h2>
      )}
    </div>
  );
}

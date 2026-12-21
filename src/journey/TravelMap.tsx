'use client';
// The travel map inside the journey. Uses the site's Mapbox style when NEXT_PUBLIC_MAPBOX_API_KEY is set; without
// it, an ink-on-paper world map so the chapter still works (local dev, previews). Scroll-wheel zoom is off in
// both, so the wheel keeps driving the journey; drag pans, pins select.
import 'mapbox-gl/dist/mapbox-gl.css';
import { memo, useEffect, useState } from 'react';
import Map, { Marker, NavigationControl } from 'react-map-gl';
import { ComposableMap, Geographies, Marker as SvgMarker } from 'react-simple-maps';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import styles from './overlay.module.css';

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_API_KEY;
const bounds: [[number, number], [number, number]] = [[-162, 10], [145, 60]];
const fitBoundsOptions = { padding: 16, duration: 0 };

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

export default function TravelMap() {
  const [sel, setSel] = useState<Destination | null>(null);
  const [failed, setFailed] = useState(false);
  const coarse = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return (
    <div className={styles.mapGrid} onKeyDown={e => { if (e.key === 'Escape' && sel) { e.stopPropagation(); setSel(null); } }}>
      <div className={styles.map}>
        {TOKEN && !failed ? (
          <Map
            initialViewState={{ bounds, fitBoundsOptions }}
            onResize={({ target }) => target.fitBounds(bounds, fitBoundsOptions)}
            minZoom={-2}
            projection={{ name: 'mercator' }}
            onClick={() => setSel(null)}
            onError={e => {
              if ('status' in e.error && (e.error.status === 401 || e.error.status === 403)) setFailed(true);
            }}
            mapStyle="mapbox://styles/aidanlynde/cm23trh5i00do01p3fe7o6ocy"
            mapboxAccessToken={TOKEN}
            scrollZoom={false}
            cooperativeGestures={coarse}
            style={{ width: '100%', height: '100%' }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            {DESTINATIONS.map((d) => (
              <Marker key={d.name} longitude={d.coordinates[0]} latitude={d.coordinates[1]} anchor="center"
                onClick={(e) => { e.originalEvent.stopPropagation(); setSel(sel === d ? null : d); }}>
                <button type="button" aria-label={d.name} className={`${styles.mpin} ${sel === d ? styles.mpinOn : ''}`} />
              </Marker>
            ))}
          </Map>
        ) : (
          <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 160 }} width={800} height={400} style={{ width: '100%', height: '100%' }}>
            <Countries />
            {DESTINATIONS.map((d) => (
              <SvgMarker key={d.name} coordinates={d.coordinates} onClick={() => setSel(sel === d ? null : d)} style={{ cursor: 'pointer' } as React.CSSProperties}>
                <circle r={sel === d ? 7 : 4.5} className={sel === d ? styles.svgPinOn : styles.svgPin} />
                <circle r={12} fill="transparent" aria-label={d.name} role="button" tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(sel === d ? null : d); }
                  }} />
              </SvgMarker>
            ))}
          </ComposableMap>
        )}
      </div>
      {sel ? (
        <aside className={styles.mapCaption} aria-live="polite">
          <button type="button" aria-label="Close destination" onClick={() => setSel(null)}>×</button>
          <p className={styles.mapPlace}>{sel.name}</p>
          <p className={styles.small}>{sel.description}</p>
        </aside>
      ) : (
        <h2 className={styles.mapLabel}>02 / Travel</h2>
      )}
    </div>
  );
}

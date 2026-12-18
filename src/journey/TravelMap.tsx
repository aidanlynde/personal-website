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

function Caption({ d }: { d: Destination | null }) {
  return (
    <div className={styles.mapCaption} aria-live="polite">
      {d ? (
        <>
          <p className={styles.metaLabel}>{d.coordinates[1].toFixed(2)}° · {d.coordinates[0].toFixed(2)}°</p>
          <p className={styles.mapPlace}>{d.name}</p>
          <p className={styles.small}>{d.description}</p>
        </>
      ) : (
        <p className={styles.small}>Select a pin to read about a place.</p>
      )}
    </div>
  );
}

export default function TravelMap() {
  const [sel, setSel] = useState<Destination | null>(null);
  const coarse = typeof window !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return (
    <div className={styles.mapGrid}>
      <div className={styles.map}>
        {TOKEN ? (
          <Map
            initialViewState={{ latitude: 32, longitude: -20, zoom: 0.9 }}
            mapStyle="mapbox://styles/aidanlynde/cm23trh5i00do01p3fe7o6ocy"
            mapboxAccessToken={TOKEN}
            scrollZoom={false}
            cooperativeGestures={coarse}
            attributionControl={false}
            style={{ width: '100%', height: '100%' }}
          >
            <NavigationControl position="top-right" showCompass={false} />
            {DESTINATIONS.map((d) => (
              <Marker key={d.name} longitude={d.coordinates[0]} latitude={d.coordinates[1]} anchor="center"
                onClick={(e) => { e.originalEvent.stopPropagation(); setSel(d); }}>
                <button type="button" aria-label={d.name} className={`${styles.mpin} ${sel === d ? styles.mpinOn : ''}`} />
              </Marker>
            ))}
          </Map>
        ) : (
          <ComposableMap projection="geoEqualEarth" projectionConfig={{ scale: 160 }} width={800} height={400} style={{ width: '100%', height: '100%' }}>
            <Countries />
            {DESTINATIONS.map((d) => (
              <SvgMarker key={d.name} coordinates={d.coordinates} onClick={() => setSel(d)} style={{ cursor: 'pointer' } as React.CSSProperties}>
                <circle r={sel === d ? 7 : 4.5} className={sel === d ? styles.svgPinOn : styles.svgPin} />
                <circle r={12} fill="transparent" aria-label={d.name} role="button" tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(d); }
                  }} />
              </SvgMarker>
            ))}
          </ComposableMap>
        )}
      </div>
      <Caption d={sel} />
    </div>
  );
}

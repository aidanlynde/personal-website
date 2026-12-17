'use client';
// The travel map inside the journey. Uses the site's Mapbox style when NEXT_PUBLIC_MAPBOX_API_KEY is set; without
// it, an ink-on-paper world map so the chapter still works (local dev, previews). Scroll-wheel zoom is off in
// both, so the wheel keeps driving the journey; drag pans, pins select.
import 'mapbox-gl/dist/mapbox-gl.css';
import { useEffect, useState } from 'react';
import Map, { Marker, NavigationControl } from 'react-map-gl';
import { ComposableMap, Geographies, Geography, Marker as SvgMarker } from 'react-simple-maps';
import { DESTINATIONS, type Destination } from '@/data/destinations';
import styles from './overlay.module.css';

const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_API_KEY;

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
  // fallback map: the world file's first object is a single land MultiPolygon, which react-simple-maps can't
  // iterate, so hand it a topology holding only the countries collection
  const [world, setWorld] = useState<unknown>(null);
  useEffect(() => {
    if (TOKEN) return;
    let alive = true;
    fetch('/world-110m.json').then((r) => r.json()).then((t) => {
      if (alive) setWorld({ ...t, objects: { countries: t.objects.countries } });
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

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
            {world ? <Geographies geography={world}>
              {({ geographies }) => geographies.map((g) => (
                <Geography key={g.rsmKey} geography={g} fill="#cfcabb" stroke="#e3e0d6" style={{ outline: 'none' } as React.CSSProperties} />
              ))}
            </Geographies> : null}
            {DESTINATIONS.map((d) => (
              <SvgMarker key={d.name} coordinates={d.coordinates} onClick={() => setSel(d)} style={{ cursor: 'pointer' } as React.CSSProperties}>
                <circle r={sel === d ? 7 : 4.5} className={sel === d ? styles.svgPinOn : styles.svgPin} />
                <circle r={12} fill="transparent" aria-label={d.name} />
              </SvgMarker>
            ))}
          </ComposableMap>
        )}
      </div>
      <Caption d={sel} />
    </div>
  );
}

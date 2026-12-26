import JourneyClient from './JourneyClient';
import Overlay from '@/journey/Overlay';
import { signFont, wordFont } from './fonts';
import styles from './journey.module.css';

export default function JourneyPage() {
  return (
    <main className={`${styles.root} ${wordFont.variable} ${signFont.variable}`} data-journey>
      {['route.json', 'h_near.png', 'm_near.png', 'm_far.png'].map(file => (
        <link key={file} rel="preload" href={`/journey/${file}`} as="fetch" crossOrigin="anonymous" />
      ))}
      <JourneyClient />
      <Overlay />
      <p className={styles.summary}>
        A journey over real swisstopo terrain, printed like a Swiss stone lithograph: from a lake at 2538 m,
        down through Zermatt, past the 3260 m Hörnli hut and up the ridge to the 4478 m summit.
      </p>
      <footer className={styles.credit}>Terrain © swisstopo · Copernicus DEM © DLR/Airbus, ESA · Paths, buildings and lifts © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a></footer>
    </main>
  );
}

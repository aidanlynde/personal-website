import JourneyClient from './JourneyClient';
import styles from './journey.module.css';

export default function JourneyPage() {
  return (
    <main className={styles.root}>
      <JourneyClient />
      <div className={styles.track} aria-hidden />
      <p className={styles.summary}>
        A scroll journey over real swisstopo terrain, printed like a Swiss stone lithograph: from a lake at 2538 m,
        past the 3259 m hut and up a ridge to a 4478 m summit.
      </p>
      <footer className={styles.credit}>Terrain © swisstopo · Copernicus DEM © DLR/Airbus, ESA</footer>
    </main>
  );
}

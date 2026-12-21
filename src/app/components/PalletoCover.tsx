import Image from 'next/image';
import styles from './PalletoCover.module.css';

const swatches = ['#D14B2D', '#1F1B19', '#C9B591', '#5A6E64', '#EFE7D7'];

export default function PalletoCover() {
  return (
    <span className={styles.stage} aria-hidden="true">
      <span className={styles.label}>Mobile · iOS</span>
      <span className={styles.card}>
        <span className={styles.photo}>
          <Image src="/images/palleto-koi.png" alt="" fill sizes="200px" />
        </span>
        <span className={styles.palette}>
          {swatches.map(color => <span key={color} style={{ background: color }} />)}
        </span>
        <span className={styles.caption}>Wet Pavement, Bright Fish</span>
      </span>
    </span>
  );
}

'use client';
// One tool, ready to use. Each is its own download, fetched when it's opened.
import dynamic from 'next/dynamic';
import { Component, type ComponentType, type ReactNode } from 'react';
import { find } from './list';
import styles from './tools.module.css';

// Next reads these options at build time, so each has to be spelled out
const loading = () => <p className={styles.wait} role="status">Opening…</p>;
const ALL: Record<string, ComponentType> = {
  'sign-pdf': dynamic(() => import('./all/SignPdf'), { ssr: false, loading }),
  'merge-split-pdf': dynamic(() => import('./all/MergeSplit'), { ssr: false, loading }),
  'convert-images': dynamic(() => import('./all/ConvertImages'), { ssr: false, loading }),
  'compress-pdf': dynamic(() => import('./all/CompressPdf'), { ssr: false, loading }),
  'qr-code': dynamic(() => import('./all/QrCode'), { ssr: false, loading }),
  'passport-photo': dynamic(() => import('./all/PassportPhoto'), { ssr: false, loading }),
  invoice: dynamic(() => import('./all/Invoice'), { ssr: false, loading }),
  'compress-images': dynamic(() => import('./all/CompressImages'), { ssr: false, loading }),
  'images-to-pdf': dynamic(() => import('./all/ImagesToPdf'), { ssr: false, loading }),
  'pdf-to-images': dynamic(() => import('./all/PdfToImages'), { ssr: false, loading }),
  'hide-private-info': dynamic(() => import('./all/RedactImage'), { ssr: false, loading }),
  'screen-recorder': dynamic(() => import('./all/ScreenRecorder'), { ssr: false, loading }),
  'split-the-bill': dynamic(() => import('./all/SplitBill'), { ssr: false, loading }),
  'meeting-times': dynamic(() => import('./all/TimeZones'), { ssr: false, loading }),
  'word-counter': dynamic(() => import('./all/WordCounter'), { ssr: false, loading }),
  'password-generator': dynamic(() => import('./all/PasswordGenerator'), { ssr: false, loading }),
};

/** A tool that breaks takes only itself down. */
class Guard extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  render() { return this.state.broke ? <p role="alert" className={styles.error}>Something went wrong with this tool. Reload the page to try again.</p> : this.props.children; }
}

export default function Tool({ slug }: { slug: string }) {
  const One = ALL[slug], tool = find(slug);
  if (!One || !tool) return null;
  return (
    <div className={styles.tool}>
      <p className={styles.about}>{tool.about} It’s free, and nothing you put in leaves your device.</p>
      <Guard key={slug}><One /></Guard>
    </div>
  );
}

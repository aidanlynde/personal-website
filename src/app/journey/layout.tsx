import type { Metadata, Viewport } from 'next';
import './journey-global.css';

// /journey is self-contained: its own metadata, kept out of search until launch.
export const metadata: Metadata = {
  title: 'The Journey | Aidan Lynde',
  description: 'From a lake at 2538 m to 4478 m, printed in four inks.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#E3E0D6' };

export default function JourneyLayout({ children }: { children: React.ReactNode }) {
  return children;
}

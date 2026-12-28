import type { Metadata, Viewport } from 'next';
import './journey-global.css';

// The homepage. Its title and link preview are the site's own (../layout.tsx).
export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export const viewport: Viewport = { themeColor: '#E3E0D6' };

export default function JourneyLayout({ children }: { children: React.ReactNode }) {
  return children;
}

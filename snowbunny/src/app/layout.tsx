import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://snowbunny.app'),
  title: 'Snow Bunny · a new mountain every day',
  description: 'A daily ski and paraglide run. Fly off the summit, carve the gates, land your tricks, and see how you stack up. A new mountain every day.',
  openGraph: {
    title: 'Snow Bunny',
    description: 'A new mountain every day. Paraglide, ski, trick, share.',
    url: 'https://snowbunny.app', siteName: 'Snow Bunny', type: 'website',
  },
  twitter: { card: 'summary', title: 'Snow Bunny', description: 'A new mountain every day.' },
  icons: { icon: '/icon.svg' },
  appleWebApp: { capable: true, title: 'Snow Bunny', statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#E3E0D6',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}

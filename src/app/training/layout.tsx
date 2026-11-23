import type { Metadata, Viewport } from 'next'
import './training.css'

export const metadata: Metadata = {
  title: { default: 'Training', template: '%s · Training' },
  description: 'Private training log.',
  manifest: '/training.webmanifest',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  appleWebApp: { capable: true, title: 'Training', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/training-icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/training-icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#EDEDED',
}

export default function TrainingRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="tr-root">{children}</div>
}

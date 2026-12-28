import type { Metadata } from 'next';
import Shelf from '@/tools/Shelf';
import { TOOLS } from '@/tools/list';

const title = 'Free tools with no ads and no sign-up | Aidan Lynde', description = `${TOOLS.length} small tools for privacy, PDFs, pictures and everyday jobs. They run in your browser, so your files never leave your device.`;
export const metadata: Metadata = {
  title, description, alternates: { canonical: '/tools' },
  openGraph: { title, description, type: 'website', siteName: 'Aidan Lynde', url: '/tools', images: ['/opengraph-image.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/opengraph-image.jpg'] },
};

export default function ToolsPage() {
  return (
    <>
      <h1>Tools</h1>
      <p>Small jobs that shouldn’t cost money or come with ads. Your files never leave your device.</p>
      <Shelf />
    </>
  );
}

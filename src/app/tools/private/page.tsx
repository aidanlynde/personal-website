import type { Metadata } from 'next';
import { Proof } from '@/tools/Private';

const title = 'What happens to your files: nothing | Aidan Lynde', description = 'I don’t collect anything you put into my tools. Here’s how you can check that for yourself.';
export const metadata: Metadata = {
  title, description, alternates: { canonical: '/tools/private' },
  openGraph: { title, description, type: 'website', siteName: 'Aidan Lynde', url: '/tools/private', images: ['/opengraph-image.jpg'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/opengraph-image.jpg'] },
};

export default function PrivatePage() {
  return <><h1>I don’t collect anything</h1><p>The tools run on your device. I can’t see your files, passwords or anything else you put in. You don’t have to take my word for it.</p><Proof /></>;
}

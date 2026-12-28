import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Tool from '@/tools/Tool';
import { find, TOOLS } from '@/tools/list';

type Props = { params: { tool: string } };
export const dynamicParams = false;
export const generateStaticParams = () => TOOLS.map((t) => ({ tool: t.slug }));

export function generateMetadata({ params }: Props): Metadata {
  const tool = find(params.tool);
  if (!tool) return {};
  const title = `${tool.title} | Aidan Lynde`, description = `${tool.about} No ads, no sign-up, and nothing leaves your device.`, url = `/tools/${tool.slug}`;
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, type: 'website', siteName: 'Aidan Lynde', url, images: ['/opengraph-image.jpg'] },
    twitter: { card: 'summary_large_image', title, description, images: ['/opengraph-image.jpg'] },
  };
}

export default function ToolPage({ params }: Props) {
  const tool = find(params.tool);
  if (!tool) notFound();
  return <><h1>{tool.name}</h1><Tool slug={tool.slug} /></>;
}

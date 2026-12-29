import type { MetadataRoute } from 'next';
import { TOOLS } from '@/tools/list';

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://www.aidanlynde.com';
export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/tools', '/tools/private', ...TOOLS.map((t) => `/tools/${t.slug}`)].map((path) => ({ url: site + path }));
}

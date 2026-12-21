// src/app/routes/tools/page.tsx
'use client';

import { usePathname } from 'next/navigation';
import Layout from '../../../components/Layout';
import Converter from './Converter';

export default function HEICTOPNG() {
  const currentPath = usePathname() ?? ''; // Fallback to empty string if null

  return (
    <Layout currentPath={currentPath}>
      <Converter />
    </Layout>
  );
}

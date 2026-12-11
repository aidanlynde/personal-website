'use client';
import dynamic from 'next/dynamic';

const Stage = dynamic(() => import('@/journey/Stage'), { ssr: false });

export default function JourneyClient() {
  return <Stage />;
}

'use client';
import dynamic from 'next/dynamic';

const Stage = dynamic(() => import('@/journey/Stage'), { ssr: false });
const GameHud = dynamic(() => import('@/game/ui/GameHud'), { ssr: false });

export default function JourneyClient() {
  return (
    <>
      <Stage />
      <GameHud />
    </>
  );
}

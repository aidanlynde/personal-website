'use client';
import dynamic from 'next/dynamic';
import { useGame } from '@/game/store';

const Stage = dynamic(() => import('@/journey/Stage'), { ssr: false });
const GameHud = dynamic(() => import('@/game/ui/GameHud'), { ssr: false });

export default function JourneyClient() {
  const exploring = useGame(s => s.mode !== 'tour');
  return (
    <>
      <Stage />
      {exploring && <GameHud />}
    </>
  );
}

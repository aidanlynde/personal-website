import { notFound } from 'next/navigation'
import WorkoutLogger from '@/app/components/training/WorkoutLogger'
import type { SessionDTO } from '@training/repo/sessions'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'Workout' }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function WorkoutPage({ params }: { params: { id: string } }) {
  if (!UUID_RE.test(params.id)) notFound()
  const { session, library } = await backend<{ session: SessionDTO; library: { id: string; name: string; muscle_group: string }[] }>(`/pages/session/${params.id}`)
  return (
    <WorkoutLogger
      key={session.id}
      initial={session}
      library={library}
    />
  )
}

import ProgramEditor from '@/app/components/training/ProgramEditor'
import type { ComponentProps } from 'react'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'Program' }

export default async function ProgramPage() {
  const data = await backend<ComponentProps<typeof ProgramEditor>>('/pages/program')
  return <ProgramEditor {...data} />
}

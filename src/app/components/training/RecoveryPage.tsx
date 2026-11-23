'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api } from './client'
import RecoveryForm, { type RecoveryValue } from './RecoveryForm'

export default function RecoveryPage({ date, initial }: { date: string; initial: RecoveryValue | null }) {
  const router = useRouter()
  const [value, setValue] = useState<RecoveryValue | null>(initial)
  const [msg, setMsg] = useState('')
  return (
    <div className="tr-stack-lg">
      <h1 className="tr-h1">Recovery</h1>
      <RecoveryForm date={date} initial={initial} onChange={setValue} />
      <button className="tr-btn tr-btn-primary tr-btn-lg tr-btn-block" onClick={async () => {
        try {
          await api('/api/training/recovery', { method: 'PUT', body: { date, ...value } })
          setMsg('Saved')
          router.push('/training')
          router.refresh()
        } catch (e) { setMsg((e as Error).message) }
      }}>Save</button>
      {msg && <p className="tr-small" role="status">{msg}</p>}
    </div>
  )
}

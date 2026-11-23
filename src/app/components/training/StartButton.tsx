'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import Link from 'next/link'
import { api, ApiError, newId } from './client'

export default function StartButton({ templateId, label = 'Start Workout', variant = 'primary', size = 'lg' }: {
  templateId: string | null; label?: string; variant?: 'primary' | 'default'; size?: 'lg' | 'sm' | 'md'
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resumeId, setResumeId] = useState<string | null>(null)

  async function start() {
    setBusy(true)
    setError('')
    setResumeId(null)
    try {
      const { id } = await api<{ id: string }>('/api/training/sessions', { method: 'POST', body: { id: newId(), templateId } })
      router.push(`/training/workout/${id}`)
    } catch (e) {
      setError((e as Error).message)
      if (e instanceof ApiError && typeof e.data.inProgressId === 'string') setResumeId(e.data.inProgressId)
      setBusy(false)
    }
  }

  const cls = ['tr-btn', variant === 'primary' ? 'tr-btn-primary' : '', size === 'lg' ? 'tr-btn-lg tr-btn-block' : size === 'sm' ? 'tr-btn-sm' : ''].join(' ')
  return (
    <>
      <button className={cls} onClick={start} disabled={busy}>{busy ? 'Starting…' : label}</button>
      {error && (
        <p className="tr-error" role="alert">
          {error}{resumeId && <> <Link href={`/training/workout/${resumeId}`} style={{ fontWeight: 600 }}>Resume it →</Link></>}
        </p>
      )}
    </>
  )
}

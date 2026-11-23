'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api } from './client'

const ZONES = ['America/Chicago', 'America/New_York', 'America/Denver', 'America/Los_Angeles', 'Europe/London', 'UTC']

export default function SettingsForm({ username, unit, timezone }: { username: string; unit: 'lb' | 'kg'; timezone: string }) {
  const router = useRouter()
  const [msg, setMsg] = useState('')
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')

  async function patch(body: Record<string, unknown>) {
    try {
      await api('/api/training/settings', { method: 'PATCH', body })
      setMsg('Saved')
      router.refresh()
    } catch (e) { setMsg((e as Error).message) }
  }

  async function password(signOutEverywhere: boolean) {
    try {
      await api('/api/training/auth/password', { method: 'POST', body: { currentPassword: current, newPassword: next, signOutEverywhere } })
      setMsg(signOutEverywhere ? 'Other sessions signed out' : 'Password changed — other sessions signed out')
      setCurrent(''); setNext('')
    } catch (e) { setMsg((e as Error).message) }
  }

  return (
    <div className="tr-stack-lg">
      <div className="tr-between">
        <h1 className="tr-h1">Settings</h1>
        {msg && <span className="tr-sync" role="status">{msg}</span>}
      </div>

      <section className="tr-card tr-stack">
        <div className="tr-between">
          <span>Units</span>
          <div className="tr-seg" role="group" aria-label="Units">
            {(['lb', 'kg'] as const).map(u => <button key={u} aria-pressed={unit === u} onClick={() => patch({ unit: u })}>{u}</button>)}
          </div>
        </div>
        <p className="tr-muted tr-small">Past sets keep the unit they were logged in; comparisons convert automatically.</p>
        <label className="tr-field">
          <span className="tr-label">Timezone (decides what &quot;today&quot; is)</span>
          <select className="tr-select" value={timezone} onChange={e => patch({ timezone: e.target.value })}>
            {Array.from(new Set([timezone, ...ZONES])).map(z => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
      </section>

      <section className="tr-card tr-stack">
        <div className="tr-h2">Install on iPhone</div>
        <p className="tr-small tr-muted">
          Open this page in Safari, tap Share → <strong>Add to Home Screen</strong>. The app opens straight to your dashboard
          in full screen. You&apos;ll stay signed in for 30 days.
        </p>
      </section>

      <section className="tr-card tr-stack">
        <div className="tr-h2">Account</div>
        <p className="tr-small tr-muted">Signed in as {username}.</p>
        <input className="tr-input" type="password" autoComplete="current-password" placeholder="Current password" value={current} onChange={e => setCurrent(e.target.value)} aria-label="Current password" />
        <input className="tr-input" type="password" autoComplete="new-password" placeholder="New password (12+ characters)" value={next} onChange={e => setNext(e.target.value)} aria-label="New password" />
        <div className="tr-row tr-wrap">
          <button className="tr-btn" disabled={!current || next.length < 12} onClick={() => password(false)}>Change password</button>
          <button className="tr-btn" disabled={!current} onClick={() => password(true)}>Sign out other devices</button>
        </div>
        <button className="tr-btn tr-btn-danger" onClick={async () => {
          await fetch('/api/training/auth/logout', { method: 'POST' })
          window.location.href = '/training/login'
        }}>Sign out</button>
      </section>
    </div>
  )
}

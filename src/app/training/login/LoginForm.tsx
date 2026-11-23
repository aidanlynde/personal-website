'use client'

import { useState, type FormEvent } from 'react'

export default function LoginForm() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/training/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      if (res.ok) {
        window.location.replace('/training')
        return
      }
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? 'Sign-in failed.')
    } catch {
      setError('Could not reach the server.')
    }
    setLoading(false)
  }

  return (
    <form onSubmit={submit} className="tr-stack">
      <div className="tr-field">
        <label className="tr-label" htmlFor="tr-user">Username</label>
        <input id="tr-user" className="tr-input" autoComplete="username" autoCapitalize="none" autoCorrect="off"
          value={username} onChange={e => setUsername(e.target.value)} required />
      </div>
      <div className="tr-field">
        <label className="tr-label" htmlFor="tr-pass">Password</label>
        <input id="tr-pass" className="tr-input" type="password" autoComplete="current-password"
          value={password} onChange={e => setPassword(e.target.value)} required />
      </div>
      {error && <p className="tr-error" role="alert">{error}</p>}
      <button className="tr-btn tr-btn-primary tr-btn-lg tr-btn-block" disabled={loading || !username || !password}>
        {loading ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  )
}

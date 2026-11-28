'use client'

import { useEffect, useState } from 'react'
import { crmFetch } from '@/lib/crm-api'

interface Subscriber {
  id: string
  email: string
  source: string | null
  created_at: string
}

/** Everyone who joined the list from the landing page's newsletter form. */
export default function NewsletterPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    crmFetch('/newsletter/subscribers')
      .then(async r => {
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'Failed to load subscribers')
        return r.json()
      })
      .then(data => setSubscribers(data.subscribers ?? []))
      .catch(err => setError((err as Error).message))
      .finally(() => setLoading(false))
  }, [])

  async function copyAll() {
    await navigator.clipboard.writeText(subscribers.map(s => s.email).join('\n'))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  function downloadCsv() {
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const rows = [['email', 'source', 'joined'], ...subscribers.map(s => [s.email, s.source ?? '', s.created_at])]
    const blob = new Blob([rows.map(r => r.map(esc).join(',')).join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const btn: React.CSSProperties = {
    padding: '8px 14px', borderRadius: 6, border: '1px solid #D6D6D6', background: '#fff',
    fontSize: '0.82rem', fontWeight: 600, color: '#1a1a1a', cursor: 'pointer',
  }

  return (
    <div style={{ padding: '36px 40px', maxWidth: 900 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16, marginBottom: 24, flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: 700, color: '#1a1a1a' }}>Newsletter</h1>
          <p style={{ margin: '6px 0 0', color: '#888', fontSize: '0.9rem' }}>
            {loading ? 'Loading…' : `${subscribers.length} ${subscribers.length === 1 ? 'subscriber' : 'subscribers'}`}
          </p>
        </div>
        {subscribers.length > 0 && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={btn} onClick={copyAll}>{copied ? 'Copied ✓' : 'Copy emails'}</button>
            <button style={btn} onClick={downloadCsv}>Download CSV</button>
          </div>
        )}
      </div>

      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E8E8E8', overflow: 'hidden' }}>
        {error ? (
          <div style={{ padding: 24, color: '#B3261E', fontSize: '0.88rem' }}>{error}</div>
        ) : loading ? (
          <div style={{ padding: 24, color: '#aaa', fontSize: '0.88rem' }}>Loading…</div>
        ) : subscribers.length === 0 ? (
          <div style={{ padding: 32, color: '#999', fontSize: '0.88rem', textAlign: 'center' }}>
            No subscribers yet. Signups from the landing page show up here.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr style={{ textAlign: 'left', color: '#888', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                <th style={{ padding: '12px 20px', fontWeight: 600 }}>Email</th>
                <th style={{ padding: '12px 20px', fontWeight: 600 }}>Source</th>
                <th style={{ padding: '12px 20px', fontWeight: 600 }}>Joined</th>
              </tr>
            </thead>
            <tbody>
              {subscribers.map(s => (
                <tr key={s.id} style={{ borderTop: '1px solid #F0F0F0' }}>
                  <td style={{ padding: '12px 20px', color: '#1a1a1a', fontWeight: 500 }}>{s.email}</td>
                  <td style={{ padding: '12px 20px', color: '#888' }}>{s.source ?? '—'}</td>
                  <td style={{ padding: '12px 20px', color: '#888' }}>
                    {new Date(s.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

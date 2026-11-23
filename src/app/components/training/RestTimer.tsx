'use client'

import { useEffect, useState } from 'react'

// Rest timer driven by an absolute end time (survives backgrounding, screen lock and
// reloads via localStorage). Started from the logger when a working set is checked.
const KEY = 'training-rest-v1'
const EVENT = 'training-rest-change'

interface RestState { endAt: number; duration: number; label: string }

function read(): RestState | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

function write(s: RestState | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch { /* ignore */ }
  window.dispatchEvent(new Event(EVENT))
}

let audio: AudioContext | null = null
function beep() {
  try {
    if (!audio) return
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.4)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.45)
  } catch { /* ignore */ }
}

export function startRest(seconds: number, label: string) {
  // Unlock audio during the user's tap (required on iOS).
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!audio && Ctx) audio = new Ctx()
    audio?.resume()
  } catch { /* ignore */ }
  write({ endAt: Date.now() + seconds * 1000, duration: seconds, label })
}

function fmt(ms: number) {
  const s = Math.round(Math.abs(ms) / 1000)
  return `${ms < 0 ? '+' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function RestTimer() {
  const [rest, setRest] = useState<RestState | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const sync = () => setRest(read())
    sync()
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])

  useEffect(() => {
    if (!rest) return
    let alerted = Date.now() >= rest.endAt
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (!alerted && n >= rest.endAt) {
        alerted = true
        beep()
        try { navigator.vibrate?.([200, 100, 200]) } catch { /* ignore */ }
      }
      // Auto-dismiss 3 minutes after it ends.
      if (n - rest.endAt > 180_000) write(null)
    }, 250)
    return () => clearInterval(t)
  }, [rest])

  if (!rest) return null
  const left = rest.endAt - now
  const adjust = (d: number) => write({ ...rest, endAt: rest.endAt + d * 1000 })

  return (
    <div className="tr-rest" role="timer" aria-live="off" aria-label="Rest timer">
      <div className={`tr-rest-time ${left < 0 ? 'tr-rest-over' : ''}`}>{fmt(left)}</div>
      <div style={{ flex: 1, minWidth: 0, fontSize: '0.8rem', opacity: 0.8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {left > 0 ? 'Rest' : 'Go'} · {rest.label}
      </div>
      <button onClick={() => adjust(-15)} aria-label="Subtract 15 seconds">−15</button>
      <button onClick={() => adjust(15)} aria-label="Add 15 seconds">+15</button>
      <button onClick={() => write(null)} aria-label="Dismiss timer">✕</button>
    </div>
  )
}

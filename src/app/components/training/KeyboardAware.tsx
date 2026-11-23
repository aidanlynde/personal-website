'use client'

// iOS Safari on-screen keyboard handling for the training app.
//
// Safari doesn't resize the layout viewport when the keyboard opens, so position:fixed
// bottom bars (tab bar, rest timer) float over the field being typed into, and sticky
// headers can cover a field that Safari scrolls "into view". While a text field is
// focused on a touch device this:
//   • flags <html data-tr-kb> so CSS hides the bottom bars, and exposes --tr-kb (the
//     keyboard's overlap in px) so toasts sit just above the keyboard;
//   • after the keyboard settles, nudges the page so the focused field sits fully between
//     the sticky header and the top of the keyboard.
// It never moves focus or re-renders the logger, so typing is never interrupted.
import { useEffect } from 'react'

const TEXTUAL = /^(text|number|decimal|tel|email|password|search|url|date|time|)$/

function isField(el: Element | null): el is HTMLElement {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && TEXTUAL.test(el.type)
}

function obstructedTop(viewTop: number): number {
  // Bottom edge of any sticky header currently covering the top of the visible area.
  let top = 0
  document.querySelectorAll<HTMLElement>('.tr-topbar, .tr-wk-head').forEach(h => {
    const r = h.getBoundingClientRect()
    if (r.height && r.bottom > viewTop && r.top < viewTop + 240) top = Math.max(top, r.bottom)
  })
  return top
}

function ensureVisible(el: HTMLElement) {
  if (!el.isConnected || document.activeElement !== el) return
  const vv = window.visualViewport
  const viewTop = vv ? vv.offsetTop : 0
  const viewBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const top = Math.max(viewTop, obstructedTop(viewTop)) + 8
  const bottom = viewBottom - 12
  const r = el.getBoundingClientRect()
  if (r.top < top) window.scrollBy(0, r.top - top)
  else if (r.bottom > bottom) window.scrollBy(0, r.bottom - bottom)
}

export default function KeyboardAware() {
  useEffect(() => {
    const touch = window.matchMedia('(pointer: coarse)').matches
    if (!touch) return
    const root = document.documentElement
    const vv = window.visualViewport
    let timers: ReturnType<typeof setTimeout>[] = []
    let blurTimer: ReturnType<typeof setTimeout> | undefined

    const measure = () => {
      const overlap = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0
      root.style.setProperty('--tr-kb', `${Math.round(overlap)}px`)
    }

    const onFocusIn = (e: FocusEvent) => {
      const el = e.target as Element
      if (!isField(el) || !el.closest('.tr-root')) return
      clearTimeout(blurTimer)
      root.setAttribute('data-tr-kb', '')
      measure()
      timers.forEach(clearTimeout)
      // Run after Safari's own scroll and the keyboard animation (~250–350 ms).
      timers = [120, 360, 600].map(ms => setTimeout(() => { measure(); ensureVisible(el as HTMLElement) }, ms))
    }

    const onFocusOut = () => {
      // Moving between fields (Safari's ‹ › arrows) fires focusout then focusin — wait a beat.
      clearTimeout(blurTimer)
      blurTimer = setTimeout(() => {
        if (!isField(document.activeElement)) {
          root.removeAttribute('data-tr-kb')
          root.style.removeProperty('--tr-kb')
        }
      }, 120)
    }

    const onViewport = () => {
      if (!root.hasAttribute('data-tr-kb')) return
      measure()
    }

    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    vv?.addEventListener('resize', onViewport)
    vv?.addEventListener('scroll', onViewport)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      vv?.removeEventListener('resize', onViewport)
      vv?.removeEventListener('scroll', onViewport)
      timers.forEach(clearTimeout)
      clearTimeout(blurTimer)
      root.removeAttribute('data-tr-kb')
      root.style.removeProperty('--tr-kb')
    }
  }, [])
  return null
}

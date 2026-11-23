'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import KeyboardAware from './KeyboardAware'

const NAV = [
  { href: '/training', label: 'Dashboard', icon: HomeIcon },
  { href: '/training/workout', label: 'Workout', icon: BoltIcon },
  { href: '/training/history', label: 'History', icon: ClockIcon },
  { href: '/training/progress', label: 'Progress', icon: ChartIcon },
  { href: '/training/program', label: 'Program', icon: ListIcon },
  { href: '/training/settings', label: 'Settings', icon: GearIcon },
]

function isActive(pathname: string, href: string) {
  return href === '/training' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? ''
  return (
    <div className="tr-shell">
      <KeyboardAware />
      <header className="tr-topbar">
        <Link href="/training" className="tr-brand">
          <small>Aidan Lynde</small>Training
        </Link>
        <nav className="tr-topnav" aria-label="Training">
          {NAV.map(n => (
            <Link key={n.href} href={n.href} aria-current={isActive(pathname, n.href) ? 'page' : undefined}>{n.label}</Link>
          ))}
        </nav>
      </header>
      <main className="tr-main">{children}</main>
      <nav className="tr-tabbar" aria-label="Training">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isActive(pathname, href) ? 'page' : undefined}>
            <Icon />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  )
}

const svg = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
function HomeIcon() { return <svg {...svg}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg> }
function BoltIcon() { return <svg {...svg}><path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11" /></svg> }
function ClockIcon() { return <svg {...svg}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg> }
function ChartIcon() { return <svg {...svg}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg> }
function ListIcon() { return <svg {...svg}><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg> }
function GearIcon() { return <svg {...svg}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg> }

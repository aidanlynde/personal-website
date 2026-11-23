import { redirect } from 'next/navigation'
import { backendUser } from '@/lib/training/server'
import LoginForm from './LoginForm'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Sign in' }

export default async function LoginPage() {
  if (await backendUser()) redirect('/training')
  return (
    <div className="tr-login">
      <div className="tr-card">
        <div className="tr-eyebrow">Aidan Lynde</div>
        <h1 className="tr-h1" style={{ marginTop: 4 }}>Training</h1>
        <p className="tr-muted tr-small" style={{ marginTop: 6, marginBottom: 24 }}>Private — sign in to continue.</p>
        <LoginForm />
      </div>
    </div>
  )
}

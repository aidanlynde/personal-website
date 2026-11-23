import Shell from '@/app/components/training/Shell'
import { backend } from '@/lib/training/server'

export const dynamic = 'force-dynamic'

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  await backend('/auth/me') // validated by the backend; redirects to login on 401
  return <Shell>{children}</Shell>
}

import SettingsForm from '@/app/components/training/SettingsForm'
import type { TrainingUser } from '@training/user'
import { backend } from '@/lib/training/server'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  const user = await backend<TrainingUser>('/auth/me')
  return <SettingsForm username={user.username} unit={user.unit} timezone={user.timezone} />
}

import { requireUser } from '@/modules/access/check'
import { Notices } from './notices'

export default async function HomeNotices() {
  await requireUser()
  return <Notices />
}

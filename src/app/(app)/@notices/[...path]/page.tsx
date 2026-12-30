import { requireUser } from '@/modules/access/check'
import { Notices } from '../notices'

// Every address but `/`. Being a page and not a part of the layout, the bars are made anew at each move by a link.
export default async function PageNotices() {
  await requireUser()
  return <Notices />
}

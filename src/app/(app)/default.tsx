import { requireUser } from '@/modules/access/check'
import { notFound } from 'next/navigation'

export default async function NoPage() {
  await requireUser()
  notFound()
}

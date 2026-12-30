import { Badge } from '@/components/catalyst/badge'
import { useTranslations } from 'next-intl'
import type { Document } from '../documents'

/** Marks a document that runs out soon, or has run out; nothing for any other. */
export function ReminderBadge({ document: { reminder, expiresOn } }: { document: Document }) {
  const t = useTranslations('documents')

  return (
    reminder &&
    expiresOn && <Badge color={reminder === 'ranOut' ? 'red' : 'amber'}>{t(reminder, { date: expiresOn })}</Badge>
  )
}

import { Text } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { useTranslations } from 'next-intl'

/** What a page shows while the books are not open. */
export function NotOpened() {
  const t = useTranslations('books')

  return <EmptyState>{t('notOpened')}</EmptyState>
}

/** Says how many entries a list or a report leaves out; nothing when it leaves out none. */
export function Hidden({ count }: { count: number }) {
  const t = useTranslations('books')

  return count > 0 && <Text>{t('hidden', { count })}</Text>
}

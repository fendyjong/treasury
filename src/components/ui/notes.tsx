import { Text, TextLink } from '@/components/catalyst/text'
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

/** The same for last year's period, which the boxes above a list compare with. */
export function HiddenBefore({ count }: { count: number }) {
  const t = useTranslations('books')

  return count > 0 && <Text>{t('stat.hiddenBefore', { count })}</Text>
}

type Closed = { on: string; into: { id: string; name: string; mayEnter: boolean } }

/** Says when closed books closed and into whose they went; nothing while they are open. */
export function ClosedInto({ closed }: { closed: Closed | null }) {
  const t = useTranslations('books')
  if (!closed) return null
  const { on, into } = closed

  return (
    <Text>
      {t.rich('closedInto', {
        date: on,
        name: into.name,
        books: (name) => (into.mayEnter ? <TextLink href={`/books/${into.id}`}>{name}</TextLink> : name),
      })}
    </Text>
  )
}

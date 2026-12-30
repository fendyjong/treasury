import { Text, TextLink } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { booksToEnter } from '@/modules/books/ledger'
import { getTranslations } from 'next-intl/server'

export default async function BooksPage() {
  await requireUser()
  const t = await getTranslations('books')
  const books = await booksToEnter()

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-8">
        <Text>
          <TextLink href="/books/household">{t('report.household')}</TextLink>
        </Text>
        {books.length === 0 && <EmptyState>{t('list.empty')}</EmptyState>}
        <ul className="space-y-4">
          {books.map(({ id, name, household, currency }) => (
            <li key={id}>
              <Text>
                <TextLink href={`/books/${id}`}>{name}</TextLink> · {household} · {currency ?? t('notOpened')}
              </Text>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}

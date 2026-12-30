import { Text, TextLink } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { booksOf, taxpayersInReach } from '@/modules/books/ledger'
import { maySeeTax } from '@/modules/tax/figures'
import { getTranslations } from 'next-intl/server'

export default async function TaxPage() {
  await requireUser()
  const t = await getTranslations('tax')
  const found = await Promise.all(
    (await taxpayersInReach()).map(async (id) => ((await maySeeTax(id)) ? booksOf(id) : null))
  )
  const persons = found.flatMap((one) => (one?.kind === 'person' ? [one] : []))

  return (
    <>
      <PageHeader title={t('title')} />
      {persons.length === 0 && <EmptyState>{t('none')}</EmptyState>}
      <ul className="mt-8 space-y-4">
        {persons.map(({ id, name, household }) => (
          <li key={id}>
            <Text>
              <TextLink href={`/tax/${id}`}>{name}</TextLink> · {household}
            </Text>
          </li>
        ))}
      </ul>
    </>
  )
}

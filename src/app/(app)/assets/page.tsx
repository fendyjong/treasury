import { Text, TextLink } from '@/components/catalyst/text'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { ownersToView } from '@/modules/assets/assets'
import { getTranslations } from 'next-intl/server'

export default async function AssetsPage() {
  await requireUser()
  const t = await getTranslations('assets')
  const tBooks = await getTranslations('books')
  const owners = await ownersToView()

  return (
    <>
      <PageHeader title={t('title')} />
      {owners.length === 0 && <EmptyState>{tBooks('list.empty')}</EmptyState>}
      <ul className="mt-8 space-y-4">
        {owners.map(({ id, name, household }) => (
          <li key={id}>
            <Text>
              <TextLink href={`/books/${id}/assets`}>{name}</TextLink> · {household}
            </Text>
          </li>
        ))}
      </ul>
    </>
  )
}

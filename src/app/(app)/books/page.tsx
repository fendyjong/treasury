import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { getTranslations } from 'next-intl/server'

export default async function BooksPage() {
  await requireUser()
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.books')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}

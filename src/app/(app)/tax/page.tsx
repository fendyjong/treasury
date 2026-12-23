import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function TaxPage() {
  const t = await getTranslations('common')

  return (
    <>
      <PageHeader title={t('nav.tax')} />
      <EmptyState>{t('notAvailableYet')}</EmptyState>
    </>
  )
}

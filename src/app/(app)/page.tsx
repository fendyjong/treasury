import { PageHeader } from '@/components/ui/page-header'
import { getTranslations } from 'next-intl/server'

export default async function HomePage() {
  const t = await getTranslations('common')

  return <PageHeader title={t('appName')} />
}

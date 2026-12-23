import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { getTranslations } from 'next-intl/server'

export default async function HomePage() {
  await requireUser()
  const t = await getTranslations('common')

  return <PageHeader title={t('appName')} />
}

import { Heading } from '@/components/catalyst/heading'
import { currentUser } from '@/modules/access/check'
import { SetupForm } from '@/modules/access/setup-form'
import { getTranslations } from 'next-intl/server'
import { redirect } from 'next/navigation'

export default async function SetupPage() {
  if (await currentUser()) redirect('/')
  const t = await getTranslations('access.setup')

  return (
    <div className="space-y-8">
      <Heading>{t('title')}</Heading>
      <SetupForm />
    </div>
  )
}

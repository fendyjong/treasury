import { Subheading } from '@/components/catalyst/heading'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { countries } from '@/modules/access/countries'
import { getLocale, getTranslations } from 'next-intl/server'
import { JoinHouseholdForm, StartHouseholdForm } from './household-forms'

export default async function NewHouseholdPage() {
  await requireUser()
  const t = await getTranslations('people.move')
  const names = new Intl.DisplayNames(await getLocale(), { type: 'region' })

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Subheading>{t('start')}</Subheading>
          <StartHouseholdForm countries={countries.map((code) => ({ code, name: names.of(code) ?? code }))} />
        </section>
        <section className="space-y-4">
          <Subheading>{t('join')}</Subheading>
          <JoinHouseholdForm />
        </section>
      </div>
    </>
  )
}

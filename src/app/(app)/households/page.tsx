import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { addTaxpayer, ownHousehold, renameTaxpayer } from '@/modules/access/households'
import { AddTaxpayerForm, RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function HouseholdsPage() {
  await requireUser()
  const household = await ownHousehold()
  if (!household) return <Denied />

  const common = await getTranslations('common')
  const t = await getTranslations('access')
  const countries = new Intl.DisplayNames(await getLocale(), { type: 'region' })

  return (
    <>
      <PageHeader title={common('nav.households')} />
      <div className="mt-8 space-y-10">
        <section>
          <Subheading>{household.name}</Subheading>
          <Text>
            {t('household.country')}: {countries.of(household.country)}
          </Text>
        </section>

        <section>
          <Subheading>{t('household.users')}</Subheading>
          <ul className="mt-2">
            {household.users.map(({ id, name }) => (
              <li key={id}>
                <Text>{name}</Text>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <Subheading>{t('taxpayers.title')}</Subheading>
          {household.taxpayers.length === 0 && <Text className="mt-2">{t('taxpayers.none')}</Text>}
          <ul className="mt-4 max-w-md space-y-6">
            {household.taxpayers.map(({ id, name, kind }) => (
              <li key={id} className="space-y-2">
                <Text>
                  <Strong>{name}</Strong> · {kind === 'person' ? t('taxpayers.person') : t('taxpayers.business')}
                </Text>
                <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <Subheading>{t('taxpayers.add')}</Subheading>
          <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} />
        </section>
      </div>
    </>
  )
}

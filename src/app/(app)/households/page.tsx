import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { GrantLines } from '@/components/ui/grant-lines'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { grantsToMe } from '@/modules/access/grants'
import { addTaxpayer, ownHousehold, renameTaxpayer } from '@/modules/access/households'
import { AddTaxpayerForm, RenameTaxpayerForm } from '@/modules/access/taxpayer-forms'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function HouseholdsPage() {
  await requireUser()
  const household = await ownHousehold()
  if (!household) return <Denied />
  const given = await grantsToMe()

  const common = await getTranslations('common')
  const t = await getTranslations('access')
  const people = await getTranslations('people')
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
          <Text className="mt-2">
            <TextLink href="/households/people">{people('title')}</TextLink>
          </Text>
        </section>

        <section>
          <Subheading>{t('taxpayers.title')}</Subheading>
          {household.taxpayers.length === 0 && <Text className="mt-2">{t('taxpayers.none')}</Text>}
          <ul className="mt-4 max-w-md space-y-6">
            {household.taxpayers.map(({ id, name, kind, mayEdit, mayGive }) => (
              <li key={id} className="space-y-2">
                <Text>
                  <Strong>{name}</Strong> · {kind === 'person' ? t('taxpayers.person') : t('taxpayers.business')}
                </Text>
                {mayEdit && <RenameTaxpayerForm action={renameTaxpayer} id={id} name={name} />}
                {mayGive && (
                  <Text>
                    <TextLink href={`/households/taxpayers/${id}/access`} aria-label={`${t('grants.title')}: ${name}`}>
                      {t('grants.title')}
                    </TextLink>
                  </Text>
                )}
              </li>
            ))}
          </ul>
        </section>

        {given.length > 0 && (
          <section aria-label={t('grants.givenToYou')}>
            <Subheading>{t('grants.givenToYou')}</Subheading>
            <ul className="mt-4 max-w-md space-y-6">
              {given.map((grant) => (
                <li key={grant.id} className="space-y-2">
                  <Text>
                    {grant.taxpayer ? (
                      <>
                        <Strong>{grant.taxpayer.name}</Strong> · {grant.taxpayer.household}
                      </>
                    ) : (
                      <Strong>{grant.household?.name}</Strong>
                    )}
                  </Text>
                  <GrantLines grant={grant} />
                  {grant.taxpayer && !grant.record && grant.actions.includes('access.taxpayer.edit') && (
                    <RenameTaxpayerForm action={renameTaxpayer} id={grant.taxpayer.id} name={grant.taxpayer.name} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {(household.mayAddAny || !household.hasSelf) && (
          <section className="space-y-4">
            <Subheading>{t('taxpayers.add')}</Subheading>
            <AddTaxpayerForm action={addTaxpayer} offerSelf={!household.hasSelf} onlySelf={!household.mayAddAny} />
          </section>
        )}
      </div>
    </>
  )
}

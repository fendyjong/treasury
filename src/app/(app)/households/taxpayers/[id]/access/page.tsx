import { Subheading } from '@/components/catalyst/heading'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { GrantForm } from '@/components/ui/grant-form'
import { PageHeader } from '@/components/ui/page-header'
import { TakeBackButton } from '@/components/ui/take-back-button'
import { requireUser } from '@/modules/access/check'
import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
import { grantFormData } from '@/modules/access/grant-form-data'
import { GrantLines } from '@/modules/access/grant-lines'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { taxpayerName } from '@/modules/access/households'
import { getTranslations } from 'next-intl/server'

export default async function TaxpayerAccessPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!(await mayGive(id))) return <Denied />

  const t = await getTranslations('access')
  const grants = await grantsOf(id)
  const { users, groups } = await grantFormData()

  return (
    <>
      <PageHeader title={`${t('grants.title')}: ${await taxpayerName(id)}`} />
      <div className="mt-8 space-y-10">
        <section>
          {grants.length === 0 && <Text>{t('grants.none')}</Text>}
          <ul className="max-w-md space-y-6">
            {grants.map((grant) => (
              <li key={grant.id} className="space-y-2">
                <Text>
                  <Strong>{grant.holder.displayName}</Strong> ({grant.holder.username})
                </Text>
                <GrantLines grant={grant} />
                <TakeBackButton
                  grantId={grant.id}
                  action={takeBackTaxpayerGrant}
                  hidden={{}}
                  label={`${t('grants.takeBack')}: ${grant.holder.displayName}`}
                />
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-4">
          <Subheading>{t('grants.give')}</Subheading>
          <GrantForm users={users} groups={groups} action={giveTaxpayerAccess} hidden={{ taxpayer: id }} />
        </section>
      </div>
    </>
  )
}

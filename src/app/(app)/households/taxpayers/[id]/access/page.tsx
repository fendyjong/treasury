import { Subheading } from '@/components/catalyst/heading'
import { Denied } from '@/components/ui/denied'
import { GrantForm } from '@/components/ui/grant-form'
import { GrantList } from '@/components/ui/grant-list'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { giveTaxpayerAccess, takeBackTaxpayerGrant } from '@/modules/access/grant-actions'
import { grantFormData } from '@/modules/access/grant-form-data'
import { grantsOf, mayGive } from '@/modules/access/grants'
import { taxpayerName } from '@/modules/access/households'
import { getTranslations } from 'next-intl/server'

export default async function TaxpayerAccessPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  if (!(await mayGive(id))) return <Denied />

  const t = await getTranslations('access')
  const grants = await grantsOf(id)
  const { users, groups } = await grantFormData(id)

  return (
    <>
      <PageHeader title={`${t('grants.title')}: ${await taxpayerName(id)}`} />
      <div className="mt-8 space-y-10">
        <section>
          <GrantList grants={grants} action={takeBackTaxpayerGrant} hidden={{}} />
        </section>

        <section className="space-y-4">
          <Subheading>{t('grants.give')}</Subheading>
          <GrantForm users={users} groups={groups} action={giveTaxpayerAccess} hidden={{ taxpayer: id }} />
        </section>
      </div>
    </>
  )
}

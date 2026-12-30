import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { keptTaxpayer } from '@/modules/access/people-data'
import { getTranslations } from 'next-intl/server'
import { HandOverForm } from './hand-over-form'

export default async function TaxpayerKeeperPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser()
  const { id } = await params
  const taxpayer = await keptTaxpayer(id)
  if (!taxpayer) return <Denied />
  const t = await getTranslations('people')

  return (
    <>
      <PageHeader title={`${t('handOver.title')}: ${taxpayer.name}`} />
      <div className="mt-8">
        {taxpayer.waits ? (
          <Text>
            {t('handOver.waits')} <TextLink href="/households/requests">{t('requests.title')}</TextLink>
          </Text>
        ) : (
          <HandOverForm taxpayer={taxpayer.id} offerOwn={taxpayer.kind === 'person'} />
        )}
      </div>
    </>
  )
}

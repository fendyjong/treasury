import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { saveDocument } from '@/modules/documents/actions'
import { DocumentForm } from '@/modules/documents/components/document-form'
import { nameToAddTo } from '@/modules/documents/documents'
import { getTranslations } from 'next-intl/server'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function NewDocumentPage({ searchParams }: Props) {
  await requireUser()
  const { taxpayer, household } = await searchParams
  const side = taxpayer !== undefined ? { taxpayer: String(taxpayer) } : { household: String(household) }
  const name = await nameToAddTo(side)
  if (name === null) return <Denied />
  const t = await getTranslations('documents')

  return (
    <>
      <PageHeader title={`${t('add')}: ${name}`} />
      <div className="mt-8">
        <DocumentForm action={saveDocument} hidden={side} label={t('add')} />
      </div>
    </>
  )
}

import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { proposalOf } from '@/modules/assistant/proposals'
import { saveDocument } from '@/modules/documents/actions'
import { DocumentForm } from '@/modules/documents/components/document-form'
import { nameToAddTo } from '@/modules/documents/documents'
import { getTranslations } from 'next-intl/server'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function NewDocumentPage({ searchParams }: Props) {
  await requireUser()
  const { taxpayer, household, proposal: word } = await searchParams
  const side = taxpayer !== undefined ? { taxpayer: String(taxpayer) } : { household: String(household) }
  const name = await nameToAddTo(side)
  if (name === null) return <Denied />
  const t = await getTranslations('documents')
  const tAssistant = await getTranslations('assistant')

  const found = await proposalOf(word)
  const isOfSide =
    found?.form === 'document' &&
    ('taxpayer' in side
      ? 'taxpayer' in found && found.taxpayer === side.taxpayer
      : 'household' in found && found.household === side.household)
  const proposal = isOfSide ? found : undefined

  return (
    <>
      <PageHeader title={`${t('add')}: ${name}`} />
      <div className="mt-8 space-y-6">
        {proposal && <Text>{tAssistant('proposal.notice')}</Text>}
        {proposal?.file && <Text>{tAssistant('proposal.noticeFile')}</Text>}
        <DocumentForm
          key={proposal ? String(word) : ''}
          action={saveDocument}
          hidden={side}
          label={t('add')}
          document={proposal}
        />
      </div>
    </>
  )
}

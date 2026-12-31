import { Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { ClosedInto, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { accountsToPropose, proposalOf } from '@/modules/assistant/proposals'
import { saveEntry, workOutEntry } from '@/modules/books/actions'
import { EntryForm } from '@/modules/books/components/entry-form'
import { assetChoice } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { today } from '@/modules/books/today'
import { getTranslations } from 'next-intl/server'

type Props = {
  params: Promise<{ taxpayer: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

export default async function NewEntryPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  if (!(await can('books.entry.create', { taxpayer }))) return <Denied />

  const t = await getTranslations('books')
  if (books.closed)
    return (
      <>
        <PageHeader title={`${t('journal.new')}: ${books.name}`} />
        <div className="mt-8">
          <ClosedInto closed={books.closed} />
        </div>
      </>
    )
  const tAssistant = await getTranslations('assistant')
  const accounts = await accountsToPropose(taxpayer)

  const word = (await searchParams)?.proposal
  const found = await proposalOf(word)
  const proposal = found?.form === 'entry' && found.taxpayer === taxpayer ? found : null
  // An account may have been archived or closed to the user since.
  const start = proposal && {
    description: proposal.description,
    lines: proposal.lines.map((line) => ({
      ...line,
      account: accounts.some(({ id }) => id === line.account) ? line.account : '',
    })),
  }

  return (
    <>
      <PageHeader title={`${t('journal.new')}: ${books.name}`} />
      <div className="mt-8 space-y-6">
        {proposal && <Text>{tAssistant('proposal.notice')}</Text>}
        {proposal?.file && <Text>{tAssistant('proposal.noticeFile')}</Text>}
        <EntryForm
          key={proposal ? String(word) : ''}
          action={saveEntry}
          workOut={workOutEntry}
          taxpayer={taxpayer}
          currency={books.currency}
          accounts={accounts.map(({ id, code, name, type, is_cash, currency }) => ({
            id,
            code,
            name,
            archived: false,
            type,
            isCash: is_cash,
            currency,
          }))}
          choice={await assetChoice(taxpayer, await getTranslations('assets'))}
          date={proposal ? proposal.date : today(books.zone)}
          start={start ?? undefined}
        />
      </div>
    </>
  )
}

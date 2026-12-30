import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { saveEntry } from '@/modules/books/actions'
import { EntryForm } from '@/modules/books/components/entry-form'
import { NotOpened } from '@/modules/books/components/notes'
import { assetChoice, postableAccounts } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { today } from '@/modules/books/today'
import { getTranslations } from 'next-intl/server'

export default async function NewEntryPage({ params }: { params: Promise<{ taxpayer: string }> }) {
  await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  if (!(await can('books.entry.create', { taxpayer }))) return <Denied />

  const t = await getTranslations('books')
  const accounts = (await postableAccounts(taxpayer)).filter(({ archived_at }) => !archived_at)

  return (
    <>
      <PageHeader title={`${t('journal.new')}: ${books.name}`} />
      <div className="mt-8">
        <EntryForm
          action={saveEntry}
          taxpayer={taxpayer}
          currency={books.currency}
          accounts={accounts.map(({ id, code, name }) => ({ id, code, name, archived: false }))}
          choice={await assetChoice(taxpayer, await getTranslations('assets'))}
          date={today(books.zone)}
        />
      </div>
    </>
  )
}

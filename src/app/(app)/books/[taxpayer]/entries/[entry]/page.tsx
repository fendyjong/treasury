import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { FileList } from '@/components/ui/file-list'
import { NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { canAsk } from '@/modules/assistant/settings'
import { cancelEntry, saveEntry } from '@/modules/books/actions'
import { CancelEntryForm } from '@/modules/books/components/cancel-entry-form'
import { EntryForm } from '@/modules/books/components/entry-form'
import { assetChoice, entryOf, postableAccounts } from '@/modules/books/entries'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { deleteFile, uploadFile } from '@/modules/files/file-actions'
import { filesOf } from '@/modules/files/files'
import { getLocale, getTranslations } from 'next-intl/server'

type Content = NonNullable<NonNullable<Awaited<ReturnType<typeof entryOf>>>['versions'][number]['content']>

type VersionProps = {
  version: Content
  currency: string
  taxpayer: string
  /** The name of each asset by its id. */
  assets: Map<string, string>
}

/** One version of an entry in full. */
async function Version({ version, currency, taxpayer, assets }: VersionProps) {
  const t = await getTranslations('books.entry')
  const tLine = await getTranslations('books.line')
  // The lines name none to a user who may not view assets.
  const hasAssets = version.lines.some(({ asset }) => asset)
  const show = amountFormat(await getLocale(), currency)

  return (
    <div className="space-y-2">
      <Text>
        {version.date} · {version.description} {version.cancelled && <Badge>{t('cancelled')}</Badge>}
      </Text>
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader>{t('account')}</TableHeader>
            <TableHeader>{t('memo')}</TableHeader>
            <TableHeader className="text-right">{t('debit')}</TableHeader>
            <TableHeader className="text-right">{t('credit')}</TableHeader>
            {hasAssets && <TableHeader>{tLine('asset')}</TableHeader>}
          </TableRow>
        </TableHead>
        <TableBody>
          {version.lines.map(({ code, name, debit, credit, memo, asset }, position) => (
            <TableRow key={position}>
              <TableCell>
                {code} {name}
              </TableCell>
              <TableCell className="whitespace-normal">{memo}</TableCell>
              <TableCell className="text-right tabular-nums">{debit !== '0.00' && show(debit)}</TableCell>
              <TableCell className="text-right tabular-nums">{credit !== '0.00' && show(credit)}</TableCell>
              {hasAssets && (
                <TableCell className="whitespace-normal">
                  {asset && <TextLink href={`/books/${taxpayer}/assets/${asset}`}>{assets.get(asset)}</TextLink>}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export default async function EntryPage({ params }: { params: Promise<{ taxpayer: string; entry: string }> }) {
  const user = await requireUser()
  const { taxpayer, entry: id } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  const { currency, zone } = books
  if (!currency) return <NotOpened />
  const entry = await entryOf(taxpayer, id)
  if (!entry) return <Denied />

  const t = await getTranslations('books')
  const time = new Intl.DateTimeFormat(await getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: zone })
  const { number, version, current, versions, mayEdit, mayCancel } = entry
  const typed = (amount: string) => (amount === '0.00' ? '' : amount)
  const choice = await assetChoice(taxpayer, await getTranslations('assets'))
  const shown = { currency, taxpayer, assets: new Map(choice?.assets.map(({ id, label }) => [id, label])) }

  return (
    <>
      <PageHeader title={`${t('entry.number')} ${number}: ${books.name}`} />
      <div className="mt-8 space-y-10">
        <section className="space-y-4">
          <Version version={current} {...shown} />
        </section>

        <section className="space-y-4">
          <Subheading>{t('entry.timeline')}</Subheading>
          <ol className="space-y-6">
            {versions.map(({ version, savedBy, at, content }) => (
              <li key={version} className="space-y-2">
                <Text>{t('entry.version', { version, name: savedBy, when: time.format(at) })}</Text>
                {content ? <Version version={content} {...shown} /> : <Text>{t('entry.versionHidden')}</Text>}
              </li>
            ))}
          </ol>
        </section>

        {mayEdit && (
          <EntryForm
            key={version}
            action={saveEntry}
            taxpayer={taxpayer}
            currency={currency}
            accounts={(await postableAccounts(taxpayer)).map(({ id, code, name, archived_at }) => ({
              id,
              code,
              name,
              archived: archived_at !== null,
            }))}
            choice={choice}
            date={current.date}
            entry={{
              id,
              version,
              cancelled: current.cancelled,
              description: current.description,
              lines: current.lines.map(({ account, debit, credit, memo, position, asset }) => ({
                account,
                debit: typed(debit),
                credit: typed(credit),
                memo: memo ?? '',
                position,
                asset,
              })),
            }}
          />
        )}
        {mayCancel && !current.cancelled && (
          <CancelEntryForm action={cancelEntry} taxpayer={taxpayer} entry={id} version={version} />
        )}
        <FileList
          files={await filesOf('books.entry', id)}
          kind="books.entry"
          record={id}
          timeZone={zone}
          ask={await canAsk(user)}
          {...((mayEdit || mayCancel) && { upload: uploadFile, remove: deleteFile })}
        />
      </div>
    </>
  )
}

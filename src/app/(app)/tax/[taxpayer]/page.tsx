import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Subheading } from '@/components/catalyst/heading'
import { Input } from '@/components/catalyst/input'
import { Strong, Text } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { EmptyState } from '@/components/ui/empty-state'
import { Hidden, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { resourceOf } from '@/modules/books/visible'
import { setTaxLines } from '@/modules/tax/actions'
import { DownloadButton } from '@/modules/tax/components/download-button'
import { LinesForm, type LineRow } from '@/modules/tax/components/lines-form'
import { figures, maySeeTax, type Figures } from '@/modules/tax/figures'
import { linesFor, linesOf, type TaxLine } from '@/modules/tax/lines'
import { workbook } from '@/modules/tax/workbook'
import { getLocale, getTranslations } from 'next-intl/server'

type Props = {
  params: Promise<{ taxpayer: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

/** The file, or null when making it threw: the page says so and shows the rest. */
async function fileOf(...of: Parameters<typeof workbook>) {
  try {
    const { name, bytes } = await workbook(...of)
    return { name, file: bytes.toString('base64') }
  } catch (error) {
    console.error('the tax spreadsheet could not be made', error)
    return null
  }
}

/** The accounts as the form shows them, with the lines each may be given. */
async function rowsOf(accounts: Figures['accounts'], lines: TaxLine[], show: (amount: string) => string) {
  const t = await getTranslations('tax')
  const tBooks = await getTranslations('books')
  return Promise.all(
    accounts.map(async ({ account, line, isUnassigned, moved }): Promise<LineRow> => {
      // Without a line an account of assets or debts is in the file; an income or expense waits for one.
      const none = account.type === 'asset' || account.type === 'liability' ? t('inFile') : t('unassignedTitle')
      return {
        id: account.id,
        account: `${account.code} ${account.name}`,
        type: tBooks(`type.${account.type}`),
        ...(isUnassigned && moved !== null && { amount: show(moved) }),
        line: line ?? '',
        choices: [
          { value: '', text: none },
          ...linesFor(lines, account).map(({ key }) => ({ value: key, text: t(`line.${key}`) })),
        ],
        mayEdit: await can('books.account.edit', resourceOf(account)),
      }
    })
  )
}

export default async function TaxpayerTaxPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const books = (await maySeeTax(taxpayer)) ? await booksOf(taxpayer) : null
  if (!books) return <Denied />
  const { name, kind, country, currency, zone } = books
  const t = await getTranslations('tax')
  if (kind !== 'person') return <EmptyState>{t('personsOnly')}</EmptyState>
  const lines = linesOf(country)
  if (!lines) return <EmptyState>{t('noCountry')}</EmptyState>
  if (!currency) return <NotOpened />

  const current = today(zone).slice(0, 4)
  const asked = (await searchParams).year
  const isYear = typeof asked === 'string' && /^\d{4}$/.test(asked) && asked >= '1900' && asked <= current
  const year = isYear ? asked : current
  const { file, left, accounts: all } = (await figures(taxpayer, year))!
  // An archived one only while there is something to say about it.
  const accounts = all.filter(
    ({ account, line, moved, stands }) => !account.archived_at || line !== null || moved !== null || stands
  )
  const download = await fileOf(file, { name, country, currency, zone }, year)
  const show = amountFormat(await getLocale(), currency)
  const tBooks = await getTranslations('books')
  const unassigned = accounts.filter(({ isUnassigned }) => isUnassigned)
  const others = accounts.filter(({ isUnassigned }) => !isUnassigned)

  return (
    <>
      <PageHeader title={`${t('title')}: ${name}`} />
      <div className="mt-8 space-y-10">
        {/* The key puts the year of a new address into the field. */}
        <form key={year} className="flex flex-wrap items-end gap-4">
          <Field>
            <Label>{t('year')}</Label>
            <Input name="year" type="number" min={1900} max={Number(current)} defaultValue={year} />
          </Field>
          <Button type="submit" outline>
            {tBooks('list.show')}
          </Button>
        </form>
        <div className="space-y-4">
          <Text>{t('notTax')}</Text>
          <Hidden count={file.hidden} />
          {download ? <DownloadButton {...download}>{t('download')}</DownloadButton> : <Text>{t('failed')}</Text>}
        </div>
        {left.length > 0 && (
          <section className="space-y-2">
            <Subheading>{t('leftOut')}</Subheading>
            <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
              {left.map(({ id, code, name, total, by, on }) => (
                <li key={id} className="py-3">
                  <Text>
                    <Strong>{`${code} ${name}`}</Strong> · <span className="tabular-nums">{show(total)}</span>
                  </Text>
                  <Text>{t('setBy', { name: by, date: on })}</Text>
                </li>
              ))}
            </ul>
          </section>
        )}
        {accounts.length > 0 && (
          <section className="space-y-4">
            <Subheading>{t('accounts')}</Subheading>
            <LinesForm
              action={setTaxLines}
              taxpayer={taxpayer}
              unassigned={await rowsOf(unassigned, lines, show)}
              others={await rowsOf(others, lines, show)}
            />
          </section>
        )}
      </div>
    </>
  )
}

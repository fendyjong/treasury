import { Badge } from '@/components/catalyst/badge'
import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { Denied } from '@/components/ui/denied'
import { Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { StatBoxes } from '@/components/ui/stat-boxes'
import { can, requireUser } from '@/modules/access/check'
import { openBooks } from '@/modules/books/actions'
import { countFormat, percentFormat, periodBefore, statOf } from '@/modules/books/compare'
import { OpenForm } from '@/modules/books/components/open-form'
import { pageOf, Pager, PeriodForm, type Address } from '@/modules/books/components/period-form'
import { journalOf, journalTotals } from '@/modules/books/entries'
import { booksOf, mayOpen } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import { reports, reportTitle } from '@/modules/books/reports'
import { periodOf } from '@/modules/books/today'
import { hiddenCount, viewableAccounts } from '@/modules/books/visible'
import { getLocale, getTranslations } from 'next-intl/server'

type Props = { params: Promise<{ taxpayer: string }>; searchParams: Promise<Address> }

export default async function TaxpayerBooksPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer } = await params
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />

  const t = await getTranslations('books')
  const tAssets = await getTranslations('assets')
  const { name, currency, suggestedCurrency } = books
  const form = (await mayOpen(taxpayer)) && (
    <section className="space-y-4">
      <Subheading>{t('open.title')}</Subheading>
      <OpenForm action={openBooks} taxpayer={taxpayer} currency={currency ?? suggestedCurrency} />
    </section>
  )
  if (!currency)
    return (
      <>
        <PageHeader title={name} />
        <div className="mt-8">{form || <NotOpened />}</div>
      </>
    )

  const address = await searchParams
  const period = periodOf(address)
  const page = pageOf(address)
  const maySee = await can('books.entry.view', { taxpayer })
  const { entries, more } = await journalOf(taxpayer, period, page)
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const totals = await journalTotals(taxpayer, period)
  const lastPeriod = periodBefore(period)
  const last = lastPeriod && (await journalTotals(taxpayer, lastPeriod))
  const percent = percentFormat(locale)
  const stats = totals && [
    statOf(
      { label: t('stat.entries'), now: String(totals.count), before: last ? String(last.count) : undefined },
      countFormat(locale),
      percent
    ),
    statOf({ label: t('stat.entered'), now: totals.total, before: last?.total }, show, percent),
  ]
  const links = [
    (await can('books.entry.create', { taxpayer })) && { to: 'entries/new', text: t('journal.new') },
    ((await viewableAccounts(taxpayer)).length > 0 || (await can('books.account.create', { taxpayer }))) && {
      to: 'accounts',
      text: t('accounts.title'),
    },
    ...((await can('books.report.view', { taxpayer }))
      ? reports.map((report) => ({ to: `reports/${report}`, text: t(`report.${reportTitle[report]}`) }))
      : []),
    (await can('assets.asset.view', { taxpayer })) && { to: 'assets', text: tAssets('title') },
  ].filter((link) => link !== false)

  return (
    <>
      <PageHeader title={name} />
      <div className="mt-8 space-y-10">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map(({ to, text }) => (
            <li key={to}>
              <Text>
                <TextLink href={`/books/${taxpayer}/${to}`}>{text}</TextLink>
              </Text>
            </li>
          ))}
        </ul>
        {form}
        {maySee && (
          <section className="space-y-6">
            <Subheading>{t('journal.title')}</Subheading>
            <PeriodForm {...period} />
            {stats && <StatBoxes stats={stats} />}
            <HiddenBefore count={lastPeriod ? await hiddenCount({ taxpayer, ...lastPeriod }) : 0} />
            <Hidden count={await hiddenCount({ taxpayer, ...period })} />
            {entries.length === 0 && <Text>{t('journal.empty')}</Text>}
            {entries.length > 0 && (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>{t('entry.number')}</TableHeader>
                    <TableHeader>{t('entry.date')}</TableHeader>
                    <TableHeader>{t('entry.description')}</TableHeader>
                    <TableHeader className="text-right">{t('entry.total')}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {entries.map(({ id, number, date, description, total, cancelled }) => (
                    <TableRow key={id}>
                      <TableCell>
                        <TextLink href={`/books/${taxpayer}/entries/${id}`}>{number}</TextLink>
                      </TableCell>
                      <TableCell>{date}</TableCell>
                      <TableCell className="whitespace-normal">
                        {description} {cancelled && <Badge>{t('entry.cancelled')}</Badge>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{show(total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            <Pager {...period} page={page} more={more} />
          </section>
        )}
      </div>
    </>
  )
}

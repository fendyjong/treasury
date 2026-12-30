import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableRow } from '@/components/catalyst/table'
import { Denied } from '@/components/ui/denied'
import { PageHeader } from '@/components/ui/page-header'
import { can, requireUser } from '@/modules/access/check'
import { Hidden, NotOpened } from '@/modules/books/components/notes'
import { PeriodForm, type Address } from '@/modules/books/components/period-form'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import {
  balanceSheet,
  cashFlow,
  hiddenFrom,
  isReport,
  profitLoss,
  reportDates,
  reportTitle,
  type Report,
  type ReportDates,
  type Section,
} from '@/modules/books/reports'
import { getLocale, getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

type Line = { text: string; amount: string }
/** A part of a report: its accounts, any lines of its own, and its total. */
type Part = { title: string; lines: Line[]; total: string }
type Content = { before?: Line; parts: Part[]; after: Line[] }

/** The report in words and amounts, or null for a user who may not see it. */
async function contentOf(report: Report, taxpayer: string, dates: ReportDates): Promise<Content | null> {
  const t = await getTranslations('books')
  const partOf = (title: string, { rows, total }: Section<unknown>, more: Line[] = []): Part => ({
    title,
    lines: [...rows.map(({ account: { code, name }, amount }) => ({ text: `${code} ${name}`, amount })), ...more],
    total,
  })

  if (report === 'balance-sheet') {
    const found = await balanceSheet(taxpayer, dates.asOf)
    if (!found) return null
    const { asset, liability, equity, resultSoFar } = found
    const result = { text: t('report.resultSoFar'), amount: resultSoFar }
    const parts = [
      partOf(t('type.asset'), asset),
      partOf(t('type.liability'), liability),
      partOf(t('type.equity'), equity, [result]),
    ]
    return { parts, after: [] }
  }
  if (report === 'profit-loss') {
    const found = await profitLoss(taxpayer, dates)
    if (!found) return null
    const { income, expense, result } = found
    const parts = [partOf(t('type.income'), income), partOf(t('type.expense'), expense)]
    return { parts, after: [{ text: t('report.result'), amount: result }] }
  }
  const found = await cashFlow(taxpayer, dates)
  if (!found) return null
  return {
    before: { text: t('report.cashStart'), amount: found.start },
    parts: found.groups.map((group) => partOf(t(`flow.${group.of}`), group)),
    after: [
      { text: t('report.netChange'), amount: found.netChange },
      { text: t('report.cashEnd'), amount: found.end },
    ],
  }
}

function Amounts({ lines, show }: { lines: Line[]; show: (amount: string) => string }) {
  return (
    <Table dense>
      <TableBody>
        {lines.map(({ text, amount }, position) => (
          <TableRow key={position}>
            <TableCell className="whitespace-normal">{text}</TableCell>
            <TableCell className="text-right tabular-nums">{show(amount)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

type Props = { params: Promise<{ taxpayer: string; report: string }>; searchParams: Promise<Address> }

export default async function ReportPage({ params, searchParams }: Props) {
  await requireUser()
  const { taxpayer, report } = await params
  if (!isReport(report)) notFound()
  const books = await booksOf(taxpayer)
  if (!books) return <Denied />
  if (!books.currency) return <NotOpened />
  if (!(await can('books.report.view', { taxpayer }))) return <Denied />

  const dates = reportDates(await searchParams, books.zone)
  const content = await contentOf(report, taxpayer, dates)
  if (!content) return <Denied />
  const t = await getTranslations('books')
  const show = amountFormat(await getLocale(), books.currency)
  const { asOf, from, to } = dates

  return (
    <>
      <PageHeader title={`${t(`report.${reportTitle[report]}`)}: ${books.name}`} />
      <div className="mt-8 max-w-3xl space-y-8">
        <PeriodForm {...(report === 'balance-sheet' ? { asOf } : { from, to })} />
        <Hidden count={await hiddenFrom(report, taxpayer, dates)} />
        {content.before && <Amounts lines={[content.before]} show={show} />}
        {content.parts.map(({ title, lines, total }) => (
          <section key={title} className="space-y-2" aria-label={title}>
            <Subheading>{title}</Subheading>
            <Amounts lines={[...lines, { text: t('report.total'), amount: total }]} show={show} />
          </section>
        ))}
        {content.after.length > 0 && <Amounts lines={content.after} show={show} />}
      </div>
    </>
  )
}

import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableRow } from '@/components/catalyst/table'
import { Denied } from '@/components/ui/denied'
import { ClosedInto, Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { StatBoxes } from '@/components/ui/stat-boxes'
import { can, requireUser } from '@/modules/access/check'
import { percentFormat, statOf, type Figure } from '@/modules/books/compare'
import { PeriodForm, type Address } from '@/modules/books/components/period-form'
import { booksOf } from '@/modules/books/ledger'
import { amountFormat } from '@/modules/books/money'
import {
  balanceSheet,
  cashFlow,
  hiddenFrom,
  isReport,
  minus,
  profitLoss,
  reportDates,
  reportTitle,
  type Report,
  type ReportDates,
  type Section,
} from '@/modules/books/reports'
import { isDay, yearBefore } from '@/modules/books/today'
import { getLocale, getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'

type Line = { text: string; amount: string }
/** A part of a report: its accounts, any lines of its own, and its total. */
type Part = { title: string; lines: Line[]; total: string }
type Content = { figures: Figure[]; before?: Line; parts: Part[]; after: Line[] }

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
    const figures: Figure[] = [
      { label: t('stat.owned'), now: asset.total, good: 'up' },
      { label: t('stat.owed'), now: liability.total, good: 'down' },
      { label: t('stat.netWorth'), now: minus(asset.total, liability.total), good: 'up' },
    ]
    return { figures, parts, after: [] }
  }
  if (report === 'profit-loss') {
    const found = await profitLoss(taxpayer, dates)
    if (!found) return null
    const { income, expense, result } = found
    const parts = [partOf(t('type.income'), income), partOf(t('type.expense'), expense)]
    const figures: Figure[] = [
      { label: t('type.income'), now: income.total, good: 'up' },
      { label: t('type.expense'), now: expense.total, good: 'down' },
      { label: t('report.result'), now: result, good: 'up' },
    ]
    return { figures, parts, after: [{ text: t('report.result'), amount: result }] }
  }
  const found = await cashFlow(taxpayer, dates)
  if (!found) return null
  return {
    figures: [
      { label: t('report.cashStart'), now: found.start },
      { label: t('report.netChange'), now: found.netChange, good: 'up' },
      { label: t('report.cashEnd'), now: found.end, good: 'up' },
    ],
    before: { text: t('report.cashStart'), amount: found.start },
    parts: found.groups.map((group) => partOf(t(`flow.${group.of}`), group)),
    after: [
      { text: t('report.netChange'), amount: found.netChange },
      { text: t('report.cashEnd'), amount: found.end },
    ],
  }
}

/** The same dates one year earlier, or null when one that the report uses is no day. */
function datesBefore(report: Report, dates: ReportDates): ReportDates | null {
  const moved = { asOf: yearBefore(dates.asOf), from: yearBefore(dates.from), to: yearBefore(dates.to) }
  return (report === 'balance-sheet' ? [moved.asOf] : [moved.from, moved.to]).every(isDay) ? moved : null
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
  const locale = await getLocale()
  const show = amountFormat(locale, books.currency)
  const percent = percentFormat(locale)
  const lastDates = datesBefore(report, dates)
  const last = lastDates && (await contentOf(report, taxpayer, lastDates))
  const stats = content.figures.map((figure, index) =>
    statOf({ ...figure, before: last?.figures[index].now }, show, percent)
  )
  const { asOf, from, to } = dates

  return (
    <>
      <PageHeader title={`${t(`report.${reportTitle[report]}`)}: ${books.name}`} />
      <div className="mt-8 max-w-3xl space-y-8">
        <ClosedInto closed={books.closed} />
        <PeriodForm {...(report === 'balance-sheet' ? { asOf } : { from, to })} />
        <StatBoxes stats={stats} />
        <HiddenBefore count={lastDates ? await hiddenFrom(report, taxpayer, lastDates) : 0} />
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

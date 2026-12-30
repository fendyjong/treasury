import { Subheading } from '@/components/catalyst/heading'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { EmptyState } from '@/components/ui/empty-state'
import { PageHeader } from '@/components/ui/page-header'
import { requireUser } from '@/modules/access/check'
import { Hidden } from '@/modules/books/components/notes'
import { PeriodForm, type Address } from '@/modules/books/components/period-form'
import { amountFormat } from '@/modules/books/money'
import { combined, isReport, ownZone, reportDates, reports, reportTitle } from '@/modules/books/reports'
import { getLocale, getTranslations } from 'next-intl/server'

export default async function HouseholdBooksPage({ searchParams }: { searchParams: Promise<Address> }) {
  await requireUser()
  const address = await searchParams
  const report = isReport(address.report) ? address.report : 'balance-sheet'
  const dates = reportDates(address, await ownZone())
  const tables = await combined(report, dates)
  const t = await getTranslations('books')
  const locale = await getLocale()
  const { asOf, from, to } = dates

  return (
    <>
      <PageHeader title={t('report.household')} />
      <div className="mt-8 space-y-10">
        <PeriodForm
          {...(report === 'balance-sheet' ? { asOf } : { from, to })}
          report={report}
          reports={reports.map((value) => ({ value, text: t(`report.${reportTitle[value]}`) }))}
        />
        {tables.length === 0 && <EmptyState>{t('list.empty')}</EmptyState>}
        {tables.map(({ currency, columns, rows }) => {
          const show = amountFormat(locale, currency)
          return (
            <section key={currency} className="space-y-4" aria-label={currency}>
              <Subheading>{currency}</Subheading>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>{t(`report.${reportTitle[report]}`)}</TableHeader>
                    {columns.map(({ id, name }) => (
                      <TableHeader key={id} className="text-right">
                        {name}
                      </TableHeader>
                    ))}
                    <TableHeader className="text-right">{t('report.total')}</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(({ key, amounts, total }) => (
                    <TableRow key={key}>
                      <TableCell>{t(key)}</TableCell>
                      {amounts.map((amount, index) => (
                        <TableCell key={columns[index].id} className="text-right tabular-nums">
                          {show(amount)}
                        </TableCell>
                      ))}
                      <TableCell className="text-right font-medium tabular-nums">{show(total)}</TableCell>
                    </TableRow>
                  ))}
                  {columns.some(({ hidden }) => hidden > 0) && (
                    <TableRow>
                      <TableCell />
                      {columns.map(({ id, hidden }) => (
                        <TableCell key={id} className="text-right whitespace-normal">
                          <Hidden count={hidden} />
                        </TableCell>
                      ))}
                      <TableCell />
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </section>
          )
        })}
      </div>
    </>
  )
}

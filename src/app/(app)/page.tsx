import { Button } from '@/components/catalyst/button'
import { Field, Label } from '@/components/catalyst/fieldset'
import { Subheading } from '@/components/catalyst/heading'
import { Select } from '@/components/catalyst/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/catalyst/table'
import { Text, TextLink } from '@/components/catalyst/text'
import { BarChart } from '@/components/ui/bar-chart'
import { EmptyState } from '@/components/ui/empty-state'
import { ClosedInto, Hidden, HiddenBefore, NotOpened } from '@/components/ui/notes'
import { PageHeader } from '@/components/ui/page-header'
import { RingChart, RingKey } from '@/components/ui/ring-chart'
import { StatBoxes } from '@/components/ui/stat-boxes'
import { can, requireUser } from '@/modules/access/check'
import { percentFormat, statOf, type Figure } from '@/modules/books/compare'
import { EntriesTable } from '@/modules/books/components/entries-table'
import { dashboardOf } from '@/modules/books/dashboard'
import { journalOf } from '@/modules/books/entries'
import { booksToEnter, firstYear } from '@/modules/books/ledger'
import { amountFormat, toHundredths } from '@/modules/books/money'
import { today } from '@/modules/books/today'
import { hiddenCount } from '@/modules/books/visible'
import { mayAdd } from '@/modules/documents/documents'
import clsx from 'clsx'
import { getLocale, getTranslations } from 'next-intl/server'

type Dashboard = NonNullable<Awaited<ReturnType<typeof dashboardOf>>>
type Show = (amount: string) => string

/** The years from the first entry to this one, newest first. The year 1 has no year before it to compare with. */
function yearsOf(first: string | null, thisYear: string) {
  const last = Number(thisYear)
  const count = Math.max(last - Math.max(Number(first ?? last), 2) + 1, 1)
  return Array.from({ length: count }, (_, index) => String(last - index).padStart(4, '0'))
}

function Block({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className={clsx(className, 'relative min-w-0 rounded-lg border border-zinc-950/10 p-4 dark:border-white/10')}
    >
      {children}
    </section>
  )
}

async function Charts({ year, months, show }: { year: string; months: Dashboard['months']; show: Show }) {
  const t = await getTranslations('home')
  const month = new Intl.DateTimeFormat(await getLocale(), { month: 'short', timeZone: 'UTC' })
  const max = [...months.now, ...months.before]
    .flatMap((one) => (one ? [one.income, one.expense] : []))
    .reduce((largest, amount) => (toHundredths(amount) > toHundredths(largest) ? amount : largest), '0.00')

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(['income', 'expense'] as const).map((of) => {
        const title = t(of === 'income' ? 'incomeByMonth' : 'expensesByMonth')
        return (
          <Block key={of} title={title}>
            <BarChart
              title={title}
              bars={months.now.map((now, index) => ({
                label: month.format(Date.UTC(2000, index)),
                now: now && now[of],
                before: months.before[index][of],
              }))}
              now={year}
              before={String(Number(year) - 1).padStart(4, '0')}
              max={max}
              month={t('month')}
              show={show}
            />
          </Block>
        )
      })}
    </div>
  )
}

async function Balances({ taxpayer, cash, show }: { taxpayer: string; cash: Dashboard['cash']; show: Show }) {
  const t = await getTranslations('home')
  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  if (cash.accounts.length === 0) return <Text className="mt-4">{t('noCash')}</Text>
  // Under each other, so that no amount is cut off where the block is narrow.
  const amounts = (now: string, before: string) => (
    <>
      {show(now)}
      <div className="font-normal text-zinc-500 dark:text-zinc-400">{show(before)}</div>
    </>
  )

  return (
    <Table dense className="mt-2">
      <TableHead>
        <TableRow>
          <TableHeader>{t('account')}</TableHeader>
          <TableHeader className="text-right">
            {t('now')}
            <div className="font-normal">{t('lastYear')}</div>
          </TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {cash.accounts.map(({ id, code, name, now, before, foreign }) => (
          <TableRow key={id}>
            <TableCell className="whitespace-normal">
              <TextLink href={`/books/${taxpayer}/accounts/${id}`}>
                {code} {name}
              </TextLink>
              {foreign && (
                <div className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                  {amountFormat(locale, foreign.currency)(foreign.amount)}
                </div>
              )}
            </TableCell>
            <TableCell className="text-right tabular-nums">{amounts(now, before)}</TableCell>
          </TableRow>
        ))}
        <TableRow className="font-semibold">
          <TableCell>{tBooks('report.total')}</TableCell>
          <TableCell className="text-right tabular-nums">{amounts(cash.now, cash.before)}</TableCell>
        </TableRow>
      </TableBody>
    </Table>
  )
}

async function Expenses({ ring: { parts, total }, show }: { ring: Dashboard['ring']; show: Show }) {
  const t = await getTranslations('home')
  const tBooks = await getTranslations('books')
  const percent = new Intl.NumberFormat(await getLocale(), { style: 'percent', maximumFractionDigits: 0 })
  if (parts.length === 0) return <Text className="mt-4">{t('noExpenses')}</Text>

  return (
    <div className="mt-4 flex flex-wrap items-center gap-6">
      <RingChart parts={parts.map(({ share }) => share)} total={`${show(total)}\n${tBooks('report.total')}`} />
      <ul className="min-w-0 flex-[1_1_8rem] space-y-2">
        {parts.map(({ name, share, before }, index) => (
          <li key={index} className="flex items-baseline gap-2">
            <RingKey index={index} />
            <Text className="min-w-0 wrap-break-word">
              {t('share', { name: name ?? t('rest'), share: percent.format(share), before: percent.format(before) })}
            </Text>
          </li>
        ))}
      </ul>
    </div>
  )
}

type Books = Awaited<ReturnType<typeof booksToEnter>>

/** The user's own books or, when those are closed, the ones they went into, as far as the user may open them. */
function ownAmong(books: Books, user: string) {
  let own = books.find(({ is_self, keeperId }) => is_self && keeperId === user)
  for (;;) {
    const into = own?.closed?.into.id
    const next = books.find(({ id }) => id === into)
    if (!next) return own
    own = next
  }
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function HomePage({ searchParams }: Props) {
  const user = await requireUser()
  const t = await getTranslations('home')
  const books = await booksToEnter()
  if (books.length === 0) {
    const tCommon = await getTranslations('common')
    return (
      <>
        <PageHeader title={tCommon('appName')} />
        <EmptyState>{t('none')}</EmptyState>
      </>
    )
  }

  const address = await searchParams
  const chosen = books.find(({ id }) => id === address.taxpayer) ?? ownAmong(books, user.id) ?? books[0]
  const { id: taxpayer, currency, zone, closed } = chosen
  const day = today(zone)
  const thisYear = day.slice(0, 4)
  const years =
    currency && (await can('books.report.view', { taxpayer })) ? yearsOf(await firstYear(taxpayer), thisYear) : []
  const year = years.find((one) => one === address.year) ?? thisYear

  const pickers = (books.length > 1 || years.length > 0) && (
    // The key puts the choice of a new address into the fields.
    <form key={`${taxpayer} ${year}`} method="get" className="flex flex-wrap items-end gap-4">
      {books.length > 1 && (
        <Field className="max-w-full">
          <Label>{t('taxpayer')}</Label>
          <Select name="taxpayer" defaultValue={taxpayer}>
            {books.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {years.length > 0 && (
        <Field>
          <Label>{t('year')}</Label>
          <Select name="year" defaultValue={year}>
            {years.map((one) => (
              <option key={one}>{one}</option>
            ))}
          </Select>
        </Field>
      )}
      <Button type="submit" outline>
        {t('show')}
      </Button>
    </form>
  )
  if (!currency)
    return (
      <>
        <PageHeader title={t('title')} />
        <div className="mt-8 space-y-6">
          {pickers}
          <NotOpened />
        </div>
      </>
    )

  const tBooks = await getTranslations('books')
  const locale = await getLocale()
  const show = amountFormat(locale, currency)
  const dashboard = await dashboardOf(taxpayer, year, day)
  const figures: Figure[] = dashboard
    ? [
        { label: t('cash'), now: dashboard.cash.now, before: dashboard.cash.before, good: 'up' },
        { label: tBooks('type.income'), ...dashboard.income, good: 'up' },
        { label: tBooks('type.expense'), ...dashboard.expense, good: 'down' },
        { label: tBooks('report.result'), ...dashboard.result, good: 'up' },
      ]
    : []
  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
  const written = (text: string) => dayFormat.format(new Date(`${text}T00:00:00Z`))

  const mayEnterNew = !closed && (await can('books.entry.create', { taxpayer }))
  const mayAddAsset =
    mayEnterNew && (await can('assets.asset.view', { taxpayer })) && (await can('assets.asset.create', { taxpayer }))
  const links = [
    mayEnterNew && { text: t('addEntry'), href: `/books/${taxpayer}/entries/new` },
    mayAddAsset && { text: t('addAsset'), href: `/books/${taxpayer}/entries/new` },
    (await mayAdd({ taxpayer })) && { text: t('addDocument'), href: `/documents/new?taxpayer=${taxpayer}` },
  ].filter((link) => link !== false)
  const seesEntries = await can('books.entry.view', { taxpayer })
  const latest = (await journalOf(taxpayer, {}, 1)).entries.slice(0, 5)
  // With the dashboard the note stands above the charts, but it counts only up to the end of the period.
  const hidden = seesEntries && (!dashboard || latest.length === 0) ? await hiddenCount({ taxpayer }) : 0

  return (
    <>
      <PageHeader title={t('title')} />
      <div className="mt-8 space-y-6">
        <ClosedInto closed={closed} />
        {pickers}
        {!dashboard && links.length === 0 && !seesEntries && <Text>{t('nothing')}</Text>}
        {dashboard && (
          <>
            <Text>
              {t('period', {
                from: written(dashboard.period.from),
                to: written(dashboard.period.to),
                beforeFrom: written(dashboard.lastPeriod.from),
                beforeTo: written(dashboard.lastPeriod.to),
              })}
            </Text>
            <StatBoxes stats={figures.map((figure) => statOf(figure, show, percentFormat(locale)))} />
            <HiddenBefore count={dashboard.hiddenBefore} />
            <Hidden count={dashboard.hidden} />
            <Charts year={year} months={dashboard.months} show={show} />
          </>
        )}
        {(dashboard || links.length > 0) && (
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {dashboard && (
              <>
                <Block title={t('balances')}>
                  <Subheading>{t('balances')}</Subheading>
                  <Balances taxpayer={taxpayer} cash={dashboard.cash} show={show} />
                </Block>
                <Block title={t('expensesByAccount')}>
                  <Subheading>{t('expensesByAccount')}</Subheading>
                  <Expenses ring={dashboard.ring} show={show} />
                </Block>
              </>
            )}
            {links.length > 0 && (
              <Block title={t('quick')}>
                <Subheading>{t('quick')}</Subheading>
                <div className="mt-4 flex flex-col items-start gap-2">
                  {links.map(({ text, href }, index) => (
                    <Button
                      key={text}
                      href={href}
                      {...(index === 0 ? { color: 'dark/zinc' as const } : { outline: true as const })}
                    >
                      {text}
                    </Button>
                  ))}
                </div>
              </Block>
            )}
          </div>
        )}
        {seesEntries && (
          <Block title={t('latest')}>
            <Subheading>{t('latest')}</Subheading>
            {hidden > 0 && (
              <div className="mt-4">
                <Hidden count={hidden} />
              </div>
            )}
            {latest.length === 0 && hidden === 0 && <Text className="mt-4">{tBooks('journal.empty')}</Text>}
            {latest.length > 0 && (
              <div className="mt-2">
                <EntriesTable taxpayer={taxpayer} entries={latest} show={show} />
              </div>
            )}
            <Text className="mt-4">
              <TextLink href={`/books/${taxpayer}`}>{t('allEntries')}</TextLink>
            </Text>
          </Block>
        )}
      </div>
    </>
  )
}

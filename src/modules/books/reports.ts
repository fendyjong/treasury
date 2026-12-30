import { db } from '@/db/client'
import { can, requireUser } from '@/modules/access/check'
import { sql } from 'kysely'
import 'server-only'
import { booksOf } from './ledger'
import { fromHundredths, sumOf, toHundredths } from './money'
import { flows, type AccountType, type Flow } from './standard-chart'
import { isDay, periodOf, settingsOf, today, yearOf, type Period } from './today'
import { currentEntries, hiddenCount, isVisible, viewableAccounts, type Account } from './visible'

export const reports = ['balance-sheet', 'profit-loss', 'cash-flow'] as const
export type Report = (typeof reports)[number]
export const isReport = (text: unknown): text is Report => reports.some((report) => report === text)

/** The screen text `books.report` of each report's name. */
export const reportTitle = {
  'balance-sheet': 'balanceSheet',
  'profit-loss': 'profitLoss',
  'cash-flow': 'cashFlow',
} as const

/** The dates of a report: `asOf` alone for the balance sheet, else `from` and `to`. */
export type ReportDates = { asOf: string; from: string; to: string }

/** What an address asks for. A date that is missing or wrong takes its default: today, or the current year. */
export function reportDates(address: { asOf?: unknown; from?: unknown; to?: unknown }, zone: string): ReportDates {
  const day = today(zone)
  const { from, to } = periodOf(address, yearOf(day))
  return { asOf: isDay(address.asOf) ? address.asOf : day, from, to }
}

type Row = { account: Account; amount: string }
export type Section<Of> = { of: Of; rows: Row[]; total: string }

export const minus = (one: string, other: string) => fromHundredths(toHundredths(one) - toHundredths(other))
const isDebitSide = (type: AccountType) => type === 'asset' || type === 'expense'

/** The lines in a period of the visible entries that are not cancelled. `Before` leaves out the day itself. */
function linesIn(taxpayer: string, accounts: Account[], { from, to, before }: Period & { before?: string }) {
  let lines = currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('v.cancelled', '=', false)
    .where(isVisible(accounts))
  if (from) lines = lines.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  if (before) lines = lines.where('v.entry_date', '<', sql<Date>`${before}::date`)
  return lines
}

const debitsLessCredits = sql<string>`sum(l.debit - l.credit)`

/** Each account that has a sum, with it, in the order of the accounts. */
function withSums(accounts: Account[], sums: { account_id: string; sum: string }[]) {
  const sumOfAccount = new Map(sums.map(({ account_id, sum }) => [account_id, sum]))
  return accounts.flatMap((account) => {
    const sum = sumOfAccount.get(account.id)
    return sum === undefined ? [] : [{ account, sum }]
  })
}

/** Debits less credits of each viewable account that has a line in the period, by code. */
async function movements(taxpayer: string, { withCash, ...period }: Period & { before?: string; withCash?: boolean }) {
  const accounts = await viewableAccounts(taxpayer)
  let lines = linesIn(taxpayer, accounts, period)
  if (withCash) {
    const cash = accounts.filter(({ is_cash }) => is_cash).map(({ id }) => id)
    lines = lines.where(
      sql<boolean>`exists (select from books_lines where version_id = v.id and account_id = any(${cash}::uuid[]))`
    )
  }
  const sums = await lines
    .select(['l.account_id', debitsLessCredits.as('sum')])
    .groupBy('l.account_id')
    .execute()
  return withSums(accounts, sums)
}

type Movements = ReturnType<typeof withSums>

/** The accounts of one type, each on its own side: an income of 5 is 5 and not -5. */
function sectionOf(type: AccountType, moved: Movements): Section<AccountType> {
  const rows = moved
    .filter(({ account }) => account.type === type)
    .map(({ account, sum }) => ({ account, amount: isDebitSide(type) ? sum : minus('0', sum) }))
  return { of: type, rows, total: sumOf(rows.map(({ amount }) => amount)) }
}

/** Income less expenses. */
const resultOf = (moved: Movements) => minus(sectionOf('income', moved).total, sectionOf('expense', moved).total)

/** The total of equity holds the result so far, so assets equal liabilities plus equity. */
export async function balanceSheet(taxpayer: string, asOf: string) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const moved = await movements(taxpayer, { to: asOf })
  const standing = moved.filter(({ sum }) => toHundredths(sum) !== BigInt(0))
  const resultSoFar = resultOf(moved)
  const equity = sectionOf('equity', standing)
  return {
    asset: sectionOf('asset', standing),
    liability: sectionOf('liability', standing),
    equity: { ...equity, total: sumOf([equity.total, resultSoFar]) },
    resultSoFar,
  }
}

export async function profitLoss(taxpayer: string, { from, to }: Period) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const moved = await movements(taxpayer, { from, to })
  return { income: sectionOf('income', moved), expense: sectionOf('expense', moved), result: resultOf(moved) }
}

/** The income and the expenses of each of the twelve months of a year, YYYY, up to the last day. */
export async function byMonth(taxpayer: string, year: string, lastDay = `${year}-12-31`) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const accounts = await viewableAccounts(taxpayer)
  const sums = await linesIn(taxpayer, accounts, { from: `${year}-01-01`, to: lastDay })
    .select(['l.account_id', debitsLessCredits.as('sum')])
    .select(sql<number>`extract(month from v.entry_date)::int`.as('month'))
    .groupBy(['l.account_id', 'month'])
    .execute()
  return Array.from({ length: 12 }, (_, index) => {
    const moved = withSums(
      accounts,
      sums.filter(({ month }) => month === index + 1)
    )
    return { income: sectionOf('income', moved).total, expense: sectionOf('expense', moved).total }
  })
}

/** The movements on cash accounts, grouped by what the other side of the entry was. */
export async function cashFlow(taxpayer: string, { from, to }: { from: string; to: string }) {
  if (!(await can('books.report.view', { taxpayer }))) return null
  const start = sumOf(
    (await movements(taxpayer, { before: from })).filter(({ account }) => account.is_cash).map(({ sum }) => sum)
  )
  const others = (await movements(taxpayer, { from, to, withCash: true })).filter(({ account }) => !account.is_cash)
  const groups = flows.map((flow): Section<Flow> => {
    const rows = others
      .filter(({ account }) => account.flow === flow)
      .map(({ account, sum }) => ({ account, amount: minus('0', sum) }))
    return { of: flow, rows, total: sumOf(rows.map(({ amount }) => amount)) }
  })
  const netChange = sumOf(groups.map(({ total }) => total))
  return { start, groups, netChange, end: sumOf([start, netChange]) }
}

/** What a report leaves out, counted over the time its figures rest on. */
export function hiddenFrom(report: Report, taxpayer: string, { asOf, from, to }: ReportDates) {
  if (report === 'balance-sheet') return hiddenCount({ taxpayer, to: asOf })
  if (report === 'profit-loss') return hiddenCount({ taxpayer, from, to })
  return hiddenCount({ taxpayer, to, cashOnly: true })
}

/** The combined view's figures of one taxpayer, by the key of their screen text. */
async function figuresOf(report: Report, taxpayer: string, dates: ReportDates): Promise<Record<string, string>> {
  if (report === 'balance-sheet') {
    const { asset, liability, equity, resultSoFar } = (await balanceSheet(taxpayer, dates.asOf))!
    // The result is a part of equity, so it stands before that total, as on the taxpayer's own balance sheet.
    return {
      'type.asset': asset.total,
      'type.liability': liability.total,
      'report.resultSoFar': resultSoFar,
      'type.equity': equity.total,
    }
  }
  if (report === 'profit-loss') {
    const { income, expense, result } = (await profitLoss(taxpayer, dates))!
    return { 'type.income': income.total, 'type.expense': expense.total, 'report.result': result }
  }
  const { start, groups, end } = (await cashFlow(taxpayer, dates))!
  return {
    'report.cashStart': start,
    ...Object.fromEntries(groups.map(({ of, total }) => [`flow.${of}`, total])),
    'report.cashEnd': end,
  }
}

/** The time zone of the signed-in user's own household. */
export async function ownZone() {
  const { householdId } = await requireUser()
  const { country } = await db
    .selectFrom('households')
    .select('country')
    .where('id', '=', householdId)
    .executeTakeFirstOrThrow()
  return settingsOf(country).zone
}

/** The open books of the household whose reports the signed-in user may see, side by side: one table per currency. */
export async function combined(report: Report, dates: ReportDates) {
  const { householdId } = await requireUser()
  const taxpayers = await db
    .selectFrom('taxpayers')
    .innerJoin('books_ledgers', 'taxpayer_id', 'taxpayers.id')
    .select('taxpayers.id')
    .where('household_id', '=', householdId)
    .orderBy('name')
    .orderBy('taxpayers.id')
    .execute()
  const columns = []
  for (const { id } of taxpayers) {
    if (!(await can('books.report.view', { taxpayer: id }))) continue
    const { name, currency } = (await booksOf(id))!
    const figures = await figuresOf(report, id, dates)
    columns.push({ id, name, currency: currency!, figures, hidden: await hiddenFrom(report, id, dates) })
  }
  return [...Map.groupBy(columns, ({ currency }) => currency)].map(([currency, own]) => ({
    currency,
    columns: own,
    rows: Object.keys(own[0].figures).map((key) => ({
      key,
      amounts: own.map(({ figures }) => figures[key]),
      total: sumOf(own.map(({ figures }) => figures[key])),
    })),
  }))
}

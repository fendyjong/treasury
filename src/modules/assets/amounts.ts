import { can } from '@/modules/access/check'
import { fromHundredths, toHundredths } from '@/modules/books/money'
import type { AccountType } from '@/modules/books/standard-chart'
import { currentEntries, isVisible, viewableAccounts } from '@/modules/books/visible'
import { sql } from 'kysely'
import 'server-only'

// Like a report of the books, everything here is made from the entries the signed-in user may see, in their current
// version and without the cancelled ones.

export type AssetLine = {
  asset: string
  /** The id of the account the line is on. */
  account: string
  entry: string
  number: number
  date: string
  description: string
  memo: string | null
  type: AccountType
  /** Debit less credit. */
  amount: string
}

const visibleLines = async (taxpayer: string) =>
  currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .where('v.cancelled', '=', false)
    .where(isVisible(await viewableAccounts(taxpayer)))

/** The lines that name an asset, oldest first; null for a user who may do neither of the two things they are for. */
export async function assetLines(taxpayer: string): Promise<AssetLine[] | null> {
  if (!(await can('assets.asset.view', { taxpayer }))) return null
  if (!(await can('books.report.view', { taxpayer })) && !(await can('books.entry.view', { taxpayer }))) return null
  return (await visibleLines(taxpayer))
    .select(['e.id as entry', 'e.number', 'v.description', 'l.memo', 'a.id as account'])
    .select([
      sql<string>`l.asset_id`.as('asset'),
      sql<string>`v.entry_date::text`.as('date'),
      sql<AccountType>`a.type`.as('type'),
      sql<string>`l.debit - l.credit`.as('amount'),
    ])
    .where('l.asset_id', 'is not', null)
    .orderBy('v.entry_date')
    .orderBy('e.number')
    .orderBy('l.position')
    .execute()
}

const ZERO = BigInt(0)

/**
 * What the lines of one asset say about it at the end of a day. A sold one has the year of its sale and the highest cost
 * it had in that year; `none` is an asset that has no cost and never lost one.
 */
export type Standing = { is: 'none' } | { is: 'owned'; cost: string } | { is: 'sold'; year: string; cost: string }

export function standingAt(lines: AssetLine[], day: string): Standing {
  const onCost = lines.filter(({ type, date }) => type === 'asset' && date <= day)
  const steps = [...Map.groupBy(onCost, ({ entry }) => entry).values()]
    .map((own) => ({
      date: own[0].date,
      number: own[0].number,
      change: own.reduce((sum, { amount }) => sum + toHundredths(amount), ZERO),
    }))
    // An entry that moves the asset between accounts changes nothing.
    .filter(({ change }) => change !== ZERO)
    // Within a day, what adds comes before what takes off, whichever was typed first.
    .sort(
      (one, other) =>
        one.date.localeCompare(other.date) ||
        Number(one.change < ZERO) - Number(other.change < ZERO) ||
        one.number - other.number
    )
  const costs = steps.reduce<bigint[]>((costs, { change }) => [...costs, (costs.at(-1) ?? ZERO) + change], [])
  const cost = costs.at(-1) ?? ZERO
  if (cost !== ZERO) return { is: 'owned', cost: fromHundredths(cost) }
  if (!steps.some(({ change }) => change < ZERO)) return { is: 'none' }

  const year = steps.at(-1)!.date.slice(0, 4)
  const first = steps.findIndex(({ date }) => date.startsWith(year))
  const inYear = [costs[first - 1] ?? ZERO, ...costs.slice(first)]
  return { is: 'sold', year, cost: fromHundredths(inYear.reduce((most, one) => (one > most ? one : most))) }
}

/** The payments among the lines of one asset, newest first. */
export const paymentsAmong = (lines: AssetLine[]) => lines.filter(({ type }) => type === 'expense').reverse()

/** The accounts of the yearly list whose lines should name an asset. Only for a query that has `books_accounts` as `a`. */
const isForAssets = sql<boolean>`a.type = 'asset' and a.flow = 'investing' and not a.is_cash`

/**
 * By account code, what no asset of the list at the end of a day stands for; not zero ones. `held` are the ids of the
 * assets that may be on it. A line without an asset counts on an account that is there for assets, a line that names
 * another asset on every account that a cost can be on.
 */
export async function unnamedAt(taxpayer: string, day: string, held: string[]) {
  if (!(await can('assets.asset.view', { taxpayer }))) return []
  if (!(await can('books.report.view', { taxpayer }))) return []
  return (await visibleLines(taxpayer))
    .select(['a.id', 'a.code', 'a.name', sql<string>`sum(l.debit - l.credit)`.as('amount')])
    .where(
      sql<boolean>`case when l.asset_id is null then ${isForAssets}
        else a.type = 'asset' and l.asset_id <> all(${held}::uuid[]) end`
    )
    .where('v.entry_date', '<=', sql<Date>`${day}::date`)
    .groupBy(['a.id', 'a.code', 'a.name'])
    .having(sql<boolean>`sum(l.debit - l.credit) <> 0`)
    .orderBy(sql`a.code collate "C"`)
    .execute()
}

/** How many entries the user is not shown that name the asset, or, with a day, that the list at that day rests on. */
export async function hiddenAmong(taxpayer: string, about: { asset: string } | { day: string }): Promise<number> {
  if (!(await can('assets.asset.view', { taxpayer }))) return 0
  const its =
    'asset' in about
      ? sql<boolean>`l.asset_id = ${about.asset}`
      : sql<boolean>`l.asset_id is not null or ${isForAssets}`
  let hidden = currentEntries(taxpayer)
    .where('v.cancelled', '=', false)
    .where(sql<boolean>`not ${isVisible(await viewableAccounts(taxpayer))}`)
    .where(
      sql<boolean>`exists (
        select from books_lines l join books_accounts a on a.id = l.account_id where l.version_id = v.id and (${its})
      )`
    )
  if ('day' in about) hidden = hidden.where('v.entry_date', '<=', sql<Date>`${about.day}::date`)
  const { count } = await hidden.select(sql<number>`count(*)::int`.as('count')).executeTakeFirstOrThrow()
  return count
}

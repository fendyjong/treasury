import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { assetLines, standingAt, type AssetLine } from '@/modules/assets/amounts'
import { assetsOf, isHeldAt, type NamedAsset } from '@/modules/assets/assets'
import { booksOf } from '@/modules/books/ledger'
import { sumOf } from '@/modules/books/money'
import { heldOn, type Purchase } from '@/modules/books/purchases'
import type { AccountType } from '@/modules/books/standard-chart'
import { today } from '@/modules/books/today'
import { currentEntries, hiddenCount, isVisible, viewableAccounts, type Account } from '@/modules/books/visible'
import { sql } from 'kysely'
import 'server-only'
import { lineOf, linesOf, NOT_FOR_TAX } from './lines'

/** Whether the signed-in user may have the figures of a taxpayer: whoever sees both the reports and the assets. */
export const maySeeTax = async (taxpayer: string) =>
  (await can('books.report.view', { taxpayer })) && (await can('assets.asset.view', { taxpayer }))

type Counted = Account & { line: string | null }
type Named = Pick<Account, 'id' | 'code' | 'name' | 'type'>

export type Month = {
  /** 1 to 12, or null for the total of the year. */
  month: number | null
  turnover: string
  /** Since January; null in the total. */
  turnoverSoFar: string | null
  wages: string
  withheld: string
  paidOver: string
  income: string
  expenses: string
  result: string
}

/** A part of a purchase of foreign money that is still held. */
type HeldPurchase = { day: string; amount: string; rate: string; currency: string }
/**
 * A row of the assets: a cash account, or a purchase it still holds when it is in another currency; an asset; or what the
 * lines of an account give to no asset that is listed.
 */
export type AssetRow = { cost: string; amount: string } & (
  { of: 'cash' | 'rest'; account: Named; purchase?: HeldPurchase } | ({ of: 'asset'; sold?: string } & NamedAsset)
)

const named = ({ id, code, name, type }: Account): Named => ({ id, code, name, type })

/**
 * The visible lines that count, up to the end of the year. `month` is null for those of an earlier year, and for those a
 * closing made: they carry a balance over, and nothing was earned, withheld or paid with them.
 */
const linesUpTo = async (taxpayer: string, year: string) =>
  currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('v.cancelled', '=', false)
    .where(isVisible(await viewableAccounts(taxpayer)))
    .where('v.entry_date', '<=', sql<Date>`${`${year}-12-31`}::date`)
    .select(['l.account_id', 'l.asset_id', 'l.debit', 'l.credit'])
    .select(
      sql`case when not e.carried and v.entry_date >= ${`${year}-01-01`}::date
        then extract(month from v.entry_date)::int end`.as('month')
    )

type Lines = Awaited<ReturnType<typeof linesUpTo>>

/** The twelve months and, last, their total. */
async function monthsOf(lines: Lines, accounts: Counted[]) {
  const on = (which: (account: Counted) => boolean) =>
    sql`account_id = any(${accounts.filter(which).map(({ id }) => id)}::uuid[])`
  const counts = (type: AccountType) => on((account) => account.type === type && account.line !== NOT_FOR_TAX)
  const turnover = on(({ line }) => line === 'turnover')
  const wages = on(({ line }) => line === 'wages')
  const withheld = on(({ line }) => line === 'withheld')
  const exact = (sum: ReturnType<typeof sql>) => sql`coalesce(${sum}, 0)::numeric(30, 2)`
  const { rows } = await sql<Month>`
    with lines as (${lines})
    select month,
      ${exact(sql`sum(credit - debit) filter (where ${turnover})`)} as turnover,
      case when month is not null
        then ${exact(sql`sum(sum(credit - debit) filter (where ${turnover})) over (order by month)`)}
      end as "turnoverSoFar",
      ${exact(sql`sum(debit - credit) filter (where ${wages})`)} as wages,
      ${exact(sql`sum(credit) filter (where ${withheld})`)} as withheld,
      ${exact(sql`sum(debit) filter (where ${withheld})`)} as "paidOver",
      ${exact(sql`sum(credit - debit) filter (where ${counts('income')})`)} as income,
      ${exact(sql`sum(debit - credit) filter (where ${counts('expense')})`)} as expenses,
      ${exact(sql`sum(credit - debit) filter (where ${counts('income')} or ${counts('expense')})`)} as result
    from generate_series(1, 12) as month left join lines using (month)
    group by rollup (month)
    order by month nulls last`.execute(db)
  return rows
}

type Sums = {
  id: string
  /** Within the year; null without movement. */
  moved: string | null
  /** The same of every account with its line. */
  ofLine: string | null
  /** Up to the end of the year. */
  balance: string
  /** The part of the balance that no listed asset has. */
  rest: string
  /** The balances of all debts that count. */
  debts: string | null
}

/** The sums of each account that has a line, each on its own side: an income of 5 is 5 and not -5. */
async function sumsOf(lines: Lines, accounts: Counted[], listed: string[]) {
  const { rows } = await sql<Sums>`
    with lines as (${lines}),
    accounts as (
      select * from unnest(
        ${accounts.map(({ id }) => id)}::uuid[],
        ${accounts.map(({ line }) => line)}::text[],
        ${accounts.map(({ type }) => (type === 'income' || type === 'liability' ? -1 : 1))}::int[],
        ${accounts.map(({ type, line }) => type === 'liability' && line !== NOT_FOR_TAX)}::boolean[]
      ) as account (id, line, sign, is_debt)
    ),
    sums as (
      select id, line, is_debt,
        sum(sign * (debit - credit)) filter (where month is not null) as moved,
        sum(sign * (debit - credit)) as balance,
        coalesce(sum(sign * (debit - credit)) filter (
          where asset_id is null or asset_id <> all(${listed}::uuid[])
        ), 0.00) as rest
      from lines join accounts on id = account_id
      group by id, line, is_debt
    )
    select id, moved, balance, rest,
      sum(moved) over (partition by line) as "ofLine",
      sum(balance) filter (where is_debt) over () as debts
    from sums`.execute(db)
  return new Map(rows.map((row) => [row.id, row]))
}

/** Without a group last, as in the yearly list. The assets come by name already. */
const byGroup = ({ record }: NamedAsset, { record: other }: NamedAsset) =>
  Number(!record?.group) - Number(!other?.group) || (record?.group ?? '').localeCompare(other?.group ?? '')

/**
 * The assets that count at the end of the year, of those these books held then. One follows its account: a single line on
 * one left out leaves it out.
 */
async function assetsAt(taxpayer: string, year: string, accounts: Counted[]) {
  const day = `${year}-12-31`
  const leftOut = new Set(accounts.filter(({ line }) => line === NOT_FOR_TAX).map(({ id }) => id))
  const lines = Map.groupBy((await assetLines(taxpayer)) ?? [], ({ asset }) => asset)
  const isLeftOut = ({ type, date, account }: AssetLine) => type === 'asset' && date <= day && leftOut.has(account)
  const held = (await assetsOf(taxpayer)).filter((asset) => isHeldAt(asset, taxpayer, day))
  const counting = held.filter(({ id }) => !lines.get(id)?.some(isLeftOut))
  const rows = counting.sort(byGroup).flatMap((asset): AssetRow[] => {
    const standing = standingAt(lines.get(asset.id) ?? [], day)
    if (standing.is === 'owned') return [{ of: 'asset', ...asset, cost: standing.cost, amount: standing.cost }]
    if (standing.is === 'sold' && standing.year === year)
      return [{ of: 'asset', ...asset, cost: standing.cost, amount: '0.00', sold: year }]
    return []
  })
  return { counting: counting.map(({ id }) => id), rows }
}

/**
 * The accounts left out, each with its total and with who said so and when. The total of one in another currency is what
 * it holds on 31 December, from every line on it.
 */
async function leftOutOf(accounts: Counted[], sums: Map<string, Sums>, held: Map<string, Purchase[]>, zone: string) {
  const out = accounts.filter(({ line }) => line === NOT_FOR_TAX)
  const people = out.flatMap(({ tax_line_by }) => tax_line_by ?? [])
  const names = people.length
    ? await db.selectFrom('users').select(['id', 'display_name']).where('id', 'in', people).execute()
    : []
  const nameOf = new Map(names.map(({ id, display_name }) => [id, display_name]))
  return out.map((account) => {
    const sum = sums.get(account.id)
    const isOfYear = account.type === 'income' || account.type === 'expense'
    const purchases = held.get(account.id)
    return {
      ...named(account),
      by: nameOf.get(account.tax_line_by!)!,
      on: today(zone, account.tax_line_at!),
      total: purchases
        ? sumOf(purchases.map(({ value }) => value))
        : ((isOfYear ? sum?.moved : sum?.balance) ?? '0.00'),
    }
  })
}

/**
 * The figures of a person's tax reports for a year, from the entries the signed-in user may see: `file` for the
 * spreadsheet, `left` for the accounts that do not count, which are in no figure of the file, and `accounts` for the
 * page alone: each account with its line, its sum of the year or null without movement, and whether it still has a
 * balance. Null for a user who may not have them, and while there is nothing to make them from. What is still held of
 * foreign money comes from every line on its account, as the page of the account shows it, also from entries the user may
 * not open: that is also the total of an account in another currency that is left out, what it holds on 31 December.
 */
export async function figures(taxpayer: string, year: string) {
  if (!(await maySeeTax(taxpayer))) return null
  const books = await booksOf(taxpayer)
  const taxLines = books && linesOf(books.country)
  if (!books?.currency || !taxLines) return null

  const accounts = (await viewableAccounts(taxpayer))
    .filter(({ type }) => type !== 'equity')
    .map((account): Counted => ({ ...account, line: lineOf(taxLines, account) }))
  const lines = await linesUpTo(taxpayer, year)
  const assets = await assetsAt(taxpayer, year, accounts)
  const sums = await sumsOf(lines, accounts, assets.counting)

  const movedOf = ({ id }: Counted) => sums.get(id)?.moved ?? null
  const inYear = (some: Counted[]) =>
    some.flatMap((account) => {
      const amount = movedOf(account)
      return amount === null ? [] : [{ ...named(account), amount }]
    })
  const costs = taxLines
    .filter(({ key }) => key !== 'withheld' && key !== NOT_FOR_TAX)
    .flatMap(({ key, form }) => {
      const rows = inYear(accounts.filter(({ line }) => line === key))
      return rows.length ? [{ line: key, form, rows, total: sums.get(rows[0].id)!.ofLine! }] : []
    })
  const isUnassigned = ({ type, line }: Counted) => line === null && (type === 'income' || type === 'expense')
  const unassigned = accounts.filter(isUnassigned)
  const counting = accounts.filter(({ line }) => line !== NOT_FOR_TAX)
  const standing = (some: Counted[], which: 'balance' | 'rest') =>
    some.flatMap((account) => {
      const amount = sums.get(account.id)?.[which] ?? '0.00'
      return amount === '0.00' ? [] : [{ account: named(account), amount }]
    })
  const asRows = (of: 'cash' | 'rest', some: ReturnType<typeof standing>): AssetRow[] =>
    some.map(({ account, amount }) => ({ of, account, cost: amount, amount }))
  const onAssets = counting.filter(({ type }) => type === 'asset')
  /** What each account in another currency holds at the end of the year. */
  const held = new Map<string, Purchase[]>()
  for (const account of accounts.filter(({ currency }) => currency))
    held.set(account.id, (await heldOn(account, `${year}-12-31`)) ?? [])
  const cash = onAssets
    .filter(({ is_cash }) => is_cash)
    .flatMap((account): AssetRow[] => {
      const purchases = held.get(account.id)
      return purchases
        ? purchases.map(({ value, ...purchase }) => ({
            of: 'cash',
            account: named(account),
            cost: value,
            amount: value,
            purchase: { ...purchase, currency: account.currency! },
          }))
        : asRows('cash', standing([account], 'balance'))
    })
  /**
   * Whether an account of assets or debts still has a balance at the end of the year, or for one in another currency
   * whether it still holds foreign money.
   */
  const stands = ({ id, type }: Counted) =>
    held.has(id)
      ? held.get(id)!.length > 0
      : (type === 'asset' || type === 'liability') && (sums.get(id)?.balance ?? '0.00') !== '0.00'
  const rows = [
    ...cash,
    ...assets.rows,
    ...asRows(
      'rest',
      standing(
        onAssets.filter(({ is_cash }) => !is_cash),
        'rest'
      )
    ),
  ]
  const debts = standing(
    counting.filter(({ type }) => type === 'liability'),
    'balance'
  )

  return {
    file: {
      months: await monthsOf(lines, accounts),
      costs,
      unassigned: {
        /** An archived account without movement is not waited for. */
        count: unassigned.filter((account) => !account.archived_at || movedOf(account) !== null).length,
        rows: inYear(unassigned),
      },
      assets: { rows, total: sumOf(rows.map(({ amount }) => amount)) },
      debts: { rows: debts, total: debts.length ? sums.get(debts[0].account.id)!.debts! : '0.00' },
      hidden: await hiddenCount({ taxpayer, to: `${year}-12-31` }),
    },
    left: await leftOutOf(accounts, sums, held, books.zone),
    accounts: accounts.map((account) => ({
      account,
      line: account.line,
      isUnassigned: isUnassigned(account),
      moved: movedOf(account),
      stands: stands(account),
    })),
  }
}

export type Figures = NonNullable<Awaited<ReturnType<typeof figures>>>

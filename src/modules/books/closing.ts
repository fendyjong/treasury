import type { DB } from '@/db/types'
import { assetsIn, passAsset } from '@/modules/assets/assets'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { storeEntry, type Line } from './entries'
import { lockBooks, refused, type Answer } from './ledger'
import { sumOf, toHundredths } from './money'
import { checkMoves, movesOf, replay, type Purchase } from './purchases'
import { minus } from './reports'
import { isDay, settingsOf, today } from './today'
import { accountsOf, currentEntries, type Account, type Reader } from './visible'

// Nothing here asks for a permission: the caller asks for every one before its transaction begins, because the check
// uses a connection of its own. For the same reason everything is read through the connection that is given.

const ZERO = BigInt(0)
const isZero = (amount: string) => toHundredths(amount) === ZERO

const booksIn = (on: Reader, taxpayer: string) =>
  on
    .selectFrom('books_ledgers')
    .innerJoin('taxpayers', 'taxpayers.id', 'books_ledgers.taxpayer_id')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .select(['taxpayers.name', 'country', 'currency', 'closed_on'])
    .where('books_ledgers.taxpayer_id', '=', taxpayer)
    .executeTakeFirst()

/** Whether the day is a 31 December that is over in the country. */
const isYearOver = (day: string, country: string) =>
  isDay(day) && day.endsWith('-12-31') && day < today(settingsOf(country).zone)

/** The 1 January after a 31 December. */
const dayAfter = (day: string) => `${String(Number(day.slice(0, 4)) + 1).padStart(4, '0')}-01-01`

/** What open books hold at the end of a day that `isYearOver` has let through, or why they cannot close on it. */
async function holdingsOf(on: Reader, taxpayer: string, day: string) {
  const later = await currentEntries(taxpayer, on)
    .select('e.id')
    .where('v.cancelled', '=', false)
    .where('v.entry_date', '>', sql<Date>`${day}::date`)
    .limit(1)
    .executeTakeFirst()
  const own = (await assetsIn(on, taxpayer)).filter(({ isIn }) => isIn)
  // `passAsset` would refuse such an asset.
  const cameLater = own.some(({ lastPass }) => lastPass !== null && lastPass > dayAfter(day))
  if (later || cameLater) return refused('closing.later')

  const sums = await currentEntries(taxpayer, on)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .select(['l.account_id', 'l.asset_id', sql<string>`sum(l.debit - l.credit)`.as('amount')])
    .where('v.cancelled', '=', false)
    .where('v.entry_date', '<=', sql<Date>`${day}::date`)
    .groupBy(['l.account_id', 'l.asset_id'])
    .orderBy('l.asset_id')
    .execute()
  const accounts = await accountsOf(taxpayer, on)
  /** What each account in another currency holds. */
  const purchases = new Map<string, Purchase[]>()
  for (const currency of new Set(accounts.flatMap(({ currency }) => currency ?? [])))
    for (const [id, held] of replay(await movesOf(on, taxpayer, currency, day)).held) purchases.set(id, held)
  const ofAccount = Map.groupBy(sums, ({ account_id }) => account_id)
  const isOfResult = ({ type }: Account) => type === 'income' || type === 'expense'
  const sumsOn = (some: Account[]) =>
    some.flatMap((account) =>
      (ofAccount.get(account.id) ?? []).map(({ asset_id, amount }) => {
        const held = account.currency ? (purchases.get(account.id) ?? []) : null
        return {
          account,
          asset: asset_id,
          amount,
          // An account in another currency has one sum, because a cash account names no asset.
          ...(held && { purchases: held, foreign: sumOf(held.map((purchase) => purchase.amount)) }),
        }
      })
    )
  const lines = sumsOn(accounts.filter((account) => !isOfResult(account))).filter(({ amount }) => !isZero(amount))
  const result = minus('0', sumOf(sumsOn(accounts.filter(isOfResult)).map(({ amount }) => amount)))

  if (lines.some(({ account }) => account.private)) return refused('closing.private')
  if (!isZero(result) && !accounts.some(({ type }) => type === 'equity')) return refused('closing.equity')
  return {
    ok: true as const,
    /**
     * By code: each balance of an account and an asset named on it, or none; debit less credit. For an account in another
     * currency also the purchases it holds, the oldest first, and their amounts together.
     */
    lines,
    /** Income less expenses since the beginning. */
    result,
    /** The assets that are in these books now. */
    assets: own.map(({ id }) => id),
  }
}

/**
 * What the books of a taxpayer hold at the end of a day, hidden entries included, or why they cannot close on it. It
 * asks for no permission: the caller has asked.
 */
export async function toCarry(on: Reader, taxpayer: string, day: string) {
  const books = await booksIn(on, taxpayer)
  if (!books) return refused('notOpened')
  if (books.closed_on) return refused('closed')
  if (!isYearOver(day, books.country)) return refused('closing.day')
  return holdingsOf(on, taxpayer, day)
}

type Kind = Pick<Account, 'type' | 'is_cash' | 'currency'>

/** What the result of all years asks of the account that takes it. */
export const resultKind: Kind = { type: 'equity', is_cash: false, currency: null }

/** Whether an account of the new books can take over one of this kind. */
export const takes = (account: Account | undefined, { type, is_cash, currency }: Kind): account is Account =>
  account !== undefined &&
  !account.archived_at &&
  !account.private &&
  account.type === type &&
  account.is_cash === is_cash &&
  account.currency === currency

/** A line of an amount that is a debit, or a credit when it is below zero. */
const lineOf = (
  account_id: string,
  amount: string,
  more: Partial<Omit<Line, 'account_id' | 'debit' | 'credit'>> = {}
): Line => ({
  account_id,
  debit: amount.startsWith('-') ? '0.00' : amount,
  credit: amount.startsWith('-') ? amount.slice(1) : '0.00',
  memo: null,
  asset_id: null,
  foreign_amount: null,
  rate: null,
  bought_on: null,
  ...more,
})

export type Closing = {
  from: string
  to: string
  /** The last day of the books `from`. */
  day: string
  /** The account of the new books that takes over each account of the old ones, by id. */
  accounts: ReadonlyMap<string, string>
  /** The account of the equity that takes the result so far, or null when there is none to take. */
  result: string | null
  /** The user the entries are stored under. */
  by: string
  /** The screen text `books`, which the caller gets before its transaction begins. */
  t: (key: 'carriedOut' | 'carriedIn', values?: { name: string }) => string
}

/**
 * Closes the books `from` and carries what they hold, their assets too, into the books `to`. A refusal comes before
 * anything is written; anything else that goes wrong is thrown, and the caller's transaction takes all of it back. It
 * asks for no permission: the caller has asked, and holds no `for update` lock on a taxpayer.
 */
export async function carryOver(trx: Transaction<DB>, closing: Closing): Promise<Answer> {
  const { from, to, day, by, t } = closing
  if (from === to) return refused('denied')
  // Always in the same order, so that two closings never wait for each other.
  for (const taxpayer of [from, to].sort()) await lockBooks(trx, taxpayer)
  const [old, next] = [await booksIn(trx, from), await booksIn(trx, to)]
  if (!old || !next) return refused('notOpened')
  if (old.closed_on || next.closed_on) return refused('closed')
  if (!isYearOver(day, old.country)) return refused('closing.day')
  if (old.currency !== next.currency) return refused('closing.currency')
  const held = await holdingsOf(trx, from, day)
  if (!held.ok) return held

  const theirs = new Map((await accountsOf(to, trx)).map((account) => [account.id, account]))
  /** The account picked, when it can take over one of this kind. */
  const taking = (picked: string | null | undefined, old: Kind) => {
    const account = theirs.get(picked ?? '')
    return takes(account, old) ? account.id : null
  }
  const taken = held.lines.flatMap((line) => {
    const into = taking(closing.accounts.get(line.account.id), line.account)
    return into ? [{ ...line, into }] : []
  })
  if (taken.length < held.lines.length) return refused('closing.picked')
  const hasResult = !isZero(held.result)
  const forResult = hasResult ? taking(closing.result, resultKind) : null
  if (hasResult && !forResult) return refused('closing.picked')

  const on = dayAfter(day)
  if (taken.length > 0) {
    const known = new Set([...held.assets, ...(await assetsIn(trx, to)).map(({ id }) => id)])
    const carriedIn = [
      ...taken.flatMap(({ account: { code, name }, into, amount, asset, purchases }) => {
        const memo = `${code} ${name}`
        if (!purchases) return [lineOf(into, amount, { asset_id: asset && known.has(asset) ? asset : null, memo })]
        // Each purchase keeps its own day, rate and value. One that is worth nothing has no line.
        return purchases
          .filter(({ value }) => !isZero(value))
          .map(({ day, amount, rate, value }) =>
            lineOf(into, value, { memo, foreign_amount: amount, rate, bought_on: day })
          )
      }),
      ...(forResult ? [lineOf(forResult, minus('0', held.result))] : []),
    ]
    // The entry only adds money, so whatever is refused is about another entry of the new books.
    if (await checkMoves(trx, to, { date: on, lines: carriedIn, viewable: new Set() }))
      return refused('closing.purchases')

    const equity = (await accountsOf(from, trx)).find(({ type }) => type === 'equity')
    await storeEntry(trx, {
      taxpayer: from,
      by,
      date: on,
      description: t('carriedOut'),
      carried: true,
      lines: [
        ...taken.map(({ account, amount, asset, foreign }) =>
          lineOf(account.id, minus('0', amount), { asset_id: asset, foreign_amount: foreign ?? null })
        ),
        // A profit stands on the credit side, so it is taken out as a debit.
        ...(hasResult ? [lineOf(equity!.id, held.result)] : []),
      ],
    })
    await storeEntry(trx, {
      taxpayer: to,
      by,
      date: on,
      description: t('carriedIn', { name: old.name }),
      carried: true,
      lines: carriedIn,
    })
  }
  for (const id of held.assets) await passAsset(trx, id, { from, to, on, by })
  await trx
    .updateTable('books_ledgers')
    .set({ closed_on: day, carried_into: to })
    .where('taxpayer_id', '=', from)
    .execute()
  return { ok: true }
}

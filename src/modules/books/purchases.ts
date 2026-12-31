import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import { sql } from 'kysely'
import 'server-only'
import { refused } from './ledger'
import { fromHundredths, toHundredths, valueAt, type What } from './money'
import {
  accountsOf,
  currentEntries,
  isVisible,
  resourceOf,
  viewableAccounts,
  type Account,
  type Reader,
} from './visible'

const ZERO = BigInt(0)

/** A line on such an account. `amount` is in its currency; `value`, in that of the books, counts for a purchase alone. */
export type Move = {
  account: string
  what: What
  amount: string
  value: string
  rate: string | null
  day: string | null
}
/** An entry with its lines on accounts of one currency. One that is saved for the first time has no number yet. */
export type Moves = { entry: string; number: number | null; date: string; lines: Move[] }
/** A part of a purchase that is still there: the day and the rate it was bought at, its amount and its value. */
export type Purchase = { day: string; amount: string; rate: string; value: string }
/** What a line took: its value, and the parts of purchases it is made of. */
export type Taken = { value: string; parts: Omit<Purchase, 'value'>[] }

/** A part while it is counted, in hundredths. */
type Part = { day: string; rate: string; amount: bigint; value: bigint }

/** By date and, on one day, by number; one that has none yet comes last. */
export const inOrder = (one: Moves, other: Moves) =>
  one.date === other.date ? (one.number ?? Infinity) - (other.number ?? Infinity) : one.date < other.date ? -1 : 1

/** Puts a part behind those of its day and of earlier ones, so that the oldest always stands first. */
function join(parts: Part[], part: Part) {
  const later = parts.findIndex(({ day }) => day > part.day)
  parts.splice(later < 0 ? parts.length : later, 0, part)
}

/** Takes an amount from the front of the parts, or all there is, and gives what it took. */
function take(parts: Part[], amount: bigint) {
  const taken: Part[] = []
  let left = amount
  while (left > ZERO && parts.length > 0) {
    const first = parts[0]
    if (first.amount <= left) {
      taken.push(first)
      parts.shift()
      left -= first.amount
      continue
    }
    const rest = first.amount - left
    const worth = toHundredths(valueAt(fromHundredths(rest), first.rate) ?? '0')
    // Never more than the purchase was, or the part that is taken would be worth less than nothing.
    const kept = worth < first.value ? worth : first.value
    taken.push({ ...first, amount: left, value: first.value - kept })
    parts[0] = { ...first, amount: rest, value: kept }
    left = ZERO
  }
  return { taken, isWhole: left === ZERO }
}

/**
 * Follows foreign money of one currency through the entries that touch it, by date and number. What is bought joins its
 * account; what goes out is taken from the oldest purchases there; what is moved in is taken from what went out in the
 * same entry and keeps its days and rates. For each entry it gives what each of its lines took: undefined for a purchase,
 * and null when there was not that much or when it is worth nothing; the counting goes on with what there was. `held` is
 * what each account holds at the end, the oldest first.
 */
export function replay(entries: Moves[]) {
  const accounts = new Map<string, Part[]>()
  const on = (account: string) => {
    const parts = accounts.get(account) ?? []
    accounts.set(account, parts)
    return parts
  }
  const taken = new Map<string, (Taken | null | undefined)[]>()
  for (const { entry, date, lines } of entries.toSorted(inOrder)) {
    for (const { account, what, amount, value, rate, day } of lines)
      if (what === 'bought')
        join(on(account), { day: day ?? date, rate: rate!, amount: toHundredths(amount), value: toHundredths(value) })

    const answers: (Taken | null | undefined)[] = lines.map(() => undefined)
    const moving: Part[] = []
    for (const step of ['out', 'moved'] as const)
      for (const [index, { account, what, amount }] of lines.entries()) {
        if (what !== step) continue
        const from = step === 'out' ? on(account) : moving
        const { taken: parts, isWhole } = take(from, toHundredths(amount))
        for (const part of parts) join(step === 'out' ? moving : on(account), part)
        const value = parts.reduce((sum, part) => sum + part.value, ZERO)
        answers[index] =
          isWhole && value > ZERO
            ? {
                value: fromHundredths(value),
                parts: parts.map(({ day, rate, amount }) => ({ day, rate, amount: fromHundredths(amount) })),
              }
            : null
      }
    taken.set(entry, answers)
  }
  const held = new Map(
    [...accounts].map(([account, parts]): [string, Purchase[]] => [
      account,
      parts.map(({ day, rate, amount, value }) => ({
        day,
        amount: fromHundredths(amount),
        rate,
        value: fromHundredths(value),
      })),
    ])
  )
  return { taken, held }
}

/** A line as it is stored, or about to be. */
type MoveLine = {
  account_id: string
  debit: string
  credit: string
  foreign_amount: string | null
  rate: string | null
  bought_on: string | null
}

/** What a stored line on an account in another currency does. */
export const whatOf = ({ debit, rate }: Pick<MoveLine, 'debit' | 'rate'>): What =>
  rate !== null ? 'bought' : debit !== '0.00' ? 'moved' : 'out'

const moveOf = (line: MoveLine): Move => {
  const { account_id: account, debit, credit, foreign_amount, rate, bought_on: day } = line
  return { account, what: whatOf(line), amount: foreign_amount!, value: debit !== '0.00' ? debit : credit, rate, day }
}

/** The entries that count, up to a day, with their lines on accounts of one currency. It asks for no permission. */
export async function movesOf(on: Reader, taxpayer: string, currency: string, to?: string): Promise<Moves[]> {
  let lines = currentEntries(taxpayer, on)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .select(['e.id', 'e.number', 'l.account_id', 'l.debit', 'l.credit', 'l.foreign_amount'])
    .select([sql<string>`v.entry_date::text`.as('date'), sql<string | null>`l.bought_on::text`.as('bought_on')])
    .select(sql<string | null>`trim_scale(l.rate)::text`.as('rate'))
    .where('v.cancelled', '=', false)
    .where('a.currency', '=', currency)
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  const rows = await lines.orderBy('e.number').orderBy('l.position').execute()
  return [...Map.groupBy(rows, ({ id }) => id)].map(([entry, its]) => ({
    entry,
    number: its[0].number,
    date: its[0].date,
    lines: its.map(moveOf),
  }))
}

/**
 * What an account in another currency holds at the end of a day, or now, the oldest first; null for one in the currency
 * of the books and for a user who may not see it.
 */
export async function heldOn(account: Account, to?: string): Promise<Purchase[] | null> {
  if (!account.currency || !(await can('books.account.view', resourceOf(account)))) return null
  const moves = await movesOf(db, account.taxpayer_id, account.currency, to)
  return replay(moves).held.get(account.id) ?? []
}

/**
 * The foreign amount on each account in another currency at the end of a day, by the account's id, from the entries the
 * signed-in user may see, as the balances of the reports are. One without such an entry is not in it.
 */
export async function foreignBalances(taxpayer: string, to: string) {
  const accounts = await viewableAccounts(taxpayer)
  const sums = await currentEntries(taxpayer)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .select('l.account_id')
    .select(sql<string>`sum(case when l.debit > 0 then l.foreign_amount else -l.foreign_amount end)`.as('amount'))
    .where('v.cancelled', '=', false)
    .where('l.foreign_amount', 'is not', null)
    .where('v.entry_date', '<=', sql<Date>`${to}::date`)
    .where(isVisible(accounts))
    .groupBy('l.account_id')
    .execute()
  return new Map(sums.map(({ account_id, amount }) => [account_id, amount]))
}

/** Stands for the id of an entry that has none yet. */
const NEW = 'new'

/** An entry as it is about to be stored. `moves` has one for each of its lines, null for a line of no foreign money. */
type Planned = { entry?: string; date: string; moves: (Move | null)[] | null }

/**
 * For each currency that an entry touches, before or after: every entry that counts as it is stored now, and the same with
 * the entry as it is about to be, or without it when it has no moves. It keeps the number it has, also when it was
 * cancelled and comes back.
 */
async function bothWays(on: Reader, taxpayer: string, { entry, date, moves }: Planned) {
  const currencies = new Map((await accountsOf(taxpayer, on)).map(({ id, currency }) => [id, currency]))
  const stored = entry
    ? await currentEntries(taxpayer, on)
        .innerJoin('books_lines as l', 'l.version_id', 'v.id')
        .select(['e.number', 'l.account_id'])
        .where('e.id', '=', entry)
        .execute()
    : []
  const planned = (moves ?? []).filter((move) => move !== null)
  const touched = new Set([...stored.map((line) => line.account_id), ...planned.map((move) => move.account)])
  const ways = []
  for (const currency of new Set([...touched].flatMap((id) => currencies.get(id) ?? []))) {
    const now = await movesOf(on, taxpayer, currency)
    const lines = planned.filter(({ account }) => currencies.get(account) === currency)
    const own = { entry: entry ?? NEW, number: stored[0]?.number ?? null, date, lines }
    ways.push({ now, own, after: [...now.filter((one) => one.entry !== entry), ...(lines.length > 0 ? [own] : [])] })
  }
  return ways
}

/** The value of each move that is moved in or goes out, null for any other; null as a whole when there is not that much. */
export async function valuesOf(on: Reader, taxpayer: string, planned: Planned & { moves: (Move | null)[] }) {
  const values = new Map<Move, string>()
  for (const { own, after } of await bothWays(on, taxpayer, planned))
    for (const [index, taken] of (replay(after).taken.get(own.entry) ?? []).entries()) {
      if (taken === null) return null
      if (taken) values.set(own.lines[index], taken.value)
    }
  return planned.moves.map((move) => (move && values.get(move)) ?? null)
}

/**
 * Why an entry may not be stored as it is about to be, or not be cancelled, which `lines` as null stands for; null when it
 * may. Whoever stores lines on an account in another currency calls it under the lock and before writing. For the entry
 * itself: there is not that much, or a value is not the one that was sent. For any other: the parts or the values it took
 * would change, and then the last such entry is named, by its number when a line that changes is on an account in
 * `viewable`.
 */
export async function checkMoves(
  trx: Reader,
  taxpayer: string,
  planned: { entry?: string; date: string; lines: MoveLine[] | null; viewable: ReadonlySet<string> }
) {
  const { entry, date, lines, viewable } = planned
  const moves = lines && lines.map((line) => (line.foreign_amount === null ? null : moveOf(line)))
  let isShort = false
  let isOther = false
  let last: (Moves & { isSeen: boolean }) | undefined
  for (const { now, own, after } of await bothWays(trx, taxpayer, { entry, date, moves })) {
    const [before, then] = [replay(now).taken, replay(after).taken]
    let isShortBefore = false
    for (const [id, taken] of then) {
      if (id === own.entry) {
        // When an earlier entry is short, that one is the reason.
        if (isShortBefore) continue
        isShort ||= taken.includes(null)
        isOther ||= taken.some((one, index) => one && one.value !== own.lines[index].value)
        continue
      }
      if (taken.includes(null)) isShortBefore = true
      const other = now.find((one) => one.entry === id)!
      const wasTaken = before.get(id)!
      const changed = other.lines.filter(
        (_, index) => taken[index] === null || JSON.stringify(taken[index]) !== JSON.stringify(wasTaken[index])
      )
      if (changed.length === 0) continue
      const isSeen = changed.some(({ account }) => viewable.has(account))
      if (last?.entry === id) last.isSeen ||= isSeen
      else if (!last || inOrder(other, last) > 0) last = { ...other, isSeen }
    }
  }
  if (isShort) return refused('entry.foreignShort')
  if (isOther) return refused('entry.foreignValue')
  if (!last) return null
  return last.isSeen
    ? refused('entry.foreignUsed', { number: String(last.number) })
    : refused('entry.foreignUsedHidden')
}

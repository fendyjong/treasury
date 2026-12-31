import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { filterAllowed, requireUser } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { decidersOf } from '@/modules/access/households'
import { logFailure } from '@/modules/access/requests'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { carryOver, resultKind, takes, toCarry } from './closing'
import { booksOf, bookTexts, lockBooks, refused } from './ledger'
import type { Purchase } from './purchases'
import { accountsOf, type Account } from './visible'

// Combining asks for agreements and not for a permission: who may agree is what `decidersOf` says at that moment. The
// signed-in user, the permissions and the texts are fetched before a transaction begins, because the check uses a
// connection of its own.

type Refusal = ReturnType<typeof refused>

const NOTHING = '0.00'

const shownOf = ({ code, name, type, is_cash, flow, tax_line, currency }: Account) => ({
  code,
  name,
  type,
  is_cash,
  flow,
  tax_line,
  currency,
})
/** What the pages show of an account. */
export type AccountShown = ReturnType<typeof shownOf>

type Holdings = Extract<Awaited<ReturnType<typeof toCarry>>, { ok: true }>
type Held = {
  lines: { account: string; asset: string | null; amount: string; purchases?: Purchase[] }[]
  result: string
  assets: string[]
}

/** What the old books hold, as one text that is the same as long as they hold the same. */
function heldIn({ lines, result, assets }: Holdings): string {
  const keyOf = ({ account, asset }: Held['lines'][number]) => `${account} ${asset ?? ''}`
  const held: Held = {
    lines: lines
      .map(({ account, asset, amount, purchases }) => ({
        account: account.id,
        asset,
        amount,
        ...(purchases && {
          purchases: purchases.map(({ day, amount, rate, value }) => ({ day, amount, rate, value })),
        }),
      }))
      .sort((one, other) => (keyOf(one) < keyOf(other) ? -1 : 1)),
    result,
    assets: [...assets].sort(),
  }
  return JSON.stringify(held)
}

/** Locks both books, always in the same order, as `carryOver` does. */
async function lockBoth(trx: Transaction<DB>, one: string, other: string) {
  for (const taxpayer of [one, other].sort()) await lockBooks(trx, taxpayer)
}

/** Runs a step, all of it or nothing. `what` names it in the server's log. */
async function inOneGo<T>(what: string, run: (trx: Transaction<DB>) => Promise<T>): Promise<T | Refusal> {
  try {
    return await db.transaction().execute(run)
  } catch (error) {
    logFailure(what, error)
    return refused('combine.failed')
  }
}

/** The books that can be combined into these, by name: none for anybody but the keeper of these. */
export async function combinable(to: string): Promise<{ id: string; name: string }[]> {
  const user = await requireUser()
  const books = await booksOf(to)
  if (!books?.currency || books.closed || books.keeperId !== user.id || books.kind !== 'person') return []
  const others = await db
    .selectFrom('taxpayers')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .select(['taxpayers.id', 'taxpayers.name'])
    .where('household_id', '=', books.householdId)
    .where('kind', '=', 'person')
    .where('currency', '=', books.currency)
    .where('closed_on', 'is', null)
    .where('taxpayers.id', '!=', to)
    .orderBy('taxpayers.name')
    .orderBy('taxpayers.id')
    .execute()
  const resourceOf = ({ id }: { id: string }) => ({ taxpayer: id })
  return filterAllowed('books.account.view', await filterAllowed('books.report.view', others, resourceOf), resourceOf)
}

/**
 * The accounts of the old books that need a pick, each with those that can take it over; `equity` are those for the
 * result, or null when there is none. It names no amount, because the keeper of the old books has not agreed yet.
 */
export async function toPick(to: string, from: string, year: string) {
  if (!(await combinable(to)).some(({ id }) => id === from)) return refused('denied')
  const holds = await toCarry(db, from, `${year}-12-31`)
  if (!holds.ok) return holds
  const theirs = await accountsOf(to)
  const optionsFor = (old: Parameters<typeof takes>[1]) =>
    theirs.filter((account) => takes(account, old)).map((account) => ({ id: account.id, ...shownOf(account) }))
  // An account that names several assets has several lines.
  const accounts = new Map(holds.lines.map(({ account }) => [account.id, account]))
  return {
    ok: true as const,
    accounts: [...accounts.values()].map((account) => ({
      id: account.id,
      ...shownOf(account),
      options: optionsFor(account),
    })),
    equity: holds.result === NOTHING ? null : optionsFor(resultKind),
  }
}

type Picks = {
  to: string
  from: string
  /** The last year of the old books. */
  year: string
  /** The account of the new books picked for each account of the old ones, by id, as the browser sent them. */
  accounts: ReadonlyMap<string, string>
  result: string | null
}

/**
 * Stores a proposal, in the place of one that is open for the same old books. The whole closing is run first and taken
 * back, so that what it would refuse at the end is refused now.
 */
export async function proposeCombining({ to, from, year, accounts, result }: Picks) {
  const user = await requireUser()
  if (!(await combinable(to)).some(({ id }) => id === from)) return refused('denied')
  const t = await bookTexts()
  const day = `${year}-12-31`

  return inOneGo('proposing to combine books', async (trx) => {
    // Before the savepoint: going back to it gives up every lock taken after it.
    await lockBoth(trx, from, to)
    const people = await decidersOf(trx, from, to)
    if (people?.staying?.id !== user.id) return refused('denied')
    const holds = await toCarry(trx, from, day)
    if (!holds.ok) return holds
    const needed = holds.lines.flatMap(({ account: { id } }) => {
      const into = accounts.get(id)
      return into === undefined ? [] : [[id, into] as const]
    })
    const into = { accounts: new Map(needed), result: holds.result === NOTHING ? null : result }

    await sql`savepoint trial`.execute(trx)
    const trial = await carryOver(trx, { from, to, day, by: user.id, t, ...into })
    await sql`rollback to savepoint trial`.execute(trx)
    if (!trial.ok) return trial

    await trx
      .updateTable('books_combinings')
      .set({ ended_as: 'replaced', ended_at: sql`now()`, ended_by: user.id })
      .where('from_taxpayer_id', '=', from)
      .where('ended_as', 'is', null)
      .execute()
    const { id } = await trx
      .insertInto('books_combinings')
      .values({
        from_taxpayer_id: from,
        to_taxpayer_id: to,
        day,
        accounts: JSON.stringify(Object.fromEntries(into.accounts)),
        result_account_id: into.result,
        held: heldIn(holds),
        proposed_by: user.id,
      })
      .returning('id')
      .executeTakeFirstOrThrow()
    await writeEvent(trx, { kind: 'combining_proposed', actor: user.id, detail: { from, to, day, combining: id } })
    return { ok: true as const, id }
  })
}

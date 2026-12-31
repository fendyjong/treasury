import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { filterAllowed, requireUser } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { decidersOf, type Deciders } from '@/modules/access/households'
import { logFailure } from '@/modules/access/requests'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { carryOver, resultKind, takes, toCarry } from './closing'
import { booksOf, bookTexts, lockBooks, refused, type Answer } from './ledger'
import { sumOf } from './money'
import type { Purchase } from './purchases'
import { minus } from './reports'
import { settingsOf, today } from './today'
import { accountsOf, isId, type Account, type Reader } from './visible'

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

/** Whose agreement comes first: they see the amounts before anybody else does. */
const firstOf = ({ closing, admins }: Deciders) => (closing ? [closing] : admins)

const isAmong = (people: ({ id: string } | null)[], user: string) => people.some((person) => person?.id === user)

const isDecider = ({ closing, staying, admins }: Deciders, user: string) => isAmong([closing, staying, ...admins], user)

/** For a keeper who is switched off the agreement of the admin stands. */
const isComplete = ({ closing, staying, admins }: Deciders, agreed: string[]) =>
  [closing, staying].every((keeper) => !keeper || agreed.includes(keeper.id)) &&
  admins.some(({ id }) => agreed.includes(id))

/** Whether one of those who go first is the user or has agreed. */
const isPastFirst = (people: Deciders, agreed: string[], user: string) =>
  [user, ...agreed].some((one) => isAmong(firstOf(people), one))

const stored = (on: Reader, id: string) =>
  on
    .selectFrom('books_combinings')
    .select(['id', 'from_taxpayer_id as from', 'to_taxpayer_id as to', 'result_account_id as result', 'held'])
    .select(['proposed_by as proposer', 'agreed_by as agreed', 'ended_at as endedAt', 'ended_by as endedBy'])
    .select(sql<'done' | 'refused' | 'replaced' | null>`ended_as`.as('endedAs'))
    .select(sql<Record<string, string>>`accounts`.as('accounts'))
    .select(sql<string>`day::text`.as('day'))
    .where('id', '=', id)

/** The proposal with both books and its own row locked, and who decides now; null when there is none. */
async function locked(trx: Transaction<DB>, id: string) {
  const found = await stored(trx, id).executeTakeFirst()
  if (!found) return null
  await lockBoth(trx, found.from, found.to)
  const one = await stored(trx, id).forNoKeyUpdate().executeTakeFirstOrThrow()
  return { one, people: await decidersOf(trx, one.from, one.to) }
}

/** The signed-in user agrees, in every role they have. The last agreement that is needed closes the books. */
export async function agreeToCombining(id: string): Promise<Answer> {
  const user = await requireUser()
  if (!isId(id)) return refused('denied')
  const t = await bookTexts()

  return inOneGo<Answer>(`agreeing to the proposal ${id}`, async (trx) => {
    const found = await locked(trx, id)
    if (!found?.people || !isDecider(found.people, user.id)) return refused('denied')
    const { one, people } = found
    const { from, to, day } = one
    if (one.endedAs) return refused('combine.over')
    if (!isPastFirst(people, one.agreed, user.id)) return refused('combine.first')
    const holds = await toCarry(trx, from, day)
    if (!holds.ok || heldIn(holds) !== one.held) return refused('combine.changed')

    const isNew = !one.agreed.includes(user.id)
    const agreed_by = isNew ? [...one.agreed, user.id] : one.agreed
    const isDone = isComplete(people, agreed_by)
    if (isDone) {
      // Before the agreement is stored, so that a refusal leaves nothing of it.
      const accounts = new Map(Object.entries(one.accounts))
      const closing = await carryOver(trx, { from, to, day, accounts, result: one.result, by: user.id, t })
      if (!closing.ok) return closing
    }
    await trx
      .updateTable('books_combinings')
      .set({ agreed_by, ...(isDone && { ended_as: 'done', ended_at: sql`now()`, ended_by: user.id }) })
      .where('id', '=', id)
      .execute()
    const event = { actor: user.id, detail: { from, to, day, combining: id } }
    if (isNew) await writeEvent(trx, { kind: 'combining_agreed', ...event })
    if (isDone) await writeEvent(trx, { kind: 'books_combined', ...event })
    return { ok: true }
  })
}

/** Ends an open proposal, for whoever decides about it or made it. */
export async function endCombining(id: string): Promise<Answer> {
  const user = await requireUser()
  if (!isId(id)) return refused('denied')

  return inOneGo<Answer>(`ending the proposal ${id}`, async (trx) => {
    const found = await locked(trx, id)
    if (!found) return refused('denied')
    const { one, people } = found
    if (one.proposer !== user.id && !(people && isDecider(people, user.id))) return refused('denied')
    if (one.endedAs) return refused('combine.over')
    await trx
      .updateTable('books_combinings')
      .set({ ended_as: 'refused', ended_at: sql`now()`, ended_by: user.id })
      .where('id', '=', id)
      .execute()
    const { from, to, day } = one
    await writeEvent(trx, { kind: 'combining_ended', actor: user.id, detail: { from, to, day, combining: id } })
    return { ok: true }
  })
}

type Stored = NonNullable<Awaited<ReturnType<ReturnType<typeof stored>['executeTakeFirst']>>>

const booksNamed = (taxpayer: string) =>
  db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .select(['taxpayers.name', 'country', 'currency', 'closed_on'])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()

/** What a decider sees of the books. The amounts are left out until one who goes first has agreed. */
async function detailsOf(one: Stored, people: Deciders, user: string) {
  const { closing, staying, admins } = people
  const [from, to] = [await booksNamed(one.from), await booksNamed(one.to)]
  const [ours, theirs] = [await accountsOf(one.from), await accountsOf(one.to)]
  const held = JSON.parse(one.held) as Held
  const hasAmounts = isPastFirst(people, one.agreed, user)
  const hasResult = held.result !== NOTHING
  const picked = (id: string | null | undefined) => theirs.find((account) => account.id === id)
  const isOpen = one.endedAs === null

  const rows = ours.flatMap((account) => {
    const lines = held.lines.filter((line) => line.account === account.id)
    return lines.length > 0 ? [{ account, lines, into: picked(one.accounts[account.id]) }] : []
  })
  const forResult = picked(one.result)
  const isChanged = async () => {
    if (to.closed_on || rows.some(({ account, into }) => !takes(into, account))) return true
    if (hasResult && !takes(forResult, resultKind)) return true
    const holds = await toCarry(db, one.from, one.day)
    return !holds.ok || heldIn(holds) !== one.held
  }
  const agreedOf = (keeper: Deciders['closing']) =>
    keeper && { name: keeper.name, agreed: one.agreed.includes(keeper.id) }
  const willing = admins.filter(({ id }) => one.agreed.includes(id))

  return {
    country: from.country,
    currency: from.currency,
    /** The proposal no longer fits the books, so nobody can agree. */
    changed: isOpen && (await isChanged()),
    canAgree:
      isOpen && (one.agreed.includes(user) ? isComplete(people, one.agreed) : isPastFirst(people, one.agreed, user)),
    hasAmounts,
    /** By code. `into` is null when the account picked was removed. An amount is on the side its account grows on. */
    lines: rows.map(({ account, lines, into }) => {
      const sum = sumOf(lines.map(({ amount }) => amount))
      const foreign = lines.flatMap(({ purchases }) => purchases ?? []).map(({ amount }) => amount)
      return {
        old: shownOf(account),
        into: into ? shownOf(into) : null,
        ...(hasAmounts && {
          amount: account.type === 'asset' ? sum : minus('0', sum),
          ...(account.currency && { foreign: sumOf(foreign) }),
        }),
      }
    }),
    /** Null when there is no result to carry. */
    result: hasResult
      ? { into: forResult ? shownOf(forResult) : null, ...(hasAmounts && { amount: held.result }) }
      : null,
    /** How many go along. */
    assets: hasAmounts ? held.assets.length : null,
    /** A keeper is null when an admin agrees for them; the admins are those who agreed, or all of them. */
    people: {
      closing: agreedOf(closing),
      staying: agreedOf(staying),
      admins: { names: (willing.length > 0 ? willing : admins).map(({ name }) => name), agreed: willing.length > 0 },
    },
  }
}

/**
 * What the page of a proposal shows the signed-in user; null for whoever neither decides about it nor made it. `details`
 * is null for whoever made it and has no role any more.
 */
export async function combiningOf(id: string) {
  const user = await requireUser()
  if (!isId(id)) return null
  const one = await stored(db, id).executeTakeFirst()
  if (!one) return null
  const people = await decidersOf(db, one.from, one.to)
  const decides = people !== null && isDecider(people, user.id)
  if (!decides && one.proposer !== user.id) return null
  const [from, to] = [await booksNamed(one.from), await booksNamed(one.to)]
  const by =
    one.endedBy &&
    (await db
      .selectFrom('users')
      .select('display_name as name')
      .where('id', '=', one.endedBy)
      .executeTakeFirstOrThrow())
  return {
    id,
    from: from.name,
    to: to.name,
    day: one.day,
    endedAs: one.endedAs,
    /** The day in the country of the old books, and the name of who ended it; null while it is open. */
    endedOn: one.endedAt && today(settingsOf(from.country).zone, one.endedAt),
    endedBy: by ? by.name : null,
    details: decides ? await detailsOf(one, people, user.id) : null,
  }
}

export type Combining = NonNullable<Awaited<ReturnType<typeof combiningOf>>>

/**
 * The newest open proposal from or into these books, else the newest one when somebody ended it in the last 30 days;
 * among those the signed-in user may see.
 */
export async function combiningOn(taxpayer: string): Promise<Combining | null> {
  await requireUser()
  if (!isId(taxpayer)) return null
  const all = await db
    .selectFrom('books_combinings')
    .select(['id', 'ended_as'])
    .select(sql<boolean>`coalesce(ended_as = 'refused' and ended_at > now() - interval '30 days', true)`.as('counts'))
    .where((where) => where.or([where('from_taxpayer_id', '=', taxpayer), where('to_taxpayer_id', '=', taxpayer)]))
    .orderBy(sql`ended_as is null`, 'desc')
    .orderBy('created_at', 'desc')
    .execute()
  for (const { id, counts } of all) {
    const one = await combiningOf(id)
    if (one) return counts ? one : null
  }
  return null
}

/** The proposals on which the signed-in user can agree now, with the names of both books. */
export async function combiningsWaiting() {
  const user = await requireUser()
  const open = await db
    .selectFrom('books_combinings')
    .innerJoin('taxpayers as old', 'old.id', 'from_taxpayer_id')
    .innerJoin('taxpayers as next', 'next.id', 'to_taxpayer_id')
    .select('books_combinings.id')
    .where('ended_as', 'is', null)
    // Nobody else decides about it; `combiningOf` says whether they do.
    .where((where) =>
      where.or([
        where('old.household_id', '=', user.householdId),
        where('old.keeper_user_id', '=', user.id),
        where('next.keeper_user_id', '=', user.id),
      ])
    )
    .orderBy('books_combinings.created_at')
    .execute()
  const all = []
  for (const { id } of open) all.push(await combiningOf(id))
  return all.flatMap((one) =>
    one?.details?.canAgree && !one.details.changed ? [{ id: one.id, from: one.from, to: one.to }] : []
  )
}

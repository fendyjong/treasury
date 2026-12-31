import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, requireUser } from '@/modules/access/check'
import { grantsToMe } from '@/modules/access/grants'
import { sql, type Transaction } from 'kysely'
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { standardChart } from './standard-chart'
import { settingsOf } from './today'
import { currentEntries, mayEnter, type Reader } from './visible'

/** `error` is a key of the screen text `books`, or `denied`; `values` is what that text names. */
export type Answer = { ok: true } | { ok: false; error: string; values?: Record<string, string> }

export const refused = (error: string, values?: Record<string, string>) => ({
  ok: false as const,
  error,
  ...(values && { values }),
})

/** A taxpayer with its household and its books; null when the signed-in user may not open them. */
export async function booksOf(taxpayer: string) {
  if (!(await mayEnter(taxpayer))) return null
  const found = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'taxpayers.household_id')
    .leftJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'taxpayers.id')
    .innerJoin('users as keeper', 'keeper.id', 'taxpayers.keeper_user_id')
    .leftJoin('taxpayers as into', 'into.id', 'books_ledgers.carried_into')
    .select(['taxpayers.id', 'taxpayers.name', 'households.name as household', 'country'])
    .select(['taxpayers.kind', 'taxpayers.is_self', 'taxpayers.household_id as householdId'])
    // Null while the books are not open.
    .select(['currency', 'keeper.id as keeperId', 'keeper.display_name as keeperName'])
    .select(['into.id as intoId', 'into.name as intoName', sql<string | null>`closed_on::text`.as('closedOn')])
    .where('taxpayers.id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  const { closedOn, intoId, intoName, ...rest } = found
  const { zone, currency: suggestedCurrency } = settingsOf(rest.country)
  /** The last day of closed books and whose books they went into; null while they are open. */
  const closed =
    closedOn && intoId && intoName
      ? { on: closedOn, into: { id: intoId, name: intoName, mayEnter: await mayEnter(intoId) } }
      : null
  return { ...rest, zone, suggestedCurrency, closed }
}

/** The year of the earliest entry, YYYY, a cancelled or hidden one too; null without entries or access. */
export async function firstYear(taxpayer: string) {
  if (!(await mayEnter(taxpayer))) return null
  const { year } = await currentEntries(taxpayer)
    .select(sql<string | null>`to_char(min(v.entry_date), 'YYYY')`.as('year'))
    .executeTakeFirstOrThrow()
  return year
}

/**
 * The ids, by name, of every taxpayer the signed-in user may have a right to: of their household, kept by them, given to
 * them, or with their account. The caller asks which right.
 */
export async function taxpayersInReach() {
  const { id, householdId } = await requireUser()
  const given = (await grantsToMe()).flatMap(({ taxpayer }) => (taxpayer ? [taxpayer.id] : []))
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select('id')
    .where((where) =>
      where.or([
        where('household_id', '=', householdId),
        where('keeper_user_id', '=', id),
        where(
          'id',
          'in',
          where.selectFrom('books_accounts').select('books_accounts.taxpayer_id').where('owner_user_id', '=', id)
        ),
        ...(given.length > 0 ? [where('id', 'in', given)] : []),
      ])
    )
    .orderBy('name')
    .orderBy('id')
    .execute()
  return taxpayers.map((taxpayer) => taxpayer.id)
}

/** Every taxpayer whose books the signed-in user may open. */
export async function booksToEnter() {
  const books = await Promise.all((await taxpayersInReach()).map(booksOf))
  return books.filter((one) => one !== null)
}

/** Why nothing can be done with the books yet; null when they are open and the signed-in user may enter. */
export async function closed(taxpayer: string) {
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  return books.currency ? null : refused('notOpened')
}

/**
 * Locks the books of a taxpayer until the transaction ends, and says whether they are closed: whoever changes entries or
 * accounts looks at it before writing. Whoever holds the lock uses the transaction alone: the permission check has a
 * connection of its own, and waiting for one while others wait for the lock never ends. It is a lock for no key update:
 * with a full one, the removal of a user who opened the books and an entry stored under that user would wait for each
 * other.
 */
export async function lockBooks(trx: Transaction<DB>, taxpayer: string) {
  const books = await trx
    .selectFrom('books_ledgers')
    .select('closed_on')
    .where('taxpayer_id', '=', taxpayer)
    .forNoKeyUpdate()
    .executeTakeFirst()
  return { isClosed: !!books?.closed_on }
}

const hasEntry = async (on: Reader, taxpayer: string) =>
  (await on.selectFrom('books_entries').select('id').where('taxpayer_id', '=', taxpayer).executeTakeFirst()) !==
  undefined

const isClosed = async (taxpayer: string) =>
  (await db
    .selectFrom('books_ledgers')
    .select('id')
    .where('taxpayer_id', '=', taxpayer)
    .where('closed_on', 'is not', null)
    .executeTakeFirst()) !== undefined

/** Whether the signed-in user may open the books, or correct their currency while there is no entry. */
export async function mayOpen(taxpayer: string) {
  return (
    (await can('books.ledger.open', { taxpayer })) && !(await hasEntry(db, taxpayer)) && !(await isClosed(taxpayer))
  )
}

export const isCurrency = (code: string) => Intl.supportedValuesOf('currency').includes(code)

/**
 * The names of the accounts that are added for the user. Fetched here for `accounts.ts` too: a second importer of
 * `next-intl/server` there changes the load order, and the tests' mock of it then misses this file.
 */
export const chartNames = () => getTranslations('books.chart')

/** The texts of the entries a closing makes, for `combining.ts`. Fetched here for the same reason as `chartNames`. */
export const bookTexts = () => getTranslations('books')

/** Opens the books with the standard chart. While there is no entry, doing it again corrects the currency. */
export async function openBooks(taxpayer: string, typed: string): Promise<Answer> {
  const user = await requireUser()
  if (!(await can('books.ledger.open', { taxpayer }))) return refused('denied')
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  const currency = typed.trim().toUpperCase()
  if (!isCurrency(currency)) return refused('open.currencyInvalid')

  const t = await chartNames()
  return db.transaction().execute(async (trx) => {
    const opened = await trx
      .insertInto('books_ledgers')
      .values({ taxpayer_id: taxpayer, currency, opened_by: user.id })
      .onConflict((conflict) => conflict.column('taxpayer_id').doNothing())
      .returning('id')
      .executeTakeFirst()
    if (!opened) {
      if ((await lockBooks(trx, taxpayer)).isClosed) return refused('closed')
      if (await hasEntry(trx, taxpayer)) return refused('denied')
      await trx.updateTable('books_ledgers').set({ currency }).where('taxpayer_id', '=', taxpayer).execute()
      await trx
        .updateTable('books_accounts')
        .set({ currency: null })
        .where('taxpayer_id', '=', taxpayer)
        .where('currency', '=', currency)
        .execute()
      return { ok: true }
    }
    await trx
      .insertInto('books_accounts')
      .values(
        standardChart.map(({ code, name, type, isCash = false, flow }) => ({
          taxpayer_id: taxpayer,
          code,
          name: t(name),
          type,
          is_cash: isCash,
          flow,
          owner_user_id: isCash ? books.keeperId : null,
        }))
      )
      .execute()
    return { ok: true }
  })
}

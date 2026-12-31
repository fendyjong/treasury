import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { AccessDenied, can, isAdminOfBooks, requireUser, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { removeRecordGrants, type RecordRef } from '@/modules/access/grants'
import { isAble } from '@/modules/access/requests'
import { cleanName } from '@/modules/access/username'
import { sql, type Transaction } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { booksOf, chartNames, closed, isCurrency, lockBooks, refused, type Answer } from './ledger'
import { exchangeAccounts, flows, types, type Flow } from './standard-chart'
import type { Period } from './today'
import {
  accountsOf,
  currentEntries,
  isId,
  isVisible,
  resourceOf,
  viewableAccounts,
  type Account,
  type Reader,
} from './visible'

export const LINES_PER_PAGE = 100

/** An account of the taxpayer that the signed-in user may see, or null. */
export async function accountOf(taxpayer: string, id: string) {
  return (await viewableAccounts(taxpayer)).find((account) => account.id === id) ?? null
}

/** An account of the taxpayer as it is stored, for this part's own code only: it asks for no permission. */
export async function storedAccount(taxpayer: string, id: string) {
  return (await accountsOf(taxpayer)).find((account) => account.id === id) ?? null
}

/** An account as the grants of `access` know it. */
export const recordOf = ({ id, code, name, is_cash, owner_user_id, private: isPrivate }: Account): RecordRef => ({
  kind: 'books.account',
  id,
  label: `${code} ${name}`,
  ...(is_cash && { owner: owner_user_id!, private: isPrivate }),
})

const isDebitSide = ({ type }: Account) => type === 'asset' || type === 'expense'

/** The lines on an account that count, up to a day: all of a cash account, else those of entries on the accounts given. */
function linesOn(account: Account, viewable: Account[], to?: string) {
  let lines = currentEntries(account.taxpayer_id)
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .where('l.account_id', '=', account.id)
    .where('v.cancelled', '=', false)
  if (!account.is_cash) lines = lines.where(isVisible(viewable))
  if (to) lines = lines.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  return lines
}

/**
 * The lines on an account that count, oldest first, with the balance after each. A cash account shows all of its lines,
 * like a bank statement; any other account those of visible entries.
 */
export async function ledgerOf(account: Account, { from, to }: Period, page: number) {
  const { taxpayer_id } = account
  if (!(await can('books.account.view', resourceOf(account)))) return { lines: [], more: false }
  const viewable = await viewableAccounts(taxpayer_id)
  const visible = isVisible(viewable)
  const change = isDebitSide(account) ? sql`l.debit - l.credit` : sql`l.credit - l.debit`
  const all = linesOn(account, viewable, to)
    .select(['l.id', 'l.position', 'l.memo', 'l.debit', 'l.credit', 'e.id as entry', 'e.number', 'v.description'])
    .select([
      sql<string>`v.entry_date::text`.as('date'),
      visible.as('visible'),
      // Of an account in another currency: its amount there, below zero for what goes out.
      sql<string | null>`case when l.debit > 0 then l.foreign_amount else -l.foreign_amount end`.as('foreign'),
      // Over every line, also those before `from` and on earlier pages.
      sql<string>`sum(${change}) over (order by v.entry_date, e.number, l.position)`.as('balance'),
    ])

  let shown = db.selectFrom(all.as('line')).selectAll()
  if (from) shown = shown.where('date', '>=', from)
  const lines = await shown
    .orderBy('date')
    .orderBy('number')
    .orderBy('position')
    .limit(LINES_PER_PAGE + 1)
    .offset((page - 1) * LINES_PER_PAGE)
    .execute()
  return { lines: lines.slice(0, LINES_PER_PAGE), more: lines.length > LINES_PER_PAGE }
}

/**
 * Over the same lines: the balance before the period, what raised and what lowered it within, and the balance after;
 * null for a user who may not see the account.
 */
export async function ledgerTotals(account: Account, { from, to }: Period) {
  if (!(await can('books.account.view', resourceOf(account)))) return null
  const [raises, lowers] = isDebitSide(account) ? [sql`l.debit`, sql`l.credit`] : [sql`l.credit`, sql`l.debit`]
  const isBefore = from ? sql`v.entry_date < ${from}::date` : sql`false`
  const sum = (amount: typeof raises, which: typeof raises) =>
    sql<string>`coalesce(sum(${amount}) filter (where ${which}), 0.00)`
  return linesOn(account, await viewableAccounts(account.taxpayer_id), to)
    .select([
      sum(sql`${raises} - ${lowers}`, isBefore).as('start'),
      sum(raises, sql`not (${isBefore})`).as('added'),
      sum(lowers, sql`not (${isBefore})`).as('takenOff'),
      sum(sql`${raises} - ${lowers}`, sql`true`).as('end'),
    ])
    .executeTakeFirstOrThrow()
}

export type AccountFields = { code: string; name: string; flow: string }

function cleanFields(fields: AccountFields) {
  const code = fields.code.trim()
  const name = cleanName(fields.name)
  return name && /^[0-9A-Za-z.-]{1,10}$/.test(code) ? { code, name } : null
}

const isFlow = (flow: string): flow is Flow => flows.some((one) => one === flow)

/**
 * Runs a change while the books are locked, and refuses it when they are closed, unless it is one of the few that go on.
 * A code that another account has makes it a refusal.
 */
async function underLock(
  taxpayer: string,
  run: (trx: Transaction<DB>) => Promise<Answer>,
  goesOn = false
): Promise<Answer> {
  try {
    return await db.transaction().execute(async (trx) => {
      const { isClosed } = await lockBooks(trx, taxpayer)
      return isClosed && !goesOn ? refused('closed') : run(trx)
    })
  } catch (error) {
    if (error instanceof DatabaseError && error.constraint === 'books_accounts_code_once')
      return refused('accounts.codeTaken')
    throw error
  }
}

/**
 * `owner` is empty when the form does not ask for it, and then the keeper. `currency` counts for a cash account alone; an
 * empty one is that of the books. The first account in another currency brings the accounts for gain and loss along.
 */
export async function addAccount(
  taxpayer: string,
  fields: AccountFields & { type: string; isCash: boolean; owner: string; currency: string }
): Promise<Answer> {
  const user = await requireUser()
  const books = await booksOf(taxpayer)
  if (!books) return refused('denied')
  if (!books.currency) return refused('notOpened')
  const { keeperId } = books
  if (!(await can('books.account.create', { taxpayer }))) return refused('denied')

  const type = types.find((one) => one === fields.type)
  if (!type) return refused('denied')
  const is_cash = type === 'asset' && fields.isCash
  const owner = fields.owner || keeperId
  if (is_cash ? owner !== keeperId && owner !== user.id : !isFlow(fields.flow)) return refused('denied')
  const clean = cleanFields(fields)
  if (!clean) return refused('accounts.invalid')
  const asked = is_cash ? fields.currency.trim().toUpperCase() : ''
  if (asked && !isCurrency(asked)) return refused('open.currencyInvalid')

  const t = await chartNames()
  return underLock(taxpayer, async (trx) => {
    // Read under the lock: the currency of the books may be corrected until the first entry.
    const { currency: own } = await trx
      .selectFrom('books_ledgers')
      .select('currency')
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
    const currency = asked && asked !== own ? asked : null
    const isFirst = currency !== null && !(await accountsOf(taxpayer, trx)).some((account) => account.currency)
    await trx
      .insertInto('books_accounts')
      .values({
        ...clean,
        taxpayer_id: taxpayer,
        type,
        is_cash,
        flow: is_cash ? 'operating' : fields.flow,
        owner_user_id: is_cash ? owner : null,
        // The household and the keeper's grants would open it otherwise, and only its owner may do that.
        private: is_cash && owner !== keeperId,
        currency,
      })
      .execute()
    if (isFirst)
      await trx
        .insertInto('books_accounts')
        .values(exchangeAccounts.map(({ name, ...account }) => ({ ...account, name: t(name), taxpayer_id: taxpayer })))
        .onConflict((conflict) => conflict.constraint('books_accounts_code_once').doNothing())
        .execute()
    return { ok: true }
  })
}

/** Loads the account, asks whether the signed-in user may, and runs the change while the books are locked. */
async function onAccount(
  taxpayer: string,
  id: string,
  may: (account: Account, user: User) => Promise<boolean> | boolean,
  run: (trx: Transaction<DB>, account: Account, user: User) => Promise<Answer>,
  goesOn = false
): Promise<Answer> {
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  const account = await storedAccount(taxpayer, id)
  if (!account || !(await may(account, user))) return refused('denied')
  return underLock(taxpayer, (trx) => run(trx, account, user), goesOn)
}

const change = async (trx: Transaction<DB>, id: string, set: Partial<Omit<Account, 'id'>>): Promise<Answer> => {
  const { numUpdatedRows } = await trx.updateTable('books_accounts').set(set).where('id', '=', id).executeTakeFirst()
  // Somebody removed it in the meantime.
  return numUpdatedRows ? { ok: true } : refused('denied')
}

export async function changeAccount(taxpayer: string, id: string, fields: AccountFields): Promise<Answer> {
  const mayEdit = (account: Account) => can('books.account.edit', resourceOf(account))
  return onAccount(taxpayer, id, mayEdit, async (trx, { is_cash }) => {
    if (!is_cash && !isFlow(fields.flow)) return refused('denied')
    const clean = cleanFields(fields)
    if (!clean) return refused('accounts.invalid')
    return change(trx, id, is_cash ? clean : { ...clean, flow: fields.flow as Flow })
  })
}

/** Whether a closing carried a balance into or out of the account. */
const tookOver = async (trx: Transaction<DB>, account: string) =>
  (await trx
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_entries', 'books_entries.id', 'entry_id')
    .select('books_lines.id')
    .where('account_id', '=', account)
    .where('carried', '=', true)
    .limit(1)
    .executeTakeFirst()) !== undefined

/**
 * Only the owner of a cash account decides whether it is private. One that took over a balance is not made private: the
 * others would then see the money in the closed books and not here. Closed books only let one be opened.
 */
export async function setPrivate(taxpayer: string, id: string, isPrivate: boolean): Promise<Answer> {
  const isOwner = ({ owner_user_id }: Account, user: User) => owner_user_id === user.id
  return onAccount(
    taxpayer,
    id,
    isOwner,
    async (trx) => {
      if (isPrivate && (await tookOver(trx, id))) return refused('accounts.carried')
      return change(trx, id, { private: isPrivate })
    },
    !isPrivate
  )
}

const mayRemove = (account: Account) => can('books.account.delete', resourceOf(account))

/** Deletes an account, or archives it when any version of an entry has a line on it. */
export async function removeAccount(taxpayer: string, id: string): Promise<Answer> {
  return onAccount(taxpayer, id, mayRemove, async (trx, _, user) => {
    const line = await trx.selectFrom('books_lines').select('id').where('account_id', '=', id).executeTakeFirst()
    if (line) return change(trx, id, { archived_at: new Date() })
    await removeRecordGrants('books.account', id, user, trx)
    await trx.deleteFrom('books_accounts').where('id', '=', id).execute()
    return { ok: true }
  })
}

export async function unarchiveAccount(taxpayer: string, id: string): Promise<Answer> {
  return onAccount(taxpayer, id, mayRemove, (trx) => change(trx, id, { archived_at: null }))
}

/**
 * Stores what an account counts as in the tax reports, and who said so when it does not count at all. The part `tax`
 * calls it, which has checked the line, asked for the permission and locked the books.
 */
export async function setTaxLine(account: string, line: string | null, user: string, trx: Transaction<DB>) {
  const isLeftOut = line === 'notForTax'
  const { ok } = await change(trx, account, {
    tax_line: line,
    tax_line_by: isLeftOut ? user : null,
    tax_line_at: isLeftOut ? new Date() : null,
  })
  // Thrown, so that the lines chosen with this one are not stored either.
  if (!ok) throw new AccessDenied(`the account ${account} is gone`)
}

/** For an admin: the cash accounts whose owner is switched off, by code; none of closed books. */
export async function ownerless(taxpayer: string) {
  if (!(await isAdminOfBooks(taxpayer))) return []
  return db
    .selectFrom('books_accounts')
    .innerJoin('books_ledgers', 'books_ledgers.taxpayer_id', 'books_accounts.taxpayer_id')
    .innerJoin('users', 'users.id', 'owner_user_id')
    .select(['books_accounts.id', 'books_accounts.code', 'books_accounts.name', 'users.display_name as owner'])
    .where('books_accounts.taxpayer_id', '=', taxpayer)
    .where('closed_on', 'is', null)
    .where('switched_off_at', 'is not', null)
    .orderBy(sql`code collate "C"`)
    .execute()
}

/** The users of a household who can sign in. */
const ableUsers = (on: Reader, household: string) =>
  on.selectFrom('users').where('household_id', '=', household).where(isAble)

/** For an admin: who may be given such an account, by name. */
export async function newOwners(taxpayer: string) {
  if (!(await isAdminOfBooks(taxpayer))) return []
  const { householdId } = await requireUser()
  return ableUsers(db, householdId).select(['id', 'display_name as name']).orderBy('display_name').execute()
}

/** Gives the cash account of a switched-off owner to a user of the household. Only an admin does, also to themself. */
export async function giveAccount(taxpayer: string, id: string, to: string): Promise<Answer> {
  const user = await requireUser()
  if (!(await isAdminOfBooks(taxpayer)) || !isId(id) || !isId(to)) return refused('denied')
  return underLock(taxpayer, async (trx) => {
    const from = (await accountsOf(taxpayer, trx)).find((account) => account.id === id)?.owner_user_id
    if (!from) return refused('denied')
    // Of the admin's household, because the books may have moved away with their keeper meanwhile. Until the commit the
    // new owner is neither switched off nor moved. The old owner's row is not locked: a switch-off locks along the
    // chain of successors, and the two could wait for each other.
    const able = await ableUsers(trx, user.householdId).select('id').where('id', '=', to).forShare().executeTakeFirst()
    if (!able) return refused('denied')
    const { numUpdatedRows } = await trx
      .updateTable('books_accounts')
      .set({ owner_user_id: to })
      .where('id', '=', id)
      .where('owner_user_id', '=', from)
      .where(({ exists, selectFrom }) =>
        exists(
          selectFrom('users').select('users.id').where('users.id', '=', from).where('switched_off_at', 'is not', null)
        )
      )
      .executeTakeFirst()
    if (!numUpdatedRows) return refused('denied')
    // Only now: what was done before a refusal is kept.
    await removeRecordGrants('books.account', id, user, trx)
    const detail = { household: user.householdId, taxpayer, account: id, from }
    await writeEvent(trx, { kind: 'account_given', actor: user.id, subject: to, detail })
    return { ok: true }
  })
}

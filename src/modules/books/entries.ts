import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, requireUser } from '@/modules/access/check'
import { cleanText } from '@/modules/access/username'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { closed, lockBooks, refused } from './ledger'
import { parseAmount, sumOf } from './money'
import { isDay, type Period } from './today'
import { accountsOf, currentEntries, isId, isVisible, resourceOf, viewableAccounts, type Account } from './visible'

export const ENTRIES_PER_PAGE = 50

export type LineFields = { account: string; debit: string; credit: string; memo: string }
export type EntryFields = {
  taxpayer: string
  /** The entry, and the version the change was based on. Both are absent for a new entry. */
  entry?: string
  version?: number
  date: string
  description: string
  lines: LineFields[]
}
export type Saved = { ok: true; entry: string } | { ok: false; error: string }

/** The visible entries of a taxpayer, newest first; none for a user who may not see entries. */
export async function journalOf(taxpayer: string, { from, to }: Period, page: number) {
  if (!(await can('books.entry.view', { taxpayer }))) return { entries: [], more: false }
  let visible = currentEntries(taxpayer).where(isVisible(await viewableAccounts(taxpayer)))
  if (from) visible = visible.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) visible = visible.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  const entries = await visible
    .select(['e.id', 'e.number', 'v.description', 'v.cancelled', sql<string>`v.entry_date::text`.as('date')])
    .select(sql<string>`(select sum(debit) from books_lines where version_id = v.id)`.as('total'))
    .orderBy('v.entry_date', 'desc')
    .orderBy('e.number', 'desc')
    .limit(ENTRIES_PER_PAGE + 1)
    .offset((page - 1) * ENTRIES_PER_PAGE)
    .execute()
  return { entries: entries.slice(0, ENTRIES_PER_PAGE), more: entries.length > ENTRIES_PER_PAGE }
}

const mayPost = (accounts: Account[]) => filterAllowed('books.account.post', accounts, resourceOf)

/** The accounts the signed-in user may put on an entry, archived ones included. */
export const postableAccounts = async (taxpayer: string) => mayPost(await accountsOf(taxpayer))

const postableIds = async (taxpayer: string) => new Set((await postableAccounts(taxpayer)).map(({ id }) => id))

/** The number and the current version of an entry of this taxpayer that is visible to the signed-in user, or null. */
async function visibleEntry(taxpayer: string, entry: string) {
  if (!isId(taxpayer) || !isId(entry)) return null
  const found = await currentEntries(taxpayer)
    .select(['e.id', 'e.number', 'e.current_version as version'])
    .where('e.id', '=', entry)
    .where(isVisible(await viewableAccounts(taxpayer)))
    .executeTakeFirst()
  return found ?? null
}

/** Whether the signed-in user may open the page of an entry. */
export const maySeeEntry = async (taxpayer: string, entry: string) =>
  (await can('books.entry.view', { taxpayer })) && (await visibleEntry(taxpayer, entry)) !== null

const linesOf = (entry: string) =>
  db
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_accounts', 'books_accounts.id', 'account_id')
    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo'])
    .where('entry_id', '=', entry)
    .orderBy('position')
    .execute()

/** An entry with its versions, newest first, and what the signed-in user may do with it; null when they may not see it. */
export async function entryOf(taxpayer: string, id: string) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  const entry = await visibleEntry(taxpayer, id)
  if (!entry) return null

  const viewable = new Set((await viewableAccounts(taxpayer)).map((account) => account.id))
  const lines = Map.groupBy(await linesOf(id), ({ version }) => version)
  const stored = await db
    .selectFrom('books_entry_versions')
    .innerJoin('users', 'users.id', 'saved_by')
    .select(['version', 'description', 'cancelled', 'display_name as savedBy', 'books_entry_versions.created_at as at'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('entry_id', '=', id)
    // One saved while this page is read belongs to the next one.
    .where('version', '<=', entry.version)
    .orderBy('version', 'desc')
    .execute()
  const versions = stored.map(({ version, savedBy, at, ...rest }) => {
    const its = lines.get(version)!
    // What is hidden leaves this function in no form.
    const content = its.every(({ account }) => viewable.has(account)) ? { ...rest, lines: its } : null
    return { version, savedBy, at, content }
  })

  const postable = await postableIds(taxpayer)
  const mayPostAll = lines.get(entry.version)!.every(({ account }) => postable.has(account))
  return {
    ...entry,
    current: versions[0].content!,
    versions,
    mayEdit: mayPostAll && (await can('books.entry.edit', { taxpayer })),
    mayCancel: mayPostAll && (await can('books.entry.delete', { taxpayer })),
  }
}

/** The checks that need nothing stored, in the order of their texts. */
function readFields({ date, description: typed, lines }: EntryFields) {
  if (!isDay(date)) return refused('entry.dateInvalid')
  const description = cleanText(typed)
  if (!description || [...description].length > 500) return refused('entry.descriptionLength')
  if (lines.length < 2 || lines.length > 100) return refused('entry.lineCount')

  const isWhole = ({ account, debit, credit }: LineFields) => account && !debit.trim() !== !credit.trim()
  if (!lines.every(isWhole)) return refused('entry.lineInvalid')
  const read = lines.map(({ account, debit, credit, memo }) => ({
    account_id: account,
    debit: debit.trim() ? parseAmount(debit) : '0.00',
    credit: credit.trim() ? parseAmount(credit) : '0.00',
    memo: cleanText(memo) || null,
  }))
  const amounts = read.flatMap(({ debit, credit, ...rest }) => (debit && credit ? [{ debit, credit, ...rest }] : []))
  if (amounts.length < read.length) return refused('entry.amountInvalid')
  if (sumOf(amounts.map(({ debit }) => debit)) !== sumOf(amounts.map(({ credit }) => credit)))
    return refused('entry.unbalanced')
  if (amounts.some(({ memo }) => memo && [...memo].length > 200)) return refused('entry.memoLength')
  return { ok: true as const, date, description, lines: amounts }
}

type Version = { entry: string; version: number; description: string; cancelled: boolean; saved_by: string }
type Line = { account_id: string; debit: string; credit: string; memo: string | null }

async function storeVersion(trx: Transaction<DB>, { entry, ...version }: Version, date: string, lines: Line[]) {
  const { id: version_id } = await trx
    .insertInto('books_entry_versions')
    .values({ entry_id: entry, entry_date: date, ...version })
    .returning('id')
    .executeTakeFirstOrThrow()
  await trx
    .insertInto('books_lines')
    .values(lines.map((line, position) => ({ version_id, position, ...line })))
    .execute()
}

const currentOf = (trx: Transaction<DB>, entry: string) =>
  trx
    .selectFrom('books_entries')
    .innerJoin('books_entry_versions', (join) =>
      join.onRef('entry_id', '=', 'books_entries.id').onRef('version', '=', 'current_version')
    )
    .select(['books_entry_versions.id', 'version', 'description', 'cancelled'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('books_entries.id', '=', entry)
    .executeTakeFirstOrThrow()

const currentLinesOf = (trx: Transaction<DB>, version: string) =>
  trx
    .selectFrom('books_lines')
    .select(['account_id', 'debit', 'credit', 'memo'])
    .where('version_id', '=', version)
    .orderBy('position')
    .execute()

/** The accounts on the version the signed-in user is about to replace. */
const accountsOn = async (entry: string, version: number) =>
  (await linesOf(entry)).filter((line) => line.version === version).map(({ account }) => account)

/** Stores a new entry, or a new version of one. A cancelled entry that is saved again counts again. */
export async function saveEntry(fields: EntryFields): Promise<Saved> {
  const { taxpayer, entry } = fields
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal

  // Every permission is asked before the lock: the check uses a connection of its own.
  if (!(await can(entry === undefined ? 'books.entry.create' : 'books.entry.edit', { taxpayer })))
    return refused('denied')
  const based = entry === undefined ? undefined : await visibleEntry(taxpayer, entry)
  if (based === null) return refused('denied')
  const replaced = based ? await accountsOn(based.id, based.version) : []
  const postable = await postableIds(taxpayer)
  const named = fields.lines.map(({ account }) => account).filter(Boolean)
  if (![...named, ...replaced].every((id) => postable.has(id))) return refused('denied')

  const read = readFields(fields)
  if (!read.ok) return read
  const { date, description, lines } = read

  return db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    // The permissions were asked for the accounts of `based.version`, so that one must still be the current one.
    if (based) {
      const { version } = await currentOf(trx, based.id)
      if (version !== based.version || version !== fields.version) return refused('entry.stale')
    }
    const accounts = await trx
      .selectFrom('books_accounts')
      .select(['id', 'archived_at'])
      .where('id', 'in', named)
      .execute()
    if (accounts.length < new Set(named).size) return refused('denied')
    if (accounts.some(({ id, archived_at }) => archived_at && !replaced.includes(id)))
      return refused('account.archived')

    if (based) {
      const version = based.version + 1
      await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', based.id).execute()
      await storeVersion(
        trx,
        { entry: based.id, version, description, cancelled: false, saved_by: user.id },
        date,
        lines
      )
      return { ok: true, entry: based.id }
    }
    const { number } = await trx
      .selectFrom('books_entries')
      .select(sql<number>`coalesce(max(number), 0) + 1`.as('number'))
      .where('taxpayer_id', '=', taxpayer)
      .executeTakeFirstOrThrow()
    const { id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: taxpayer, number, current_version: 1, created_by: user.id })
      .returning('id')
      .executeTakeFirstOrThrow()
    await storeVersion(trx, { entry: id, version: 1, description, cancelled: false, saved_by: user.id }, date, lines)
    return { ok: true, entry: id }
  })
}

/** Stores a version that copies the current one and is marked cancelled. Cancelling twice changes nothing. */
export async function cancelEntry(taxpayer: string, entry: string, opened: number): Promise<Saved> {
  const user = await requireUser()
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  if (!(await can('books.entry.delete', { taxpayer }))) return refused('denied')
  const based = await visibleEntry(taxpayer, entry)
  if (!based) return refused('denied')
  const postable = await postableIds(taxpayer)
  if (!(await accountsOn(entry, based.version)).every((id) => postable.has(id))) return refused('denied')

  return db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const current = await currentOf(trx, entry)
    if (current.cancelled) return { ok: true, entry }
    if (current.version !== based.version || current.version !== opened) return refused('entry.stale')
    const { description, date } = current
    const version = current.version + 1
    const lines = await currentLinesOf(trx, current.id)
    await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', entry).execute()
    await storeVersion(trx, { entry, version, description, cancelled: true, saved_by: user.id }, date, lines)
    return { ok: true, entry }
  })
}

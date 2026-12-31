import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, requireUser } from '@/modules/access/check'
import { cleanText } from '@/modules/access/username'
import { addAsset, assetsOf, labelOf, ownerOf, readRecord, type AssetRecord } from '@/modules/assets/assets'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { booksOf, closed, lockBooks, refused, type Answer } from './ledger'
import { parseAmount, parseRate, sumOf, valueAt, type What } from './money'
import { checkMoves, valuesOf, type Move } from './purchases'
import { isDay, today, type Period } from './today'
import { accountsOf, currentEntries, isId, isVisible, resourceOf, viewableAccounts, type Account } from './visible'

export const ENTRIES_PER_PAGE = 50

export type LineFields = {
  account: string
  debit: string
  credit: string
  memo: string
  /** The place the line has in the version the change is based on; none for a new line. */
  position?: number | null
  /** An asset's id, the fields of a new one, or null for none. Absent when the form has no such field. */
  asset?: string | Record<string, unknown> | null
  /**
   * What a line on an account in another currency says: `what`, `amount`, and for a purchase `rate` and `day`; null or
   * absent for any other line. It comes from the browser, so it may be anything; a text is what could not be read.
   */
  foreign?: Record<string, unknown> | string | null
}
export type EntryFields = {
  taxpayer: string
  /** The entry, and the version the change was based on. Both are absent for a new entry. */
  entry?: string
  version?: number
  date: string
  description: string
  lines: LineFields[]
}
export type Saved = { ok: true; entry: string } | Extract<Answer, { ok: false }>

/** In a period, the entries of a taxpayer that touch no account but the ones given. */
function entriesIn(taxpayer: string, accounts: Account[], { from, to }: Period) {
  let visible = currentEntries(taxpayer).where(isVisible(accounts))
  if (from) visible = visible.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) visible = visible.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  return visible
}

const entryTotal = sql<string>`(select sum(debit) from books_lines where version_id = v.id)`

/** The visible entries of a taxpayer, newest first; none for a user who may not see entries. */
export async function journalOf(taxpayer: string, period: Period, page: number) {
  if (!(await can('books.entry.view', { taxpayer }))) return { entries: [], more: false }
  const entries = await entriesIn(taxpayer, await viewableAccounts(taxpayer), period)
    .select(['e.id', 'e.number', 'v.description', 'v.cancelled', sql<string>`v.entry_date::text`.as('date')])
    .select(entryTotal.as('total'))
    .orderBy('v.entry_date', 'desc')
    .orderBy('e.number', 'desc')
    .limit(ENTRIES_PER_PAGE + 1)
    .offset((page - 1) * ENTRIES_PER_PAGE)
    .execute()
  return { entries: entries.slice(0, ENTRIES_PER_PAGE), more: entries.length > ENTRIES_PER_PAGE }
}

/** The number and the sum of the entries on all pages that are not cancelled; null for a user who may not see entries. */
export async function journalTotals(taxpayer: string, period: Period) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  return entriesIn(taxpayer, await viewableAccounts(taxpayer), period)
    .where('v.cancelled', '=', false)
    .select([sql<number>`count(*)::int`.as('count'), sql<string>`coalesce(sum(${entryTotal}), 0.00)`.as('total')])
    .executeTakeFirstOrThrow()
}

type Booked = { date: string; account: string; debit: string; credit: string }

/**
 * The first visible entry that counts, on that day, with a line of these amounts on the account; null when there is none,
 * and for a user who may not see entries. An empty amount is 0, as a line stores it.
 */
export async function bookedAlready(taxpayer: string, { date, account, debit, credit }: Booked) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  const found = await entriesIn(taxpayer, await viewableAccounts(taxpayer), { from: date, to: date })
    .select(['e.id', 'e.number'])
    .where('v.cancelled', '=', false)
    .where(
      sql<boolean>`exists (
        select from books_lines where version_id = v.id
          and account_id = ${account} and debit = ${debit || '0'} and credit = ${credit || '0'}
      )`
    )
    .orderBy('e.number')
    .limit(1)
    .executeTakeFirst()
  return found ?? null
}

/** On an account in another currency the value of a line comes from what the account holds, so it takes viewing too. */
async function mayPost(accounts: Account[]) {
  const postable = await filterAllowed('books.account.post', accounts, resourceOf)
  const viewable = new Set(await filterAllowed('books.account.view', postable, resourceOf))
  return postable.filter((account) => !account.currency || viewable.has(account))
}

/** The accounts the signed-in user may put on an entry, archived ones included. */
export const postableAccounts = async (taxpayer: string) => mayPost(await accountsOf(taxpayer))

const postableIds = async (taxpayer: string) => new Set((await postableAccounts(taxpayer)).map(({ id }) => id))

/** Whether a line on the account may name an asset. */
const takesAsset = ({ type, is_cash }: Account) => type === 'expense' || (type === 'asset' && !is_cash)

/**
 * What the journal form needs to ask for the asset of a line; undefined for a user who may not view assets. `t` is the
 * screen text `assets`.
 */
export async function assetChoice(taxpayer: string, t: Parameters<typeof labelOf>[1]) {
  const owner = await ownerOf(taxpayer)
  if (!owner) return undefined
  const assets = await assetsOf(taxpayer)
  return {
    /** The accounts whose lines may name one. */
    accounts: (await postableAccounts(taxpayer)).filter(takesAsset).map(({ id }) => id),
    assets: assets.map((asset) => ({ id: asset.id, label: labelOf(asset, t), readable: asset.record !== null })),
    mayCreate: await can('assets.asset.create', { taxpayer }),
    country: owner.country,
  }
}

/** The number and the current version of an entry of this taxpayer that is visible to the signed-in user, or null. */
async function visibleEntry(taxpayer: string, entry: string) {
  if (!isId(taxpayer) || !isId(entry)) return null
  const found = await currentEntries(taxpayer)
    .select(['e.id', 'e.number', 'e.current_version as version', 'e.carried'])
    .where('e.id', '=', entry)
    .where(isVisible(await viewableAccounts(taxpayer)))
    .executeTakeFirst()
  return found ?? null
}

/** Whether the signed-in user may open the page of an entry. */
export const maySeeEntry = async (taxpayer: string, entry: string) =>
  (await can('books.entry.view', { taxpayer })) && (await visibleEntry(taxpayer, entry)) !== null

async function linesOf(entry: string) {
  const lines = await db
    .selectFrom('books_lines')
    .innerJoin('books_entry_versions', 'books_entry_versions.id', 'version_id')
    .innerJoin('books_accounts', 'books_accounts.id', 'account_id')
    .select(['version', 'account_id as account', 'code', 'name', 'debit', 'credit', 'memo', 'position', 'asset_id'])
    .select(['currency', 'foreign_amount', sql<string | null>`trim_scale(rate)::text`.as('rate')])
    .select(sql<string | null>`bought_on::text`.as('day'))
    .where('entry_id', '=', entry)
    .orderBy('position')
    .execute()
  return lines.map(({ currency, foreign_amount: amount, rate, day, ...line }) => ({
    ...line,
    foreign: currency && amount ? { currency, amount, rate, day } : null,
  }))
}

/** An entry with its versions, newest first, and what the signed-in user may do with it; null when they may not see it. */
export async function entryOf(taxpayer: string, id: string) {
  if (!(await can('books.entry.view', { taxpayer }))) return null
  const found = await visibleEntry(taxpayer, id)
  if (!found) return null
  const { carried, ...entry } = found

  const viewable = new Set((await viewableAccounts(taxpayer)).map((account) => account.id))
  const seesAssets = await can('assets.asset.view', { taxpayer })
  const lines = Map.groupBy(
    // The asset of a line leaves this function only for a user who may view assets.
    (await linesOf(id)).map(({ asset_id, ...line }) => ({ ...line, ...(seesAssets && { asset: asset_id }) })),
    ({ version }) => version
  )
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
  // Closed books stay as they are, and so does an entry that a closing made.
  const isFixed = carried || !!(await booksOf(taxpayer))?.closed
  const mayPostAll = !isFixed && lines.get(entry.version)!.every(({ account }) => postable.has(account))
  return {
    ...entry,
    current: versions[0].content!,
    versions,
    mayEdit: mayPostAll && (await can('books.entry.edit', { taxpayer })),
    mayCancel: mayPostAll && (await can('books.entry.delete', { taxpayer })),
  }
}

/** What a line on an account in another currency says, read: a rate and a day only for a purchase. */
type Foreign = { what: What; amount: string; rate: string | null; day: string | null }

function foreignOf(typed: LineFields['foreign'], date: string): Foreign | null {
  if (typeof typed !== 'object' || typed === null || Array.isArray(typed)) return null
  if (!Object.values(typed).every((value) => typeof value === 'string')) return null
  const { what, amount: typedAmount = '', rate: typedRate = '', day: typedDay = '' } = typed as Record<string, string>
  const amount = parseAmount(typedAmount)
  if (!amount) return null
  if (what === 'moved' || what === 'out') return { what, amount, rate: null, day: null }
  const rate = parseRate(typedRate)
  const day = typedDay.trim() || date
  if (what !== 'bought' || !rate || !valueAt(amount, rate) || !isDay(day) || day > date) return null
  return { what, amount, rate, day }
}

/** The foreign money of each line, null for a line without; refused when an account and its line do not fit. */
function readForeign({ lines, date }: EntryFields, accounts: ReadonlyMap<string, Account>) {
  const read: (Foreign | null)[] = []
  for (const { account, foreign } of lines) {
    const isForeign = !!accounts.get(account)?.currency
    const one = isForeign ? foreignOf(foreign, date) : null
    if (!one && (isForeign || foreign)) return refused('entry.foreignInvalid')
    read.push(one)
  }
  return { ok: true as const, foreign: read }
}

/** Whether a line of foreign money has its value, on its own side alone. That of a purchase is its amount at its rate. */
function hasValue({ what, amount, rate }: Foreign, { debit, credit }: LineFields) {
  const [own, other] = what === 'out' ? [credit, debit] : [debit, credit]
  if (!own.trim() || other.trim()) return false
  return what !== 'bought' || parseAmount(own) === valueAt(amount, rate!)
}

/** The checks that need nothing stored, in the order of their texts. */
function readFields(fields: EntryFields, accounts: ReadonlyMap<string, Account>) {
  const { date, description: typed, lines } = fields
  if (!isDay(date)) return refused('entry.dateInvalid')
  const description = cleanText(typed)
  if (!description || [...description].length > 500) return refused('entry.descriptionLength')
  if (lines.length < 2 || lines.length > 100) return refused('entry.lineCount')
  const read = readForeign(fields, accounts)
  if (!read.ok) return read
  if (read.foreign.some((one, index) => one && !hasValue(one, lines[index]))) return refused('entry.foreignValue')

  const isWhole = ({ account, debit, credit }: LineFields) => account && !debit.trim() !== !credit.trim()
  if (!lines.every(isWhole)) return refused('entry.lineInvalid')
  const typedLines = lines.map(({ account, debit, credit, memo }, index) => ({
    account_id: account,
    debit: debit.trim() ? parseAmount(debit) : '0.00',
    credit: credit.trim() ? parseAmount(credit) : '0.00',
    memo: cleanText(memo) || null,
    foreign_amount: read.foreign[index]?.amount ?? null,
    rate: read.foreign[index]?.rate ?? null,
    bought_on: read.foreign[index]?.day ?? null,
  }))
  const amounts = typedLines.flatMap(({ debit, credit, ...rest }) =>
    debit && credit ? [{ debit, credit, ...rest }] : []
  )
  if (amounts.length < typedLines.length) return refused('entry.amountInvalid')
  if (sumOf(amounts.map(({ debit }) => debit)) !== sumOf(amounts.map(({ credit }) => credit)))
    return refused('entry.unbalanced')
  if (amounts.some(({ memo }) => memo && [...memo].length > 200)) return refused('entry.memoLength')
  return { ok: true as const, date, description, lines: amounts }
}

type Version = { entry: string; version: number; description: string; cancelled: boolean; saved_by: string }
export type Line = {
  account_id: string
  debit: string
  credit: string
  memo: string | null
  asset_id: string | null
  /** In the currency of its account when that is not the one of the books; a rate and a day only for a purchase. */
  foreign_amount: string | null
  rate: string | null
  bought_on: string | null
}

async function storeVersion(trx: Transaction<DB>, { entry, ...version }: Version, date: string, lines: Line[]) {
  const { id: version_id } = await trx
    .insertInto('books_entry_versions')
    .values({ entry_id: entry, entry_date: date, ...version })
    .returning('id')
    .executeTakeFirstOrThrow()
  await trx
    .insertInto('books_lines')
    .values(lines.map((line, position) => ({ ...line, version_id, position })))
    .execute()
}

type NewEntry = {
  taxpayer: string
  /** The user it is stored under. */
  by: string
  description: string
  date: string
  lines: Line[]
  /** Whether a closing makes it. */
  carried?: boolean
}

/** Stores a new entry with the next number and returns its id. The caller has checked it and holds the lock. */
export async function storeEntry(trx: Transaction<DB>, entry: NewEntry) {
  const { taxpayer, by, description, date, lines, carried = false } = entry
  const { number } = await trx
    .selectFrom('books_entries')
    .select(sql<number>`coalesce(max(number), 0) + 1`.as('number'))
    .where('taxpayer_id', '=', taxpayer)
    .executeTakeFirstOrThrow()
  const { id } = await trx
    .insertInto('books_entries')
    .values({ taxpayer_id: taxpayer, number, current_version: 1, created_by: by, carried })
    .returning('id')
    .executeTakeFirstOrThrow()
  await storeVersion(trx, { entry: id, version: 1, description, cancelled: false, saved_by: by }, date, lines)
  return id
}

const currentOf = (trx: Transaction<DB>, entry: string) =>
  trx
    .selectFrom('books_entries')
    .innerJoin('books_entry_versions', (join) =>
      join.onRef('entry_id', '=', 'books_entries.id').onRef('version', '=', 'current_version')
    )
    .select(['books_entry_versions.id', 'version', 'description', 'cancelled', 'carried'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('books_entries.id', '=', entry)
    .executeTakeFirstOrThrow()

const currentLinesOf = (trx: Transaction<DB>, version: string) =>
  trx
    .selectFrom('books_lines')
    .select(['account_id', 'debit', 'credit', 'memo', 'position', 'asset_id', 'foreign_amount'])
    .select(sql<string | null>`trim_scale(rate)::text`.as('rate'))
    .select(sql<string | null>`bought_on::text`.as('bought_on'))
    .where('version_id', '=', version)
    .orderBy('position')
    .execute()

/** The accounts on the version the signed-in user is about to replace. */
const accountsOn = async (entry: string, version: number) =>
  (await linesOf(entry)).filter((line) => line.version === version).map(({ account }) => account)

/** A line's asset as it is asked for: absent when nobody asked, and then the one the line had is kept. */
type AskedAsset = string | AssetRecord | null | undefined

/** The asset asked for on each line, or a refusal. `accounts` holds every account named on a line. */
async function readAssets({ taxpayer, lines }: EntryFields, accounts: Map<string, Account>) {
  const isNew = (asset: LineFields['asset']) => typeof asset === 'object' && asset !== null
  const seesAssets = await can('assets.asset.view', { taxpayer })
  const makesOne = lines.some(({ asset }) => isNew(asset))
  if (makesOne && !(seesAssets && (await can('assets.asset.create', { taxpayer })))) return refused('denied')

  // Access may have been taken back while the form was open: what it holds then counts as not sent.
  const sent = lines.map(({ asset }) => (seesAssets ? asset : undefined))
  const known = new Set(sent.some(Boolean) ? (await assetsOf(taxpayer)).map(({ id }) => id) : [])
  if (sent.some((asset) => typeof asset === 'string' && !known.has(asset))) return refused('denied')

  const day = makesOne ? today((await ownerOf(taxpayer))!.zone) : ''
  const asked: AskedAsset[] = []
  for (const [index, asset] of sent.entries()) {
    if (asset === null || asset === undefined) {
      asked.push(asset)
      continue
    }
    const account = accounts.get(lines[index].account)
    if (account && !takesAsset(account)) return refused('entry.assetInvalid')
    if (typeof asset === 'string') {
      asked.push(asset)
      continue
    }
    const read = readRecord(asset, day)
    if (!read.ok) return refused('entry.assetInvalid')
    asked.push(read.record)
  }
  return { ok: true as const, asked }
}

/** What saving needs to know before the lock, or why the signed-in user may not save these fields. */
async function maySave(fields: EntryFields) {
  const { taxpayer, entry } = fields
  const refusal = await closed(taxpayer)
  if (refusal) return refusal
  // Every permission is asked before the lock: the check uses a connection of its own.
  if (!(await can(entry === undefined ? 'books.entry.create' : 'books.entry.edit', { taxpayer })))
    return refused('denied')
  const based = entry === undefined ? undefined : await visibleEntry(taxpayer, entry)
  if (based === null) return refused('denied')
  const replaced = based ? await accountsOn(based.id, based.version) : []
  const postable = new Map((await postableAccounts(taxpayer)).map((account) => [account.id, account]))
  const named = fields.lines.map(({ account }) => account).filter(Boolean)
  if (![...named, ...replaced].every((id) => postable.has(id))) return refused('denied')
  const assets = await readAssets(fields, postable)
  if (!assets.ok && assets.error === 'denied') return assets
  return { ok: true as const, based, replaced, postable, named, assets }
}

const viewableIds = async (taxpayer: string) => new Set((await viewableAccounts(taxpayer)).map(({ id }) => id))

/** Stores a new entry, or a new version of one. A cancelled entry that is saved again counts again. */
export async function saveEntry(fields: EntryFields): Promise<Saved> {
  const { taxpayer } = fields
  const user = await requireUser()
  const may = await maySave(fields)
  if (!may.ok) return may
  const { based, replaced, postable, named, assets } = may
  const read = readFields(fields, postable)
  if (!read.ok) return read
  if (!assets.ok) return assets
  const viewable = await viewableIds(taxpayer)
  const { date, description } = read

  return db.transaction().execute(async (trx) => {
    if ((await lockBooks(trx, taxpayer)).isClosed) return refused('closed')
    const before = new Map<number, string | null>()
    // The permissions were asked for the accounts of `based.version`, so that one must still be the current one.
    if (based) {
      const { id, version, carried } = await currentOf(trx, based.id)
      if (carried) return refused('entry.carried')
      if (version !== based.version || version !== fields.version) return refused('entry.stale')
      for (const { position, asset_id } of await currentLinesOf(trx, id)) before.set(position, asset_id)
      const positions = fields.lines.flatMap(({ position }) => position ?? [])
      if (new Set(positions).size < positions.length || !positions.every((position) => before.has(position)))
        return refused('denied')
    }
    const accounts = await trx
      .selectFrom('books_accounts')
      .select(['id', 'archived_at', 'currency'])
      .where('id', 'in', named)
      .execute()
    if (accounts.length < new Set(named).size) return refused('denied')
    if (accounts.some(({ id, archived_at }) => archived_at && !replaced.includes(id)))
      return refused('account.archived')
    // The currency of the books may have been corrected since, and that of the account with it.
    if (accounts.some(({ id, currency }) => currency !== postable.get(id)!.currency))
      return refused('entry.foreignInvalid')
    const refusal = await checkMoves(trx, taxpayer, { entry: based?.id, date, lines: read.lines, viewable })
    if (refusal) return refusal

    // Lines that hold the same new asset make it once.
    const made = new Map<string, string>()
    const lines: Line[] = []
    for (const [index, line] of read.lines.entries()) {
      let asset = assets.asked[index]
      if (asset === undefined) {
        const kept = before.get(fields.lines[index].position ?? -1) ?? null
        asset = takesAsset(postable.get(line.account_id)!) ? kept : null
      }
      if (asset !== null && typeof asset === 'object') {
        const key = JSON.stringify(asset)
        const id = made.get(key) ?? (await addAsset(trx, taxpayer, user.id, asset))
        made.set(key, id)
        asset = id
      }
      lines.push({ ...line, asset_id: asset })
    }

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
    return { ok: true, entry: await storeEntry(trx, { taxpayer, by: user.id, description, date, lines }) }
  })
}

export type WorkedOut = { ok: true; values: (string | null)[] } | Extract<Answer, { ok: false }>

/**
 * The value of each line that is moved in or goes out, as saving would accept it now, and null for any other line. It
 * stores nothing, and who may not save the entry is refused.
 */
export async function workOut(fields: EntryFields): Promise<WorkedOut> {
  await requireUser()
  const { taxpayer, date } = fields
  const may = await maySave(fields)
  if (!may.ok) return may
  if ((await booksOf(taxpayer))?.closed) return refused('closed')
  if (!isDay(date)) return refused('entry.dateInvalid')
  const read = readForeign(fields, may.postable)
  if (!read.ok) return read
  const moves = read.foreign.map((one, index): Move | null => {
    if (!one) return null
    const value = one.what === 'bought' ? valueAt(one.amount, one.rate!)! : '0.00'
    return { ...one, account: fields.lines[index].account, value }
  })
  const values = await valuesOf(db, taxpayer, { entry: may.based?.id, date, moves })
  return values ? { ok: true, values } : refused('entry.foreignShort')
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
  const viewable = await viewableIds(taxpayer)

  return db.transaction().execute(async (trx) => {
    if ((await lockBooks(trx, taxpayer)).isClosed) return refused('closed')
    const current = await currentOf(trx, entry)
    if (current.carried) return refused('entry.carried')
    if (current.cancelled) return { ok: true, entry }
    if (current.version !== based.version || current.version !== opened) return refused('entry.stale')
    const { description, date } = current
    const version = current.version + 1
    const lines = await currentLinesOf(trx, current.id)
    const refusal = await checkMoves(trx, taxpayer, { entry, date, lines: null, viewable })
    if (refusal) return refusal
    await trx.updateTable('books_entries').set({ current_version: version }).where('id', '=', entry).execute()
    await storeVersion(trx, { entry, version, description, cancelled: true, saved_by: user.id }, date, lines)
    return { ok: true, entry }
  })
}

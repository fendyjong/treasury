import type { DB } from '@/db/types'
import { Kysely, PostgresDialect, sql, type Transaction } from 'kysely'
import { Pool } from 'pg'
import { beforeEach, expect, test, vi } from 'vitest'
import { addAccount, giveAccount, removeAccount } from './accounts'
import { agreeToCombining, endCombining, proposeCombining } from './combining'
import { cancelEntry, saveEntry } from './entries'
import { lockBooks, openBooks } from './ledger'
import {
  accountId,
  addForeignCash,
  addPrivateCash,
  buy,
  carry,
  enterForeign,
  fieldsOf,
  foreignFields,
  openBooksOfKeeper,
  openSecond,
  out,
} from './test-support'

// Two connections: a permission asked while the books are locked would wait for one that never comes free.
vi.mock('@/db/client', () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 })
  return { db: new Kysely<DB>({ dialect: new PostgresDialect({ pool }) }) }
})
vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

// A connection that never comes free shows as a timeout, so it is not waited for long.
vi.setConfig({ testTimeout: 10_000, hookTimeout: 10_000 })

let taxpayer: string
let keeper: string
let household: string

beforeEach(async () => {
  ;({ household, taxpayer, keeper } = await openBooksOfKeeper())
})

const sale = (code = '4000') =>
  fieldsOf(taxpayer, '2026-03-01', [
    ['1000', 5],
    [code, -5],
  ])
const { db } = await import('@/db/client')
const { addAbleUser, addGrant, addHousehold, addUser, signInAs } = await import('@/modules/access/test-support')
const numbers = async () =>
  (await db.selectFrom('books_entries').select('number').orderBy('number').execute()).map(({ number }) => number)

test('ten entries saved at once are all stored, each with its own number', async () => {
  const fields = await sale()
  const answers = await Promise.all(Array.from({ length: 10 }, () => saveEntry(fields)))
  expect(answers.every(({ ok }) => ok)).toBe(true)
  expect(await numbers()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
})

test('an account removed while entries are saved on it is archived, or the entries are refused', async () => {
  const [fields, id] = [await sale('4100'), await accountId(taxpayer, '4100')]
  const [removed, ...saved] = await Promise.all([
    removeAccount(taxpayer, id),
    ...Array.from({ length: 6 }, () => saveEntry(fields)),
  ])
  expect(removed).toEqual({ ok: true })
  const stored = saved.filter(({ ok }) => ok).length
  for (const answer of saved) if (!answer.ok) expect(['denied', 'account.archived']).toContain(answer.error)
  expect(await numbers()).toHaveLength(stored)
  const left = await db.selectFrom('books_accounts').select('archived_at').where('id', '=', id).execute()
  if (stored > 0) expect(left[0].archived_at).not.toBeNull()
  else expect(left).toEqual([])
})

test('removing an account waits for the books, and then sees the line that was put on it', async () => {
  const id = await accountId(taxpayer, '4100')
  let answered = false
  const removed = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const removing = removeAccount(taxpayer, id).finally(() => (answered = true))
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => answered || (await isWaiting.execute(trx)).rows.length > 0, 5000)
    expect(answered).toBe(false)

    const { id: entry_id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: taxpayer, number: 1, current_version: 1, created_by: keeper })
      .returning('id')
      .executeTakeFirstOrThrow()
    const { id: version_id } = await trx
      .insertInto('books_entry_versions')
      .values({ entry_id, version: 1, entry_date: '2026-03-01', description: 'Contoh', saved_by: keeper })
      .returning('id')
      .executeTakeFirstOrThrow()
    await trx.insertInto('books_lines').values({ version_id, position: 0, account_id: id, credit: 5 }).execute()
    // In an object, or the transaction would wait for the answer that waits for the transaction.
    return { removing }
  })
  expect(await removed.removing).toEqual({ ok: true })
  const left = await db.selectFrom('books_accounts').select('archived_at').where('id', '=', id).execute()
  expect(left).toEqual([{ archived_at: expect.any(Date) }])
})

test('a currency corrected together with the first entry is made before it, or refused', async () => {
  const fields = await sale()
  const [opened, saved] = await Promise.all([openBooks(taxpayer, 'AUD'), saveEntry(fields)])
  expect(saved.ok).toBe(true)
  const { currency } = await db.selectFrom('books_ledgers').select('currency').executeTakeFirstOrThrow()
  expect([opened, currency]).toEqual(opened.ok ? [{ ok: true }, 'AUD'] : [{ ok: false, error: 'denied' }, 'IDR'])
})

test('two accounts added at once with one code: one is told that it is used', async () => {
  const account = {
    code: '1300',
    name: 'Contoh',
    flow: 'operating',
    type: 'asset',
    isCash: false,
    owner: '',
    currency: '',
  }
  const answers = await Promise.all([addAccount(taxpayer, account), addAccount(taxpayer, account)])
  expect(answers).toContainEqual({ ok: true })
  expect(answers).toContainEqual({ ok: false, error: 'accounts.codeTaken' })
})

test('entries saved while the books close are carried, or refused; none is left behind', async () => {
  const into = await openSecond(keeper, household)
  const fields = { ...(await sale()), date: '2025-03-01' }
  const save = () => saveEntry(fields)
  const before = await save()
  expect(before).toMatchObject({ ok: true })
  const [first, second, closing, ...rest] = await Promise.all([
    save(),
    save(),
    carry(taxpayer, into, keeper),
    ...Array.from({ length: 6 }, save),
  ])
  expect(closing).toEqual({ ok: true })
  const saved = [before, first, second, ...rest]
  for (const answer of saved) if (!answer.ok) expect(answer.error).toBe('closed')
  const stored = saved.filter(({ ok }) => ok).length
  const cashOf = async (of: string) => {
    const { sum } = await db
      .selectFrom('books_lines')
      .select(({ fn }) => fn.coalesce(fn.sum<string>(sql`debit - credit`), sql<string>`0.00`).as('sum'))
      .where('account_id', '=', await accountId(of, '1000'))
      .executeTakeFirstOrThrow()
    return Number(sum)
  }
  expect([await cashOf(taxpayer), await cashOf(into)]).toEqual([0, 5 * stored])
})

test('an entry that waited while the books closed is refused', async () => {
  const into = await openSecond(keeper, household)
  const fields = { ...(await sale()), date: '2025-03-01' }
  const { saving } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const saving = saveEntry(fields)
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => (await isWaiting.execute(trx)).rows.length > 0, 5000)
    await trx
      .updateTable('books_ledgers')
      .set({ closed_on: '2025-12-31', carried_into: into })
      .where('taxpayer_id', '=', taxpayer)
      .execute()
    return { saving }
  })
  expect(await saving).toEqual({ ok: false, error: 'closed' })
  expect(await numbers()).toEqual([])
})

test('the lock keeps a second holder out, and not a look at whether the books name a user', async () => {
  const lock = (mode: string) =>
    sql`select from books_ledgers where taxpayer_id = ${taxpayer} for ${sql.raw(mode)} nowait`.execute(db)
  await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    // The database asks for this when a user who opened the books is removed.
    await lock('key share')
    await expect(lock('no key update')).rejects.toThrow('could not obtain lock')
    await expect(lock('share')).rejects.toThrow('could not obtain lock')
  })
})

test('of two entries saved at once that use the same purchase one is stored', async () => {
  await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '60', '840000'), ['5000', 840000]])
  const answers = await Promise.all([saveEntry(fields), saveEntry(fields)])
  expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
  expect(answers).toContainEqual({ ok: false, error: 'entry.foreignShort' })
  expect(await numbers()).toEqual([1, 2])
})

test('a purchase cancelled while it is used is kept, or the entry that uses it is refused', async () => {
  await addForeignCash(taxpayer, keeper)
  const bought = await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const fields = await foreignFields(taxpayer, '2026-03-01', [out('1010', '60', '840000'), ['5000', 840000]])
  const [cancelled, saved] = await Promise.all([cancelEntry(taxpayer, bought, 1), saveEntry(fields)])
  expect([cancelled.ok, saved.ok].toSorted()).toEqual([false, true])
  expect([cancelled, saved]).toContainEqual(
    cancelled.ok
      ? { ok: false, error: 'entry.foreignShort' }
      : { ok: false, error: 'entry.foreignUsed', values: { number: '2' } }
  )
})

test('an account that loses its currency while foreign money is saved on it takes none', async () => {
  const id = await addForeignCash(taxpayer, keeper)
  const fields = await foreignFields(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const { saving } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const saving = saveEntry(fields)
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => (await isWaiting.execute(trx)).rows.length > 0, 5000)
    await trx.updateTable('books_accounts').set({ currency: null }).where('id', '=', id).execute()
    return { saving }
  })
  expect(await saving).toEqual({ ok: false, error: 'entry.foreignInvalid' })
  expect(await numbers()).toEqual([])
})

/** Gives an account away while `meanwhile` holds the row of the new owner, or the books, and gives the answer. */
async function giveWhile(
  id: string,
  to: string,
  lock: 'to' | 'books',
  meanwhile: (trx: Transaction<DB>) => Promise<unknown>
) {
  const { giving } = await db.transaction().execute(async (trx) => {
    if (lock === 'books') await lockBooks(trx, taxpayer)
    else await trx.selectFrom('users').select('id').where('id', '=', to).forUpdate().execute()
    let answered = false
    const giving = giveAccount(taxpayer, id, to).finally(() => (answered = true))
    const isWaiting = sql`select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`
    await vi.waitUntil(async () => answered || (await isWaiting.execute(trx)).rows.length > 0, 5000)
    expect(answered).toBe(false)
    await meanwhile(trx)
    return { giving }
  })
  return giving
}

test('giving an account away waits for what happens to the people in it, and then refuses', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const heir = await addAbleUser(household)
  const id = await addPrivateCash(taxpayer, gone)
  const viewer = await addUser(await addHousehold())
  const record = { record_kind: 'books.account', record_id: id }
  await addGrant({ to_user_id: viewer, given_by: gone, taxpayer_id: taxpayer, ...record }, ['books.account.view'])
  const setUser =
    (user: string, set: { switched_off_at?: Date | null; household_id?: string }) => (trx: Transaction<DB>) =>
      trx.updateTable('users').set(set).where('id', '=', user).execute()
  const isStill = async (owner: string) => {
    const left = await db.selectFrom('books_accounts').select('owner_user_id').where('id', '=', id).execute()
    expect(left).toEqual([{ owner_user_id: owner }])
    expect(await db.selectFrom('access_grants').select('id').execute()).toHaveLength(1)
  }
  const denied = { ok: false, error: 'denied' }

  const leaving = await addAbleUser(household)
  expect(await giveWhile(id, leaving, 'to', setUser(leaving, { switched_off_at: new Date() }))).toEqual(denied)
  const moving = await addAbleUser(household)
  const elsewhere = await addHousehold()
  expect(await giveWhile(id, moving, 'to', setUser(moving, { household_id: elsewhere }))).toEqual(denied)
  await isStill(gone)

  const staying = await addAbleUser(household)
  expect(await giveWhile(id, staying, 'books', setUser(gone, { switched_off_at: null }))).toEqual(denied)
  await isStill(gone)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', gone).execute()

  // A successor takes it after it was read under the lock.
  const passOn = (trx: Transaction<DB>) =>
    trx.updateTable('books_accounts').set({ owner_user_id: heir }).where('id', '=', id).execute()
  expect(await giveWhile(id, staying, 'to', passOn)).toEqual(denied)
  await isStill(heir)
})

test('a keeper who moves away with the books meanwhile is not given an account in them', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const id = await addPrivateCash(taxpayer, gone)
  const viewer = await addUser(await addHousehold())
  const record = { record_kind: 'books.account', record_id: id }
  await addGrant({ to_user_id: viewer, given_by: gone, taxpayer_id: taxpayer, ...record }, ['books.account.view'])
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  const household_id = await addHousehold()
  await signInAs(await addAbleUser(household))
  // The move is stored before the new owner is looked up.
  const answer = await giveWhile(id, keeper, 'books', async (trx) => {
    await trx.updateTable('users').set({ household_id }).where('id', '=', keeper).execute()
    await trx.updateTable('taxpayers').set({ household_id }).where('id', '=', taxpayer).execute()
  })
  expect(answer).toEqual({ ok: false, error: 'denied' })
  const left = await db.selectFrom('books_accounts').select('owner_user_id').where('id', '=', id).execute()
  expect(left).toEqual([{ owner_user_id: gone }])
  expect(await db.selectFrom('access_grants').select('id').execute()).toHaveLength(1)
})

test('nothing of combining asks for another connection while the books are locked', async () => {
  const other = await openSecond(keeper, household)
  await enterForeign(taxpayer, '2025-03-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  const accounts = new Map([[await accountId(taxpayer, '1000'), await accountId(other, '1000')]])
  const picks = { to: other, from: taxpayer, year: '2025', accounts, result: await accountId(other, '3000') }
  const proposals = await Promise.all([1, 2, 3].map(() => proposeCombining(picks)))
  expect(proposals.every(({ ok }) => ok)).toBe(true)
  const { id } = await db
    .selectFrom('books_combinings')
    .select('id')
    .where('ended_as', 'is', null)
    .executeTakeFirstOrThrow()
  const answers = await Promise.all([1, 2, 3].map(() => agreeToCombining(id)))
  expect(answers.filter(({ ok }) => ok)).toHaveLength(1)
  expect(await endCombining(id)).toEqual({ ok: false, error: 'combine.over' })
})

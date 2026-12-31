import { db } from '@/db/client'
import {
  addAbleUser,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  signInAs,
} from '@/modules/access/test-support'
import { makeAsset } from '@/modules/assets/test-support'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { combinable, proposeCombining, toPick } from './combining'
import { openBooks } from './ledger'
import { accountId, carry, enter, openBooksOfKeeper, openSecond } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
/** The keeper of the books that close, the keeper of those that go on, and an admin who keeps neither. */
let budi: string
let citra: string
let ani: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper: budi, taxpayer: old } = await openBooksOfKeeper())
  ani = await addAbleUser(household, { display_name: 'Ani Contoh' })
  citra = await addAbleUser(household, { display_name: 'Citra Contoh', role: 'manager' })
  await db.updateTable('users').set({ role: 'manager', password_hash: 'set' }).where('id', '=', budi).execute()
  // Cash 7,765,543.42, equity 7,654,321.09 and a result of 111,222.33.
  await move(old, '2025-01-01', '1000', '3000', 7654321.09)
  await move(old, '2025-02-01', '1000', '4000', 111222.33)
  await signInAs(citra)
  next = await openSecond(citra, household)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const refused = (error: string) => ({ ok: false, error })
const denied = refused('denied')
const move = (of: string, date: string, debit: string, credit: string, amount: number) =>
  enter(of, date, [
    [debit, amount],
    [credit, -amount],
  ])
/** The figures above as they could stand in an answer. */
const FIGURES = /7654321|7765543|111222/

/** Each account of the old books to the one with its code. */
async function sameCodes(from = old, to = next) {
  const { rows } = await sql<{ from: string; to: string }>`
    select one.id as from, other.id as to from books_accounts one join books_accounts other using (code)
    where one.taxpayer_id = ${from} and other.taxpayer_id = ${to}`.execute(db)
  return new Map(rows.map(({ from, to }) => [from, to]))
}
/** Proposes as the signed-in user. */
const propose = async (more: Partial<Parameters<typeof proposeCombining>[0]> = {}) =>
  proposeCombining({
    from: old,
    to: next,
    year: '2025',
    accounts: await sameCodes(),
    result: await accountId(next, '3000'),
    ...more,
  })
/** Everything a proposal or a closing could write. */
async function everything() {
  const tables = ['books_combinings', 'books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines', 'assets', 'asset_versions', 'access_events'] // prettier-ignore
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
const combinings = () =>
  db
    .selectFrom('books_combinings')
    .select(['id', 'proposed_by', 'agreed_by', 'ended_as', 'ended_by', 'accounts', 'result_account_id', 'held'])
    .select(sql<string>`day::text`.as('day'))
    .orderBy('created_at')
    .execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id as actor', 'detail']).orderBy('id').execute()

test('books to combine: open ones of other persons in the household and the currency, for the keeper alone', async () => {
  const business = await addTaxpayerOf(budi, household, 'Usaha Contoh')
  await openBooks(business, 'IDR')
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', business).execute()
  await openBooks(await addTaxpayerOf(budi, household, 'Dolar Contoh'), 'AUD')
  await addTaxpayerOf(budi, household, 'Belum Contoh')
  const gone = await openSecond(budi, household, 'Tutup Contoh')
  expect(await carry(gone, old, budi)).toEqual({ ok: true })
  expect(await combinable(next)).toEqual([{ id: old, name: 'Toko Contoh' }])
  for (const none of [old, business, gone, 'x', randomUUID()]) expect(await combinable(none)).toEqual([])

  // Neither an admin nor a reader keeps these books, and nobody of another household does.
  const reader = await addAbleUser(household, { role: 'reader' })
  for (const user of [ani, budi, reader]) {
    await signInAs(user)
    expect(await combinable(next)).toEqual([])
    expect(await toPick(next, old, '2025')).toEqual(denied)
    expect(await propose()).toEqual(denied)
  }
  // The keeper of a business is offered nothing for it either.
  await signInAs(budi)
  expect(await combinable(business)).toEqual([])
})

test('a keeper outside the household is offered nothing they may not read, and nobody signed in is sent away', async () => {
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  const far = await addUser(household_id)
  await db.updateTable('taxpayers').set({ keeper_user_id: far }).where('id', '=', next).execute()
  await signInAs(far)
  expect(await combinable(next)).toEqual([])
  expect(await propose()).toEqual(denied)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', far).execute()
  await expect(propose()).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const step of [() => combinable(next), () => toPick(next, old, '2025'), () => propose()])
    await expect(step()).rejects.toThrow('redirect to /sign-in')
  expect(await combinings()).toEqual([])
})

test('the page to pick on gets each account once and what can take it over, and no amount', async () => {
  const asset = await makeAsset(old, budi)
  const [fixed, cash] = [await accountId(old, '1500'), await accountId(old, '1000')]
  // Two lines on one account: one names an asset.
  await signInAs(budi)
  await move(old, '2025-03-01', '1500', '1000', 5)
  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('books_entries')
      .values({ taxpayer_id: old, number: 90, current_version: 1, created_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const version = await trx
      .insertInto('books_entry_versions')
      .values({ entry_id: id, version: 1, entry_date: '2025-03-02', description: 'Contoh', saved_by: budi })
      .returning('id')
      .executeTakeFirstOrThrow()
    const line = { version_id: version.id, memo: null }
    await trx
      .insertInto('books_lines')
      .values([
        { ...line, position: 1, account_id: fixed, debit: '7.00', credit: '0.00', asset_id: asset },
        { ...line, position: 2, account_id: cash, debit: '0.00', credit: '7.00' },
      ])
      .execute()
  })
  await db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('id', '=', await accountId(next, '1600'))
    .execute()

  await signInAs(citra)
  const picks = await toPick(next, old, '2025')
  if (!picks.ok) throw new Error(picks.error)
  const codes = (some: { code: string }[] | null) => some?.map(({ code }) => code)
  expect(picks.accounts.map(({ code, options }) => [code, codes(options)])).toEqual([
    ['1000', ['1000', '1100']],
    ['1500', ['1200', '1500']],
    ['3000', ['3000']],
  ])
  expect(codes(picks.equity)).toEqual(['3000'])
  const { options, ...first } = picks.accounts[0]
  const shown = { type: 'asset', is_cash: true, flow: 'operating', tax_line: null, currency: null }
  expect(first).toEqual({ id: cash, code: '1000', name: 'Cash', ...shown })
  expect(options[0]).toEqual({ id: await accountId(next, '1000'), code: '1000', name: 'Cash', ...shown })
  expect(JSON.stringify(picks)).not.toMatch(FIGURES)
})

test('without a result there is nothing to pick for it, and a refusal of the closing is the answer', async () => {
  await signInAs(budi)
  await move(old, '2025-04-01', '4000', '3000', 111222.33)
  await signInAs(citra)
  expect(await toPick(next, old, '2025')).toMatchObject({ ok: true, equity: null })
  // An account that is picked all the same is not kept.
  expect(await propose()).toMatchObject({ ok: true })
  expect(await combinings()).toMatchObject([{ result_account_id: null }])
  expect(await toPick(next, old, '2024')).toEqual(refused('closing.later'))
  for (const year of ['2999', '', 'x', '2025-12-31'])
    expect(await toPick(next, old, year)).toEqual(refused('closing.day'))
})

test('a proposal is stored with the picks that are needed, and the books stay as they were', async () => {
  await makeAsset(old, budi)
  const books = async () => JSON.parse(await everything()).slice(1, -1)
  const before = await books()
  const answer = await propose({ accounts: new Map([...(await sameCodes()), ['x', 'y']]) })
  if (!answer.ok) throw new Error(answer.error)
  expect(await books()).toEqual(before)
  const [cash, equity] = [await accountId(old, '1000'), await accountId(old, '3000')]
  const [{ held, ...stored }, ...others] = await combinings()
  expect(others).toEqual([])
  expect(stored).toEqual({
    id: answer.id,
    day: '2025-12-31',
    proposed_by: citra,
    agreed_by: [],
    ended_as: null,
    ended_by: null,
    accounts: { [cash]: await accountId(next, '1000'), [equity]: await accountId(next, '3000') },
    result_account_id: await accountId(next, '3000'),
  })
  expect(JSON.parse(held)).toEqual({
    lines: [
      { account: cash, asset: null, amount: '7765543.42' },
      { account: equity, asset: null, amount: '-7654321.09' },
    ].sort((one, other) => (one.account < other.account ? -1 : 1)),
    result: '111222.33',
    assets: [expect.any(String)],
  })
  expect(await events()).toEqual([
    {
      kind: 'combining_proposed',
      actor: citra,
      detail: { from: old, to: next, day: '2025-12-31', combining: answer.id },
    },
  ])
})

test('what the closing would refuse is refused at the proposal, and nothing is stored', async () => {
  const refuses = async (error: string, more: Parameters<typeof propose>[0] = {}) => {
    await signInAs(citra)
    const before = await everything()
    expect(await propose(more)).toEqual(refused(error))
    expect(await everything()).toBe(before)
  }
  const cash = await accountId(old, '1000')
  const picks = await sameCodes()
  await refuses('closing.picked', { accounts: new Map([...picks].filter(([from]) => from !== cash)) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, 'x']]) })
  await refuses('closing.picked', { accounts: new Map([...picks, [cash, await accountId(next, '1500')]]) })
  await refuses('closing.picked', { result: null })
  await refuses('closing.day', { year: '2999' })
  await refuses('closing.later', { year: '2024' })
  await db.updateTable('books_accounts').set({ private: true }).where('id', '=', cash).execute()
  await refuses('closing.private')
})

test('a trial that fails half-way changes nothing, and the log says why', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    expect(await propose()).toEqual(refused('combine.failed'))
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(logged.mock.calls.flat().join(' ')).toContain('never_closed')
})

test('a new proposal for the same old books takes the place of the open one', async () => {
  expect(await propose()).toMatchObject({ ok: true })
  expect(await propose()).toMatchObject({ ok: true })
  expect((await combinings()).map(({ ended_as, ended_by }) => [ended_as, ended_by])).toEqual([
    ['replaced', citra],
    [null, null],
  ])
})

test('two proposals at one moment leave one open', async () => {
  const both = await Promise.all([propose(), propose()])
  expect(both).toMatchObject([{ ok: true }, { ok: true }])
  expect((await combinings()).filter(({ ended_as }) => ended_as === null)).toHaveLength(1)
})

test('a household that changes while the proposal waits for the books is seen under the lock', async () => {
  const accounts = await sameCodes()
  const result = await accountId(next, '3000')
  const { household_id } = await db
    .selectFrom('users')
    .select('household_id')
    .where('username', '=', 'siti')
    .executeTakeFirstOrThrow()
  let waiting: ReturnType<typeof propose> | undefined
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', 'in', [old, next]).forUpdate().execute()
    waiting = propose({ accounts, result })
    await connectionsWait(1)
    await trx.updateTable('taxpayers').set({ household_id }).where('id', '=', old).execute()
  })
  expect(await waiting).toEqual(denied)
  expect(await combinings()).toEqual([])
})

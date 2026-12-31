import { db } from '@/db/client'
import { proposeSwitch } from '@/modules/access/request-kinds'
import { settle } from '@/modules/access/requests'
import { addAbleUser, addGrant, addHousehold, passDays, signInAs } from '@/modules/access/test-support'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { ledgerOf, storedAccount } from './accounts'
import { entryOf, journalOf, saveEntry } from './entries'
import { booksToEnter } from './ledger'
import { balanceSheet, cashFlow, hiddenFrom, profitLoss } from './reports'
import { accountId, addPrivateCash, closeIntoOther, enter, fieldsOf, openBooksOfKeeper } from './test-support'
import { hiddenCount, mayEnter, viewableAccounts } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const EVERYTHING = [
  'books.account.post',
  'books.account.view',
  'books.entry.create',
  'books.entry.edit',
  'books.entry.view',
  'books.report.view',
]

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  await addPrivateCash(taxpayer, owner)
  for (const user of [owner, other])
    await addGrant({ to_user_id: user, given_by: keeper, taxpayer_id: taxpayer }, EVERYTHING)
  await signInAs(owner)
})

const numbers = async () => (await journalOf(taxpayer, {}, 1)).entries.map(({ number }) => number)
const ledger = async (code: string) => {
  const account = (await storedAccount(taxpayer, await accountId(taxpayer, code)))!
  return (await ledgerOf(account, {}, 1)).lines.map(({ number, balance, visible }) => [number, balance, visible])
}
const year = { from: '2026-01-01', to: '2026-12-31' }

test('an entry on a private account is seen by its owner alone, and the reports of the others still balance', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 100],
    ['4000', -100],
  ])
  await enter(taxpayer, '2026-03-02', [
    ['1900', 7],
    ['4000', -7],
  ])
  expect(await numbers()).toEqual([2, 1])
  expect(await hiddenCount({ taxpayer })).toBe(0)
  expect((await balanceSheet(taxpayer, year.to))!.asset.total).toBe('107.00')

  for (const user of [keeper, other]) {
    await signInAs(user)
    expect(await numbers()).toEqual([1])
    expect(await ledger('4000')).toEqual([[1, '100.00', true]])
    expect(await hiddenCount({ taxpayer })).toBe(1)
    const sheet = (await balanceSheet(taxpayer, year.to))!
    expect([sheet.asset.total, sheet.liability.total, sheet.equity.total]).toEqual(['100.00', '0.00', '100.00'])
    expect((await profitLoss(taxpayer, year))!.result).toBe('100.00')
    expect(await cashFlow(taxpayer, year)).toMatchObject({ start: '0.00', netChange: '100.00', end: '100.00' })
  }
})

test('a transfer from the private account shows on the other cash account, without naming the private one', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['1900', -5],
  ])
  await signInAs(other)
  expect(await numbers()).toEqual([])
  expect(await ledger('1000')).toEqual([[1, '5.00', false]])
  const cash = (await storedAccount(taxpayer, await accountId(taxpayer, '1000')))!
  expect(JSON.stringify(await ledgerOf(cash, {}, 1))).not.toContain('Kas Siti')
  expect(await ledger('1900')).toEqual([])
})

test('an entry that left the private account hides the version that was on it', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  const moved: [string, number][] = [
    ['1000', 5],
    ['4000', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-01', moved, { entry, version: 1, description: 'Pindah' }))
  expect((await entryOf(taxpayer, entry))!.versions.map(({ content }) => content?.description)).toEqual([
    'Pindah',
    'Contoh',
  ])
  await signInAs(other)
  const seen = (await entryOf(taxpayer, entry))!
  expect(seen.versions).toMatchObject([
    { version: 2, savedBy: 'Siti Contoh', content: { description: 'Pindah' } },
    { version: 1, savedBy: 'Siti Contoh', content: null },
  ])
  expect(JSON.stringify(seen)).not.toContain('Kas Siti')
})

test('hidden entries are counted by period, by account, with cash, and for each report', async () => {
  await enter(taxpayer, '2025-06-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  const cancelled = await enter(taxpayer, '2026-06-01', [
    ['1900', 6],
    ['4100', -6],
  ])
  await signInAs(other)
  const count = (more: object) => hiddenCount({ taxpayer, ...more })
  expect(await count({})).toBe(2)
  expect(await count({ from: '2026-01-01' })).toBe(1)
  expect(await count({ to: '2025-06-01' })).toBe(1)
  expect(await count({ to: '2025-05-31' })).toBe(0)
  expect(await count({ account: await accountId(taxpayer, '4100') })).toBe(1)
  expect(await count({ cashOnly: true })).toBe(2)

  const dates = { ...year, asOf: '2025-12-31' }
  expect(await hiddenFrom('balance-sheet', taxpayer, dates)).toBe(1)
  expect(await hiddenFrom('profit-loss', taxpayer, dates)).toBe(1)
  // The cash at the start rests on last year's entry.
  expect(await hiddenFrom('cash-flow', taxpayer, dates)).toBe(2)

  await db.updateTable('books_entries').set({ current_version: 2 }).where('id', '=', cancelled).execute()
  const { id } = await db
    .insertInto('books_entry_versions')
    .values({
      entry_id: cancelled,
      version: 2,
      entry_date: '2026-06-01',
      description: 'x',
      cancelled: true,
      saved_by: owner,
    })
    .returning('id')
    .executeTakeFirstOrThrow()
  const account_id = await accountId(taxpayer, '1900')
  await db.insertInto('books_lines').values({ version_id: id, position: 0, account_id, debit: 1 }).execute()
  expect(await count({})).toBe(1)
})

test('a hidden entry without cash is not counted under the cash flow', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['5000', 5],
    ['2000', -5],
  ])
  const viewer = other
  await db.deleteFrom('access_grants').where('to_user_id', '=', viewer).execute()
  await addGrant({ to_user_id: viewer, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  await signInAs(viewer)
  expect(await hiddenCount({ taxpayer })).toBe(1)
  expect(await hiddenCount({ taxpayer, cashOnly: true })).toBe(0)
})

test('a report counts what is hidden up to its last day, and the cash flow only what has cash', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await enter(taxpayer, '2026-03-02', [
    ['5000', 5],
    ['2000', -5],
  ])
  await enter(taxpayer, '2027-01-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.report.view'])
  await signInAs(other)
  const dates = { ...year, asOf: year.to }
  expect(await hiddenFrom('cash-flow', taxpayer, dates)).toBe(1)
  expect(await hiddenFrom('profit-loss', taxpayer, dates)).toBe(2)
  expect(await hiddenFrom('balance-sheet', taxpayer, dates)).toBe(2)
})

test('reports without the journal: neither stands in for the other', async () => {
  const entry = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.report.view',
    'books.account.view',
  ])
  await signInAs(other)
  expect((await profitLoss(taxpayer, year))!.result).toBe('5.00')
  expect(await numbers()).toEqual([])
  expect(await entryOf(taxpayer, entry)).toBeNull()

  await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, ['books.entry.view'])
  expect(await profitLoss(taxpayer, year)).toBeNull()
  expect(await balanceSheet(taxpayer, year.to)).toBeNull()
  expect(await cashFlow(taxpayer, year)).toBeNull()
})

test('who may enter: any action on the books, or one account to see', async () => {
  const stands = async (actions: string[], record_id?: string) => {
    await db.deleteFrom('access_grants').where('to_user_id', '=', other).execute()
    const record = record_id && { record_kind: 'books.account', record_id }
    if (actions.length)
      await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer, ...record }, actions)
    return mayEnter(taxpayer)
  }
  await signInAs(other)
  expect(await stands([])).toBe(false)
  expect(await hiddenCount({ taxpayer })).toBe(0)
  for (const action of [
    'access.taxpayer.view',
    'books.ledger.open',
    'books.entry.view',
    'books.entry.create',
    'books.entry.edit',
    'books.entry.delete',
    'books.report.view',
    'books.account.create',
  ])
    expect([action, await stands([action])]).toEqual([action, true])
  expect(await stands(['access.taxpayer.edit'])).toBe(false)
  const bank = await accountId(taxpayer, '1100')
  expect(await stands(['books.account.view'], bank)).toBe(true)
  expect((await viewableAccounts(taxpayer)).map(({ id }) => id)).toEqual([bank])
  expect(await stands(['books.account.post'], bank)).toBe(false)

  for (const id of ['', 'x', randomUUID()]) expect(await mayEnter(id)).toBe(false)
})

test('a private account passes to the successor of its owner, who finds the books', async () => {
  const account = await accountId(taxpayer, '1900')
  await enter(taxpayer, '2026-03-01', [
    ['1900', 7],
    ['4000', -7],
  ])
  const record = { record_kind: 'books.account', record_id: account }
  await addGrant({ to_user_id: other, given_by: owner, taxpayer_id: taxpayer, ...record }, ['books.account.view'])
  const viewable = async () => (await viewableAccounts(taxpayer)).map(({ id }) => id)
  await signInAs(other)
  expect(await viewable()).toContain(account)

  // Somebody of the same household may propose to switch the owner off.
  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
  const heir = await addAbleUser(await addHousehold())
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
  await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
  await signInAs(heir)
  expect(await booksToEnter()).toEqual([])
  await signInAs(keeper)
  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
  await passDays(60)
  await settle()

  expect(await storedAccount(taxpayer, account)).toMatchObject({ owner_user_id: heir, private: true })
  await signInAs(heir)
  expect(await viewable()).toEqual([account])
  expect(await ledger('1900')).toEqual([[1, '7.00', false]])
  expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
  // What the owner before gave no longer opens it.
  await signInAs(other)
  expect(await viewable()).not.toContain(account)
})

test('a private account of closed books passes to the successor of its owner too', async () => {
  const account = await accountId(taxpayer, '1900')
  await signInAs(keeper)
  await closeIntoOther(taxpayer, household, keeper)
  await db.updateTable('users').set({ household_id: household }).where('id', '=', owner).execute()
  const heir = await addAbleUser(await addHousehold())
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', 'in', [keeper, owner]).execute()
  await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', owner).execute()
  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
  await passDays(60)
  await settle()
  expect(await storedAccount(taxpayer, account)).toMatchObject({ owner_user_id: heir, private: true })
  await signInAs(heir)
  expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
})

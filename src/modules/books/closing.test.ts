import { db } from '@/db/client'
import { addGrant, addUser, signInAs } from '@/modules/access/test-support'
import { assetList } from '@/modules/assets/asset-list'
import { makeAsset, pass } from '@/modules/assets/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { setPrivate } from './accounts'
import { resultKind, takes, toCarry } from './closing'
import { cancelEntry } from './entries'
import { openBooks } from './ledger'
import { balanceSheet, cashFlow, combined, hiddenFrom, profitLoss, type Report, type Section } from './reports'
import {
  accountId,
  addPrivateCash,
  carry,
  enter,
  enterWith,
  openBooksOfKeeper,
  openSecond,
  type Lines,
} from './test-support'
import { accountsOf } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, taxpayer: old } = await openBooksOfKeeper())
  next = await openSecond(keeper, household)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const YEAR = { from: '2025-01-01', to: '2025-12-31' }
const AFTER = { from: '2026-01-01', to: '2026-12-31' }
const move = (of: string, date: string, debit: string, credit: string, amount: number) =>
  enter(of, date, [
    [debit, amount],
    [credit, -amount],
  ])

const section = ({ rows, total }: Section<unknown>) => ({
  ...Object.fromEntries(rows.map(({ account, amount }) => [account.code, amount])),
  total,
})
async function sheet(of: string, asOf: string) {
  const { asset, liability, equity, resultSoFar } = (await balanceSheet(of, asOf))!
  return { asset: section(asset), liability: section(liability), equity: section(equity), resultSoFar }
}
async function flow(of: string, period: { from: string; to: string }) {
  const { start, groups, netChange, end } = (await cashFlow(of, period))!
  return [start, ...groups.map(({ total }) => total), netChange, end]
}
/** The figures of a report over both books, by their key. */
async function together(report: Report, { from, to }: { from: string; to: string }) {
  const [{ rows }, ...others] = await combined(report, { asOf: to, from, to })
  expect(others).toEqual([])
  return Object.fromEntries(rows.map(({ key, total }) => [key, total]))
}
/** Everything a closing could write. */
async function everything() {
  const tables = ['books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines', 'assets', 'asset_versions']
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
/** The lines of the entry a closing made: code, debit, credit, memo and asset. */
async function carriedIn(of: string) {
  const lines = await db
    .selectFrom('books_entries as e')
    .innerJoin('books_entry_versions as v', 'v.entry_id', 'e.id')
    .innerJoin('books_lines as l', 'l.version_id', 'v.id')
    .innerJoin('books_accounts as a', 'a.id', 'l.account_id')
    .select(['a.code', 'l.debit', 'l.credit', 'l.memo', 'l.asset_id'])
    .where('e.taxpayer_id', '=', of)
    .where('e.carried', '=', true)
    .orderBy('l.position')
    .execute()
  return lines.map(({ code, debit, credit, memo, asset_id }) => [code, debit, credit, memo, asset_id])
}

/** Two years with cash, a loan, equity, income, expenses, land with a cost, a motor that was sold, and a bicycle. */
async function twoYears() {
  const [land, motor, bicycle] = [
    await makeAsset(old, keeper, { name: 'Tanah Contoh' }),
    await makeAsset(old, keeper, { name: 'Motor Contoh' }),
    await makeAsset(old, keeper, { name: 'Sepeda Contoh' }),
  ]
  await move(old, '2024-01-01', '1000', '3000', 1000)
  await move(old, '2024-03-01', '1000', '4000', 500)
  await move(old, '2024-04-01', '5000', '1000', 200)
  await enterWith(old, '2024-05-01', [['1500', 300, land], ['1000', -300]]) // prettier-ignore
  await move(old, '2024-06-01', '1000', '2500', 400)
  await enterWith(old, '2024-07-01', [['1500', 120, motor], ['1000', -120]]) // prettier-ignore
  await enterWith(old, '2025-02-01', [['1000', 150], ['1500', -120, motor], ['4100', -30]]) // prettier-ignore
  await move(old, '2025-03-01', '1000', '4000', 250)
  await move(old, '2025-04-01', '5000', '1000', 100)
  await move(next, '2025-01-01', '1000', '3000', 200)
  return { land, motor, bicycle }
}

test('every balance goes over to the last cent, and the reports of the old year stay', async () => {
  const { land } = await twoYears()
  const reports = async () => ({
    sheets: [await sheet(old, YEAR.to), await sheet(next, YEAR.to), await sheet(old, '2024-12-31')],
    results: [await profitLoss(old, YEAR), await profitLoss(next, YEAR)],
    flows: [await flow(old, YEAR), await flow(next, YEAR)],
    household: [await together('balance-sheet', YEAR), await together('cash-flow', YEAR)],
  })
  const before = await reports()
  expect(before.sheets[0]).toEqual({
    asset: { '1000': '1580.00', '1500': '300.00', total: '1880.00' },
    liability: { '2500': '400.00', total: '400.00' },
    equity: { '3000': '1000.00', total: '1480.00' },
    resultSoFar: '480.00',
  })

  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await reports()).toEqual(before)

  expect(await carriedIn(old)).toEqual([
    ['1000', '0.00', '1580.00', null, null],
    ['1500', '0.00', '300.00', null, land],
    ['2500', '400.00', '0.00', null, null],
    ['3000', '1000.00', '0.00', null, null],
    ['3000', '480.00', '0.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1000', '1580.00', '0.00', '1000 Cash', null],
    ['1500', '300.00', '0.00', '1500 Fixed assets', land],
    ['2500', '0.00', '400.00', '2500 Loans', null],
    ['3000', '0.00', '1000.00', '3000 Equity', null],
    ['3000', '0.00', '480.00', null, null],
  ])
  const made = await db
    .selectFrom('books_entries')
    .innerJoin('books_entry_versions', 'entry_id', 'books_entries.id')
    .select(['taxpayer_id', 'number', 'description', 'created_by', 'saved_by'])
    .select(sql<string>`entry_date::text`.as('date'))
    .where('carried', '=', true)
    .orderBy('number', 'desc')
    .execute()
  const by = { created_by: keeper, saved_by: keeper, date: '2026-01-01' }
  expect(made).toEqual([
    { taxpayer_id: old, number: 10, description: 'Closed and carried into other books', ...by },
    { taxpayer_id: next, number: 2, description: 'Carried over from the books of Toko Contoh', ...by },
  ])

  // The new year: nothing is left in the old books, and the household has its money once.
  expect(await sheet(old, AFTER.to)).toEqual({
    asset: { total: '0.00' },
    liability: { total: '0.00' },
    equity: { '3000': '-480.00', total: '0.00' },
    resultSoFar: '480.00',
  })
  expect(await sheet(next, AFTER.to)).toEqual({
    asset: { '1000': '1780.00', '1500': '300.00', total: '2080.00' },
    liability: { '2500': '400.00', total: '400.00' },
    equity: { '3000': '1680.00', total: '1680.00' },
    resultSoFar: '0.00',
  })
  // The start, operating, investing, financing, the change and the end.
  expect(await flow(old, AFTER)).toEqual(['1580.00', '0.00', '300.00', '-1880.00', '-1580.00', '0.00'])
  expect(await flow(next, AFTER)).toEqual(['200.00', '0.00', '-300.00', '1880.00', '1580.00', '1780.00'])
  for (const of of [old, next]) expect((await profitLoss(of, AFTER))!.result).toBe('0.00')
  expect(await together('balance-sheet', AFTER)).toMatchObject({
    'type.asset': '2080.00',
    'type.liability': '400.00',
    'type.equity': '1680.00',
  })
  expect(await together('balance-sheet', YEAR)).toMatchObject({
    'type.asset': '2080.00',
    'type.liability': '400.00',
    'type.equity': '1680.00',
  })
  expect(await together('cash-flow', AFTER)).toEqual({
    'report.cashStart': '1780.00',
    'flow.operating': '0.00',
    'flow.investing': '0.00',
    'flow.financing': '0.00',
    'report.cashEnd': '1780.00',
  })
  const closed = db.selectFrom('books_ledgers').select(['carried_into', sql<string>`closed_on::text`.as('on')])
  expect(await closed.where('taxpayer_id', '=', old).execute()).toEqual([{ carried_into: next, on: '2025-12-31' }])
})

test('every asset goes along, and each year is listed by the books that held it', async () => {
  const { land, motor, bicycle } = await twoYears()
  await carry(old, next, keeper)
  const holders = await db.selectFrom('assets').select('taxpayer_id').execute()
  expect(holders).toEqual(Array(3).fill({ taxpayer_id: next }))
  const listed = async (of: string, year: string) => {
    const { amounts, others } = await assetList(of, year)
    const { rows, unnamed, total } = amounts!
    return {
      rows: rows.map(({ id, cost, amount, sold }) => [id, cost, amount, sold]),
      unnamed,
      total: total.amount,
      others: others.map(({ id }) => id),
    }
  }
  expect(await listed(old, '2025')).toEqual({
    rows: [[motor, '120.00', '0.00', '2025'], [land, '300.00', '300.00', undefined]], // prettier-ignore
    unnamed: [],
    total: '300.00',
    others: [bicycle],
  })
  const none = { rows: [], unnamed: [], total: '0.00', others: [] }
  expect(await listed(old, '2026')).toEqual(none)
  expect(await listed(next, '2025')).toEqual(none)
  expect(await listed(next, '2026')).toEqual({
    rows: [[land, '300.00', '300.00', undefined]],
    unnamed: [],
    total: '300.00',
    others: [motor, bicycle],
  })
})

test('a loss is carried on the other side, over the first equity account although it is archived', async () => {
  await db
    .insertInto('books_accounts')
    .values({
      taxpayer_id: old,
      code: '2999',
      name: 'Modal Lama',
      type: 'equity',
      flow: 'financing',
      archived_at: new Date(),
    })
    .execute()
  await move(old, '2025-01-01', '1000', '3000', 100)
  await move(old, '2025-02-01', '5000', '1000', 30)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await carriedIn(old)).toEqual([
    ['1000', '0.00', '70.00', null, null],
    ['3000', '100.00', '0.00', null, null],
    ['2999', '0.00', '30.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1000', '70.00', '0.00', '1000 Cash', null],
    ['3000', '0.00', '100.00', '3000 Equity', null],
    ['3000', '30.00', '0.00', null, null],
  ])
  const { asset, equity } = await sheet(old, AFTER.to)
  expect([asset.total, equity.total]).toEqual(['0.00', '0.00'])
})

test('two old accounts go into one, and an entry may have more than 100 lines', async () => {
  const lines: Lines = []
  for (let one = 0; one < 101; one++) lines.push(['1500', 1, await makeAsset(old, keeper)])
  await enterWith(old, '2025-01-01', [...lines.slice(0, 60), ['1000', -60]])
  await enterWith(old, '2025-01-02', [...lines.slice(60), ['1100', -41]])
  await move(old, '2025-01-03', '1000', '3000', 100)
  await move(old, '2025-01-03', '1100', '3000', 50.25)
  expect(await carry(old, next, keeper, { picks: { '1100': '1000' } })).toEqual(ok)
  const made = await carriedIn(next)
  expect(made).toHaveLength(104)
  expect(made.slice(0, 2)).toEqual([
    ['1000', '40.00', '0.00', '1000 Cash', null],
    ['1000', '9.25', '0.00', '1100 Bank', null],
  ])
  expect((await sheet(next, AFTER.to)).asset).toEqual({ '1000': '49.25', '1500': '101.00', total: '150.25' })
})

test('without anything to carry the books close, no entry is made and the assets go along', async () => {
  const asset = await makeAsset(old, keeper)
  await cancelEntry(old, await move(old, '2025-01-01', '1000', '3000', 5), 1)
  // Emptied again, and one that is cancelled in the new year.
  await move(old, '2025-02-01', '1000', '4000', 5)
  await move(old, '2025-02-02', '4000', '1000', 5)
  await cancelEntry(old, await move(old, '2026-02-01', '1000', '3000', 5), 1)
  expect(await toCarry(db, old, '2025-12-31')).toEqual({ ok: true, lines: [], result: '0.00', assets: [asset] })
  expect(await carry(old, next, keeper, { accounts: new Map(), result: null })).toEqual(ok)
  expect(await db.selectFrom('books_entries').select('id').where('carried', '=', true).execute()).toEqual([])
  expect(await db.selectFrom('assets').select('taxpayer_id').execute()).toEqual([{ taxpayer_id: next }])
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closed'))
})

test('an account whose lines add up to zero but name an asset needs a pick, and both lines go over', async () => {
  const asset = await makeAsset(old, keeper)
  await enterWith(old, '2025-01-01', [['1600', 50, asset], ['1600', -50, null]]) // prettier-ignore
  expect(await carry(old, next, keeper, { picks: { '1600': null } })).toEqual(refused('closing.picked'))
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await carriedIn(old)).toEqual([
    ['1600', '0.00', '50.00', null, asset],
    ['1600', '50.00', '0.00', null, null],
  ])
  expect(await carriedIn(next)).toEqual([
    ['1600', '50.00', '0.00', '1600 Investments', asset],
    ['1600', '0.00', '50.00', '1600 Investments', null],
  ])
})

test('a line names an asset of the new books, now or once, and not one that went elsewhere', async () => {
  const third = await openSecond(keeper, household, 'Kios Contoh')
  const [there, once, elsewhere] = [await makeAsset(old, keeper), await makeAsset(old, keeper), await makeAsset(old, keeper)] // prettier-ignore
  await enterWith(old, '2024-01-01', [['1500', 1, there], ['1500', 2, once], ['1500', 4, elsewhere], ['1000', -7]]) // prettier-ignore
  await pass(there, old, next, '2025-01-01', keeper)
  await pass(once, old, next, '2025-01-01', keeper)
  await pass(once, next, third, '2025-02-01', keeper)
  await pass(elsewhere, old, third, '2025-01-01', keeper)
  expect(await carry(old, next, keeper)).toEqual(ok)
  const named = (await carriedIn(next)).flatMap(([code, debit, , , asset]) => (code === '1500' ? [[debit, asset]] : []))
  expect(named).toHaveLength(3)
  expect(named).toEqual(expect.arrayContaining([['1.00', there], ['2.00', once], ['4.00', null]])) // prettier-ignore
  expect((await carriedIn(old)).map(([, , , , asset]) => asset)).toEqual(
    expect.arrayContaining([there, once, elsewhere])
  )
})

test('each refusal, with nothing written', async () => {
  const third = await openSecond(keeper, household, 'Kios Contoh')
  await openBooks(third, 'AUD')
  const { land } = await twoYears()
  const refuses = async (error: string, more: Parameters<typeof carry>[3] = {}, [from, to] = [old, next]) => {
    const before = await everything()
    expect(await carry(from, to, keeper, more)).toEqual(refused(error))
    expect(await everything()).toBe(before)
  }
  await refuses('denied', {}, [old, old])
  for (const day of ['2025-12-30', '2025-11-31', 'x', '', '2999-12-31']) await refuses('closing.day', { day })
  await refuses('closing.currency', {}, [old, third])
  await refuses('closing.later', { day: '2024-12-31' })

  const set =
    (code: string, values: object, of = next) =>
    async () =>
      db
        .updateTable('books_accounts')
        .set(values)
        .where('id', '=', await accountId(of, code))
        .execute()
  await refuses('closing.picked', { picks: { '1000': null } })
  await refuses('closing.picked', { picks: { '1000': '1200' } })
  await refuses('closing.picked', { picks: { '1500': '1000' } })
  await refuses('closing.picked', { picks: { '1500': '2500' } })
  await refuses('closing.picked', { result: null })
  await refuses('closing.picked', { result: await accountId(next, '2500') })
  await refuses('closing.picked', { result: await accountId(old, '3000') })
  await refuses('closing.picked', { accounts: new Map([[await accountId(old, '1000'), await accountId(old, '1000')]]) })
  for (const values of [{ archived_at: new Date() }, { private: true }]) {
    await set('1000', values)()
    await refuses('closing.picked')
    await set('1000', { archived_at: null, private: false })()
  }

  // An entry of the first day after, and an asset that came later than the entries would be.
  const late = await move(old, '2026-01-01', '1000', '4000', 5)
  await refuses('closing.later')
  await cancelEntry(old, late, 1)
  const passing = await makeAsset(next, keeper)
  await pass(passing, next, old, '2026-01-02', keeper)
  await refuses('closing.later')
  await pass(passing, old, next, '2026-01-02', keeper)

  // The private account of anybody, the keeper too.
  await set('1000', { private: true }, old)()
  await refuses('closing.private')
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closing.private'))
  await set('1000', { private: false }, old)()

  // A pick for an account that is not carried is not looked at.
  const accounts = await toCarry(db, old, '2025-12-31')
  expect(accounts.ok && accounts.lines.map(({ account, asset, amount }) => [account.code, asset, amount])).toEqual([
    ['1000', null, '1580.00'],
    ['1500', land, '300.00'],
    ['2500', null, '-400.00'],
    ['3000', null, '-1000.00'],
  ])
  expect(accounts.ok && accounts.result).toBe('480.00')
  expect(await carry(old, next, keeper, { picks: { '1600': '2500' } })).toEqual(ok)

  await refuses('closed')
  await refuses('closed', {}, [next, old])
  // What a closing of that day made stands after the day.
  await refuses('closing.later', {}, [next, await openSecond(keeper, household, 'Bengkel Contoh')])
  expect(await toCarry(db, next, '2025-12-31')).toEqual(refused('closing.later'))
})

test('books that are not open, and a result without an account of the equity', async () => {
  const never = (
    await db
      .insertInto('taxpayers')
      .values({ keeper_user_id: keeper, household_id: household, name: 'Belum Contoh', kind: 'person' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
  let before = await everything()
  expect(await carry(never, next, keeper)).toEqual(refused('notOpened'))
  expect(await carry(old, never, keeper)).toEqual(refused('notOpened'))
  expect(await everything()).toBe(before)
  expect(await toCarry(db, never, '2025-12-31')).toEqual(refused('notOpened'))
  await move(old, '2025-01-01', '1000', '4000', 5)
  await db.deleteFrom('books_accounts').where('taxpayer_id', '=', old).where('type', '=', 'equity').execute()
  before = await everything()
  expect(await carry(old, next, keeper)).toEqual(refused('closing.equity'))
  expect(await everything()).toBe(before)
  expect(await toCarry(db, old, '2025-12-31')).toEqual(refused('closing.equity'))
})

test('the year has ended when it has in the country of the household', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2025-12-31T16:59:59Z') })
  expect(await carry(old, next, keeper)).toEqual(refused('closing.day'))
  vi.setSystemTime(new Date('2025-12-31T17:00:00Z'))
  expect(await carry(old, next, keeper)).toEqual(ok)
})

test('a private account that is empty does not stop the closing, and one with a balance waits for its owner', async () => {
  const cash = await addPrivateCash(old, owner)
  await addPrivateCash(next, owner)
  await move(old, '2025-01-01', '1000', '3000', 100)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: old }, [
    'books.entry.create',
    'books.account.view',
    'books.account.post',
  ])
  await signInAs(owner)
  await move(old, '2025-02-01', '1900', '4000', 9)
  expect(await carry(old, next, keeper)).toEqual(refused('closing.private'))
  await move(old, '2025-03-01', '1000', '1900', 9)
  expect(await carry(old, next, keeper)).toEqual(ok)

  // Whoever does not see the two entries: the money of the household is right for what they see.
  const otherKeeper = await addUser(household, { role: 'manager' })
  await db.updateTable('taxpayers').set({ keeper_user_id: otherKeeper }).where('id', '=', next).execute()
  for (const user of [keeper, otherKeeper, await addUser(household, { role: 'reader' })]) {
    await signInAs(user)
    expect((await sheet(old, YEAR.to)).asset.total).toBe('100.00')
    // Cash: 100 - 109. Equity: 100 - 109 too, the 100 of its own and the 9 of the result. The new books have the 109.
    expect(await sheet(old, AFTER.to)).toEqual({
      asset: { '1000': '-9.00', total: '-9.00' },
      liability: { total: '0.00' },
      equity: { '3000': '-9.00', total: '-9.00' },
      resultSoFar: '0.00',
    })
    expect((await sheet(next, AFTER.to)).asset.total).toBe('109.00')
    expect(await together('balance-sheet', AFTER)).toMatchObject({ 'type.asset': '100.00', 'type.equity': '100.00' })
    expect(await hiddenFrom('balance-sheet', old, { asOf: AFTER.to, ...AFTER })).toBe(2)
  }
  // Its owner may still open it.
  await signInAs(owner)
  expect(await setPrivate(old, cash, false)).toEqual(ok)
})

test('an account that its owner opened is carried like any other', async () => {
  const cash = await addPrivateCash(old, keeper)
  await db.insertInto('books_accounts').values({ taxpayer_id: next, code: '1900', name: 'Kas Lain', type: 'asset', flow: 'operating', is_cash: true, owner_user_id: keeper }).execute() // prettier-ignore
  await move(old, '2025-02-01', '1900', '3000', 9)
  expect(await carry(old, next, keeper)).toEqual(refused('closing.private'))
  await setPrivate(old, cash, false)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect((await sheet(next, AFTER.to)).asset).toEqual({ '1900': '9.00', total: '9.00' })
})

test('of two closings at one moment one closes and the other is refused', async () => {
  await move(old, '2025-01-01', '1000', '3000', 5)
  await move(next, '2025-01-01', '1000', '3000', 7)
  const both = await Promise.all([carry(old, next, keeper), carry(next, old, keeper)])
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('closed'))
  expect(await together('balance-sheet', AFTER)).toMatchObject({ 'type.asset': '12.00', 'type.equity': '12.00' })
  expect(await db.selectFrom('books_entries').select('id').where('carried', '=', true).execute()).toHaveLength(2)
})

test('the same closing twice at one moment is made once', async () => {
  await move(old, '2025-01-01', '1000', '3000', 5)
  const both = await Promise.all([carry(old, next, keeper), carry(old, next, keeper)])
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('closed'))
  expect(await carriedIn(next)).toHaveLength(2)
})

test('books that took over others are carried on a year later', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-01T00:00:00Z') })
  const { land } = await twoYears()
  expect(await carry(old, next, keeper)).toEqual(ok)
  const third = await openSecond(keeper, household, 'Kios Contoh')
  expect(await carry(next, third, keeper, { day: '2026-12-31' })).toEqual(ok)
  expect((await sheet(next, '2027-12-31')).asset).toEqual({ total: '0.00' })
  expect((await sheet(third, '2027-12-31')).asset).toEqual({ '1000': '1780.00', '1500': '300.00', total: '2080.00' })
  expect((await assetList(third, '2027')).amounts!.rows.map(({ id }) => id)).toEqual([land])
  expect((await assetList(next, '2026')).amounts!.rows.map(({ id }) => id)).toEqual([land])
  expect(await together('balance-sheet', { from: '2027-01-01', to: '2027-12-31' })).toMatchObject({
    'type.asset': '2080.00',
    'type.equity': '1680.00',
  })
})

test('a failure at the last step takes everything back, the assets too', async () => {
  await twoYears()
  const before = await everything()
  await sql`alter table books_ledgers add constraint never_closed check (closed_on is null)`.execute(db)
  try {
    await expect(carry(old, next, keeper)).rejects.toThrow('never_closed')
  } finally {
    await sql`alter table books_ledgers drop constraint never_closed`.execute(db)
  }
  expect(await everything()).toBe(before)
  expect(await carry(old, next, keeper)).toEqual(ok)
})

test('an asset that came on the very day of the two entries goes along', async () => {
  const asset = await makeAsset(next, keeper)
  await pass(asset, next, old, '2026-01-01', keeper)
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await db.selectFrom('assets').select('taxpayer_id').execute()).toEqual([{ taxpayer_id: next }])
})

test('an account takes over one of its own kind and currency, and none that is archived or private', async () => {
  const all = new Map((await accountsOf(next)).map((account) => [account.code, account]))
  const [cash, bank, assets, loans, equity] = ['1000', '1100', '1500', '2500', '3000'].map((code) => all.get(code)!)
  expect(takes(bank, cash)).toBe(true)
  expect(takes(undefined, cash)).toBe(false)
  expect(takes(assets, cash)).toBe(false)
  expect(takes(cash, assets)).toBe(false)
  expect(takes(loans, assets)).toBe(false)
  expect(takes({ ...bank, currency: 'USD' }, cash)).toBe(false)
  expect(takes({ ...bank, currency: 'USD' }, { ...cash, currency: 'USD' })).toBe(true)
  expect(takes({ ...bank, archived_at: new Date() }, cash)).toBe(false)
  expect(takes({ ...bank, private: true }, cash)).toBe(false)
  expect(takes(equity, resultKind)).toBe(true)
  expect(takes(loans, resultKind)).toBe(false)
})

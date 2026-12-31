import { db } from '@/db/client'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { storedAccount } from './accounts'
import { toCarry } from './closing'
import { heldOn } from './purchases'
import { balanceSheet } from './reports'
import {
  accountId,
  addForeignCash,
  buy,
  carry,
  enterForeign,
  moved,
  openBooksOfKeeper,
  openSecond,
  out,
} from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let old: string
let next: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, taxpayer: old } = await openBooksOfKeeper())
  next = await openSecond(keeper, household)
  await addForeignCash(old, keeper)
  await addForeignCash(next, keeper)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const held = async (of: string, code = '1010', to?: string) =>
  (await heldOn((await storedAccount(of, await accountId(of, code)))!, to))!.map(({ day, amount, rate, value }) => [
    day,
    amount,
    rate,
    value,
  ])
const everything = async () => {
  const tables = ['books_ledgers', 'books_entries', 'books_entry_versions', 'books_lines']
  const rows = tables.map((name) => sql`select * from ${sql.table(name)} as row order by row::text`.execute(db))
  return JSON.stringify((await Promise.all(rows)).map((result) => result.rows))
}
/** The lines a closing made: code, debit, credit, foreign amount, rate, day and memo. */
const carried = async (of: string) => {
  const { rows } = await sql<Record<string, string | null>>`
    select a.code, l.debit, l.credit, l.foreign_amount, trim_scale(l.rate)::text as rate, l.bought_on::text as day, l.memo
    from books_entries e join books_entry_versions v on v.entry_id = e.id join books_lines l on l.version_id = v.id
      join books_accounts a on a.id = l.account_id
    where e.taxpayer_id = ${of} and e.carried order by l.position`.execute(db)
  return rows.map((row) => Object.values(row))
}

/** 100 at 14,000 and 100 at 16,000, of which 150 are spent: 50 at 16,000 stay. Then 20 more are bought at 15,000. */
async function twoPurchases() {
  await enterForeign(old, '2025-01-05', [buy('1010', '100', '14000'), ['3000', -1400000]])
  await enterForeign(old, '2025-02-10', [buy('1010', '100', '16000'), ['3000', -1600000]])
  await enterForeign(old, '2025-03-01', [out('1010', '150', '2200000'), ['5000', 2200000]])
  await enterForeign(old, '2025-04-01', [buy('1010', '20', '15000', '2025-03-31'), ['3000', -300000]])
}

test('each purchase goes along with its own day and rate, and the old account is at zero in both currencies', async () => {
  await twoPurchases()
  const before = await held(old)
  expect(before).toEqual([
    ['2025-02-10', '50.00', '16000', '800000.00'],
    ['2025-03-31', '20.00', '15000', '300000.00'],
  ])
  const holds = await toCarry(db, old, '2025-12-31')
  expect(holds.ok && holds.lines[0]).toMatchObject({ amount: '1100000.00', foreign: '70.00' })

  expect(await carry(old, next, keeper)).toEqual(ok)
  // Equity 3,300,000 and a result of -2,200,000.
  expect(await carried(old)).toEqual([
    ['1010', '0.00', '1100000.00', '70.00', null, null, null],
    ['3000', '3300000.00', '0.00', null, null, null, null],
    ['3000', '0.00', '2200000.00', null, null, null, null],
  ])
  expect(await carried(next)).toEqual([
    ['1010', '800000.00', '0.00', '50.00', '16000', '2025-02-10', '1010 Kas USD'],
    ['1010', '300000.00', '0.00', '20.00', '15000', '2025-03-31', '1010 Kas USD'],
    ['3000', '0.00', '3300000.00', null, null, null, '3000 Equity'],
    ['3000', '2200000.00', '0.00', null, null, null, null],
  ])
  expect(await held(old)).toEqual([])
  expect(await held(old, '1010', '2025-12-31')).toEqual(before)
  expect(await held(next)).toEqual(before)
  expect((await balanceSheet(next, '2026-01-01'))!.asset.total).toBe('1100000.00')
  expect((await balanceSheet(old, '2026-01-01'))!.asset.total).toBe('0.00')
})

test('a part keeps the value it has, also where its rate gives another', async () => {
  await addForeignCash(old, keeper, { code: '1020' })
  await addForeignCash(next, keeper, { code: '1020' })
  await enterForeign(old, '2025-01-05', [buy('1010', '100.08', '14123.4567'), ['3000', -1413475.55]])
  // 1,413,475.55 less the 942,740.73 that stay; 33.33 at the rate would be 470,734.81.
  await enterForeign(old, '2025-02-01', [out('1010', '33.33', '470734.82'), moved('1020', '33.33', '470734.82')])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await held(next, '1020')).toEqual([['2025-01-05', '33.33', '14123.4567', '470734.82']])
  expect(await held(next)).toEqual([['2025-01-05', '66.75', '14123.4567', '942740.73']])
})

test('a rest that is worth nothing leaves the old books and does not come into the new ones', async () => {
  await enterForeign(old, '2025-01-05', [buy('1010', '1000', '0.0001'), ['3000', -0.1]])
  await enterForeign(old, '2025-01-06', [out('1010', '960', '0.10'), ['5000', 0.1]])
  await enterForeign(old, '2025-02-01', [buy('1010', '1000000', '0.0002'), ['3000', -200]])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect((await carried(old))[0]).toEqual(['1010', '0.00', '200.00', '1000040.00', null, null, null])
  expect(await held(old)).toEqual([])
  expect(await held(next)).toEqual([['2025-02-01', '1000000.00', '0.0002', '200.00']])
})

test('an account takes over only one of the same currency', async () => {
  await twoPurchases()
  await addForeignCash(next, keeper, { code: '1020', currency: 'AUD' })
  const before = await everything()
  for (const code of ['1000', '1020'])
    expect(await carry(old, next, keeper, { picks: { '1010': code } })).toEqual(refused('closing.picked'))
  expect(await everything()).toBe(before)
  // And foreign money takes over none of the books' own.
  await enterForeign(old, '2025-05-01', [['1000', 5], ['3000', -5]]) // prettier-ignore
  expect(await carry(old, next, keeper, { picks: { '1000': '1010' } })).toEqual(refused('closing.picked'))
})

test('what a later entry of the new books already took out stays as it is, or the books do not close', async () => {
  await twoPurchases()
  await enterForeign(next, '2025-06-01', [buy('1010', '100', '14500'), ['3000', -1450000]])
  await enterForeign(next, '2026-02-01', [out('1010', '50', '725000'), ['5000', 725000]])
  const before = await everything()
  // What comes in was bought before June, so it would have gone out first.
  expect(await carry(old, next, keeper)).toEqual(refused('closing.purchases'))
  expect(await everything()).toBe(before)
  await addForeignCash(next, keeper, { code: '1020' })
  expect(await carry(old, next, keeper, { picks: { '1010': '1020' } })).toEqual(ok)
  expect(await held(next, '1020')).toHaveLength(2)
  expect(await held(next)).toEqual([['2025-06-01', '50.00', '14500', '725000.00']])
})

test('younger money than what a later entry took out comes in', async () => {
  await twoPurchases()
  await enterForeign(next, '2025-01-01', [buy('1010', '100', '14500'), ['3000', -1450000]])
  await enterForeign(next, '2026-02-01', [out('1010', '50', '725000'), ['5000', 725000]])
  expect(await carry(old, next, keeper)).toEqual(ok)
  expect(await held(next)).toEqual([
    ['2025-01-01', '50.00', '14500', '725000.00'],
    ['2025-02-10', '50.00', '16000', '800000.00'],
    ['2025-03-31', '20.00', '15000', '300000.00'],
  ])
})

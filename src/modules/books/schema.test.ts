import { db } from '@/db/client'
import { addTaxpayerOf } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { addPrivateCash, enter, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let taxpayer: string
let keeper: string
let household: string

beforeEach(async () => {
  ;({ taxpayer, keeper, household } = await openBooksOfKeeper())
})

test.each([
  ['a version', sql`update books_entry_versions set description = 'x'`],
  ['a version', sql`delete from books_entry_versions`],
  ['a line', sql`update books_lines set memo = 'x'`],
  ['a line', sql`delete from books_lines`],
])('%s is never changed or deleted', async (_, statement) => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await expect(statement.execute(db)).rejects.toThrow('is never changed or deleted')
})

test('a line has one amount above zero, on one side', async () => {
  const account_id = await addPrivateCash(taxpayer, keeper)
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  const { id: version_id } = await db.selectFrom('books_entry_versions').select('id').executeTakeFirstOrThrow()
  for (const [debit, credit] of [
    [0, 0],
    [1, 1],
    [-1, 0],
    [2, -1],
  ])
    await expect(
      db.insertInto('books_lines').values({ version_id, position: 9, account_id, debit, credit }).execute()
    ).rejects.toThrow('"books_lines_one_side"')
})

test('only an asset is cash, only cash has an owner, and only cash is private', async () => {
  const account = { taxpayer_id: taxpayer, code: 'X', name: 'Contoh', type: 'asset', flow: 'operating' }
  const add = (more: object) =>
    db
      .insertInto('books_accounts')
      .values({ ...account, ...more })
      .execute()
  await expect(add({ type: 'liability', is_cash: true, owner_user_id: keeper })).rejects.toThrow('cash_is_asset')
  await expect(add({ is_cash: true })).rejects.toThrow('cash_has_owner')
  await expect(add({ owner_user_id: keeper })).rejects.toThrow('cash_has_owner')
  await expect(add({ private: true })).rejects.toThrow('private_is_cash')
  await expect(add({ code: '1000' })).rejects.toThrow('code_once')
})

test('closed books have a 31 December and the books of another taxpayer, or neither', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const close = (closed_on: string | null, carried_into: string | null) =>
    db.updateTable('books_ledgers').set({ closed_on, carried_into }).where('taxpayer_id', '=', taxpayer).execute()
  await expect(close('2025-12-31', null)).rejects.toThrow('closed_into')
  await expect(close(null, into)).rejects.toThrow('closed_into')
  await expect(close('2025-12-30', into)).rejects.toThrow('closed_at_year_end')
  await expect(close('2025-10-31', into)).rejects.toThrow('closed_at_year_end')
  await expect(close('2025-12-31', taxpayer)).rejects.toThrow('into_another')
  await close('2025-12-31', into)
  await close(null, null)
})

test('only a cash account is in another currency, and a rate has its day, its amount and a debit', async () => {
  const set = (code: string, currency: string) =>
    db.updateTable('books_accounts').set({ currency }).where('code', '=', code).execute()
  await expect(set('1200', 'USD')).rejects.toThrow('books_accounts_currency_is_cash')
  await expect(set('1000', 'usd')).rejects.toThrow('books_accounts_currency_check')
  await set('1000', 'USD')

  const account_id = await addPrivateCash(taxpayer, keeper)
  await enter(taxpayer, '2026-03-01', [
    ['1100', 5],
    ['4000', -5],
  ])
  const { id: version_id } = await db.selectFrom('books_entry_versions').select('id').executeTakeFirstOrThrow()
  let position = 9
  const add = (more: object) =>
    db
      .insertInto('books_lines')
      .values({ version_id, position: position++, account_id, debit: 5, credit: 0, ...more })
      .execute()
  const bought = { foreign_amount: '1', rate: '5', bought_on: '2026-03-01' }
  await add(bought)
  await add({ foreign_amount: '1' })
  await add({ foreign_amount: '1', debit: 0, credit: 5 })
  await expect(add({ ...bought, bought_on: null })).rejects.toThrow('rate_has_day')
  await expect(add({ ...bought, rate: null })).rejects.toThrow('rate_has_day')
  await expect(add({ ...bought, foreign_amount: null })).rejects.toThrow('bought_is_debit')
  await expect(add({ ...bought, debit: 0, credit: 5 })).rejects.toThrow('bought_is_debit')
  await expect(add({ foreign_amount: '0' })).rejects.toThrow('foreign_amount_check')
  await expect(add({ ...bought, rate: '0' })).rejects.toThrow('rate_check')
})

test('one proposal to combine is open for each old books, and an ended one says how, when and by whom', async () => {
  const [one, other] = [
    await addTaxpayerOf(keeper, household, 'Warung Contoh'),
    await addTaxpayerOf(keeper, household, 'Kios Contoh'),
  ]
  const propose = (more: object = {}) =>
    db
      .insertInto('books_combinings')
      .values({
        from_taxpayer_id: taxpayer,
        to_taxpayer_id: one,
        day: '2025-12-31',
        accounts: '{}',
        held: '{}',
        proposed_by: keeper,
        ...more,
      })
      .execute()
  const ended = { ended_as: 'refused', ended_at: new Date(), ended_by: keeper }
  await expect(propose({ to_taxpayer_id: taxpayer })).rejects.toThrow('violates check constraint')
  await expect(propose({ ...ended, ended_by: null })).rejects.toThrow('violates check constraint')
  await expect(propose({ ...ended, ended_as: 'lapsed' })).rejects.toThrow('violates check constraint')
  await propose(ended)
  await propose()
  await expect(propose({ to_taxpayer_id: other })).rejects.toThrow('books_combinings_open_once')
  await propose({ from_taxpayer_id: other })
})

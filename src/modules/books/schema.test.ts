import { db } from '@/db/client'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { addPrivateCash, enter, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let taxpayer: string
let keeper: string

beforeEach(async () => {
  ;({ taxpayer, keeper } = await openBooksOfKeeper())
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

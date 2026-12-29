import type { DB } from '@/db/types'
import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import { beforeEach, expect, test, vi } from 'vitest'
import { addAccount, removeAccount } from './accounts'
import { saveEntry } from './entries'
import { openBooks } from './ledger'
import { accountId, fieldsOf, openBooksOfKeeper } from './test-support'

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

beforeEach(async () => {
  ;({ taxpayer } = await openBooksOfKeeper())
})

const sale = (code = '4000') =>
  fieldsOf(taxpayer, '2026-03-01', [
    ['1000', 5],
    [code, -5],
  ])
const { db } = await import('@/db/client')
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

test('a currency corrected together with the first entry is made before it, or refused', async () => {
  const fields = await sale()
  const [opened, saved] = await Promise.all([openBooks(taxpayer, 'AUD'), saveEntry(fields)])
  expect(saved.ok).toBe(true)
  const { currency } = await db.selectFrom('books_ledgers').select('currency').executeTakeFirstOrThrow()
  expect([opened, currency]).toEqual(opened.ok ? [{ ok: true }, 'AUD'] : [{ ok: false, error: 'denied' }, 'IDR'])
})

test('two accounts added at once with one code: one is told that it is used', async () => {
  const account = { code: '1300', name: 'Contoh', flow: 'operating', type: 'asset', isCash: false, owner: '' }
  const answers = await Promise.all([addAccount(taxpayer, account), addAccount(taxpayer, account)])
  expect(answers).toContainEqual({ ok: true })
  expect(answers).toContainEqual({ ok: false, error: 'accounts.codeTaken' })
})

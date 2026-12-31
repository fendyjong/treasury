import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, connectionsWait, signInAs } from '@/modules/access/test-support'
import { accountId, addPrivateCash, closeIntoOther, openBooksOfKeeper } from '@/modules/books/test-support'
import { refresh } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { setTaxLines } from './actions'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  vi.mocked(refresh).mockClear()
})

const denied = { ok: false, error: 'denied' }
const send = (choices: [account: string, line: string][], of = taxpayer) => {
  const form = new FormData()
  form.set('taxpayer', of)
  for (const [account, line] of choices) {
    form.append('account', account)
    form.append('line', line)
  }
  return setTaxLines(null, form)
}
const id = (code: string) => accountId(taxpayer, code)
const stored = async () => {
  const rows = await db
    .selectFrom('books_accounts')
    .select(['code', 'tax_line', 'tax_line_by', 'tax_line_at'])
    .where((where) =>
      where.or([
        where('tax_line', 'is not', null),
        where('tax_line_by', 'is not', null),
        where('tax_line_at', 'is not', null),
      ])
    ) // prettier-ignore
    .orderBy('code')
    .execute()
  return rows.map(({ code, tax_line, tax_line_by, tax_line_at }) => [code, tax_line, tax_line_by, tax_line_at !== null])
}

test('lines are given, changed and taken away again, and only a line that leaves out says who and when', async () => {
  const [cash, turnover, costs] = [await id('1000'), await id('4000'), await id('5000')]
  expect(await send([[cash, 'notForTax'], [turnover, 'turnover'], [costs, 'notForTax']])).toEqual({ ok: true }) // prettier-ignore
  expect(await stored()).toEqual([
    ['1000', 'notForTax', keeper, true],
    ['4000', 'turnover', null, false],
    ['5000', 'notForTax', keeper, true],
  ])
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(await send([[cash, ''], [costs, 'wages']])).toEqual({ ok: true }) // prettier-ignore
  expect(await stored()).toEqual([
    ['4000', 'turnover', null, false],
    ['5000', 'wages', null, false],
  ])
  expect(await send([])).toEqual({ ok: true })
})

test('a choice that is not allowed stores nothing, not even the ones beside it', async () => {
  const good: [string, string] = [await id('4000'), 'turnover']
  const theirs = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const foreign = (
    await db
      .insertInto('books_accounts')
      .values({ taxpayer_id: theirs, code: '4000', name: 'Lain', type: 'income', flow: 'operating' })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
  for (const bad of [
    [await id('4000'), 'wages'],
    [await id('4000'), 'nonsense'],
    [await id('1000'), 'taxCredit'],
    [await id('3000'), 'notForTax'],
    [await id('3000'), ''],
    [foreign, 'turnover'],
    [randomUUID(), 'turnover'],
    ['x', 'turnover'],
  ] as [string, string][])
    expect([bad, await send([good, bad])]).toEqual([bad, denied])

  // A line without its account, or the other way round.
  for (const [name, value] of [
    ['account', good[0]],
    ['line', good[1]],
  ]) {
    const form = new FormData()
    form.set('taxpayer', taxpayer)
    form.append(name, value)
    expect(await setTaxLines(null, form)).toEqual(denied)
  }
  expect(await stored()).toEqual([])
  expect(refresh).not.toHaveBeenCalled()
})

test('an account that is removed meanwhile takes the choices beside it with it', async () => {
  const [turnover, gone] = [await id('4000'), await id('4100')]
  // The books are locked by another change until the account is gone.
  let done!: () => void
  const until = new Promise<void>((resolve) => (done = resolve))
  const lock = db.transaction().execute(async (trx) => {
    await trx.selectFrom('books_ledgers').select('id').where('taxpayer_id', '=', taxpayer).forUpdate().execute()
    await until
    await trx.deleteFrom('books_accounts').where('id', '=', gone).execute()
  })
  const answer = send([[turnover, 'turnover'], [gone, 'employment']]) // prettier-ignore
  await connectionsWait(1)
  done()
  await lock
  expect(await answer).toEqual(denied)
  expect(await stored()).toEqual([])
})

test('books that are not open, a business, and a country without lines', async () => {
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  expect(await send([], closed)).toEqual({ ok: false, error: 'notOpened' })
  const choice: [string, string][] = [[await id('4000'), 'turnover']]
  await db.updateTable('taxpayers').set({ kind: 'business' }).where('id', '=', taxpayer).execute()
  expect(await send(choice)).toEqual(denied)
  await db.updateTable('taxpayers').set({ kind: 'person' }).where('id', '=', taxpayer).execute()
  await db.updateTable('households').set({ country: 'AU' }).execute()
  expect(await send(choice)).toEqual(denied)
  expect(await stored()).toEqual([])
  for (const of of ['x', randomUUID(), '']) expect(await send([], of)).toEqual(denied)
})

test('only whoever may see the page and change the account chooses its line', async () => {
  const [income, costs] = [await id('4000'), await id('5000')]
  const choice: [string, string][] = [[income, 'turnover']]
  const give = (actions: string[], record_id?: string) =>
    addGrant(
      { to_user_id: other, given_by: keeper, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) }, // prettier-ignore
      actions
    )
  await signInAs(other)
  expect(await send(choice)).toEqual(denied)
  await give(['books.account.edit', 'books.account.view'], income)
  await give(['books.report.view'])
  expect(await send(choice)).toEqual(denied)
  await give(['assets.asset.view', 'books.account.view'])
  expect(await send(choice)).toEqual({ ok: true })
  expect(await send([[income, ''], [costs, 'wages']])).toEqual(denied) // prettier-ignore
  expect(await stored()).toEqual([['4000', 'turnover', null, false]])
})

test("nobody but its owner chooses for somebody's private account", async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  expect(await send([[cash, 'notForTax']])).toEqual(denied)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'assets.asset.view',
    'books.report.view',
  ])
  await signInAs(owner)
  expect(await send([[cash, 'notForTax']])).toEqual({ ok: true })
  expect(await stored()).toEqual([['1900', 'notForTax', owner, true]])
})

test('the lines of closed books are still chosen: the report of their last year is made afterwards', async () => {
  await closeIntoOther(taxpayer, household, keeper)
  expect(await send([[await id('4000'), 'turnover']])).toEqual({ ok: true })
  expect(await stored()).toEqual([['4000', 'turnover', null, false]])
})

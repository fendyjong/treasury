import { db } from '@/db/client'
import { addAbleUser, addGrant, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { refresh } from 'next/cache'
import { beforeEach, expect, test, vi } from 'vitest'
import * as actions from './actions'
import { openBooks } from './ledger'
import { accountId, addForeignCash, addPrivateCash, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string
let cash: string
let income: string

beforeEach(async () => {
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
  cash = await accountId(taxpayer, '1000')
  income = await accountId(taxpayer, '4000')
  vi.mocked(refresh).mockClear()
})

const denied = { ok: false, error: 'denied' }
function formOf(fields: Record<string, string | string[]>) {
  const form = new FormData()
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) form.append(name, value)
  return form
}
const save = (more: Record<string, string | string[]> = {}) =>
  actions.saveEntry(
    null,
    formOf({
      taxpayer,
      date: '2026-03-01',
      description: 'Contoh',
      account: [cash, income],
      debit: ['5', ''],
      credit: ['', '5'],
      memo: ['tunai', ''],
      ...more,
    })
  )
const entries = () => db.selectFrom('books_entries').select(['id', 'current_version as version']).execute()

test('a new entry leads to its page, and a change and a cancellation stay on it', async () => {
  await expect(save()).rejects.toThrow(`redirect to /books/${taxpayer}/entries/`)
  const [{ id }] = await entries()
  const lines = await db.selectFrom('books_lines').select(['account_id', 'debit', 'memo']).orderBy('position').execute()
  expect(lines).toEqual([
    { account_id: cash, debit: '5.00', memo: 'tunai' },
    { account_id: income, debit: '0.00', memo: null },
  ])
  expect(refresh).not.toHaveBeenCalled()

  expect(await save({ entry: id, version: '1' })).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(await actions.cancelEntry(null, formOf({ taxpayer, entry: id, version: '2' }))).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledTimes(2)
  expect(await entries()).toEqual([{ id, version: 3 }])
})

test('whoever may not see the entry afterwards is led to the books', async () => {
  const grant = { to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }
  await addGrant(grant, ['books.entry.create', 'books.entry.edit', 'books.account.post', 'books.account.view'])
  await signInAs(other)
  await expect(save()).rejects.toThrow(new Error(`redirect to /books/${taxpayer}`))
  const [{ id }] = await entries()
  await expect(save({ entry: id, version: '1' })).rejects.toThrow(new Error(`redirect to /books/${taxpayer}`))
})

test('a refusal comes back as an answer and shows nothing again', async () => {
  expect(await save({ credit: ['', '6'] })).toEqual({ ok: false, error: 'entry.unbalanced' })
  // A field that is not there is an empty one, and an empty entry is not a new one.
  expect(await actions.saveEntry(null, formOf({ taxpayer }))).toEqual({ ok: false, error: 'entry.dateInvalid' })
  expect(await save({ entry: '', version: '' })).toEqual(denied)
  expect(await actions.openBooks(null, formOf({ taxpayer, currency: 'x' }))).toEqual({
    ok: false,
    error: 'open.currencyInvalid',
  })
  for (const action of Object.values(actions)) expect(await action(null, new FormData())).toEqual(denied)
  expect(refresh).not.toHaveBeenCalled()
  expect(await entries()).toEqual([])
})

test('the forms of an account read their fields, and removing leads to the list', async () => {
  const stored = async () =>
    db
      .selectFrom('books_accounts')
      .select(['name', 'is_cash', 'owner_user_id', 'private', 'archived_at'])
      .where('code', '=', '1900')
      .executeTakeFirst()
  const fields = { taxpayer, code: '1900', name: 'Kas Kecil', type: 'asset', isCash: 'on', owner: keeper }
  expect(await actions.addAccount(null, formOf(fields))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ name: 'Kas Kecil', is_cash: true, owner_user_id: keeper, private: false })

  const account = await accountId(taxpayer, '1900')
  const its = { taxpayer, account }
  expect(await actions.changeAccount(null, formOf({ ...its, code: '1900', name: 'Laci' }))).toEqual({ ok: true })
  expect(await actions.setPrivate(null, formOf({ ...its, private: 'on' }))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ name: 'Laci', private: true })
  expect(await actions.setPrivate(null, formOf(its))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ private: false })
  await expect(actions.removeAccount(null, formOf(its))).rejects.toThrow(`redirect to /books/${taxpayer}/accounts`)
  expect(await stored()).toBeUndefined()
})

test('an account that is not cash has the group its form names, and an archived one is used again', async () => {
  const stored = () =>
    db
      .selectFrom('books_accounts')
      .select(['is_cash', 'flow', 'archived_at'])
      .where('code', '=', '1300')
      .executeTakeFirstOrThrow()
  const fields = { taxpayer, code: '1300', name: 'Piutang Lain', type: 'asset', flow: 'financing' }
  expect(await actions.addAccount(null, formOf(fields))).toEqual({ ok: true })
  expect(await stored()).toEqual({ is_cash: false, flow: 'financing', archived_at: null })
  const account = await accountId(taxpayer, '1300')
  const changed = { taxpayer, account, code: '1300', name: 'Piutang Lain', flow: 'investing' }
  expect(await actions.changeAccount(null, formOf(changed))).toEqual({ ok: true })
  expect(await stored()).toMatchObject({ flow: 'investing' })

  await expect(save({ account: [cash, account] })).rejects.toThrow('redirect to')
  await expect(actions.removeAccount(null, formOf({ taxpayer, account }))).rejects.toThrow('redirect to')
  expect((await stored()).archived_at).not.toBeNull()
  vi.mocked(refresh).mockClear()
  expect(await actions.unarchiveAccount(null, formOf({ taxpayer, account }))).toEqual({ ok: true })
  expect((await stored()).archived_at).toBeNull()
  expect(refresh).toHaveBeenCalledTimes(1)
})

test('the owner gives access to a private account and takes it back; the keeper cannot', async () => {
  const account = await addPrivateCash(taxpayer, owner)
  const give = (more = {}) =>
    actions.giveAccountAccess(
      null,
      formOf({ taxpayer, account, toUsername: 'wati', action: ['books.account.view'], ...more })
    )
  const grants = () =>
    db
      .selectFrom('access_grants')
      .select(['id', 'taxpayer_id', 'record_kind', 'record_id', 'record_label', 'given_by', 'taken_back_at'])
      .select(sql<string>`ends_on::text`.as('ends_on'))
      .execute()
  expect(await give()).toEqual(denied)

  await signInAs(owner)
  expect(await give({ action: 'books.entry.view' })).toEqual(denied)
  expect(await give({ endsOn: '2999-12-31' })).toEqual({ ok: true })
  const [{ id, ...grant }] = await grants()
  expect(grant).toEqual({
    taxpayer_id: taxpayer,
    record_kind: 'books.account',
    record_id: account,
    record_label: '1900 Kas Siti',
    given_by: owner,
    taken_back_at: null,
    ends_on: '2999-12-31',
  })
  const back = () => actions.takeBackAccountGrant(null, formOf({ taxpayer, account, grantId: id }))
  await signInAs(keeper)
  expect(await back()).toEqual(denied)
  await signInAs(owner)
  expect(await back()).toEqual({ ok: true })
  expect((await grants())[0].taken_back_at).not.toBeNull()
})

test("an account of somebody else's books is not given away under a taxpayer the user keeps", async () => {
  const theirs = await addTaxpayerOf(other, household)
  await signInAs(other)
  await openBooks(theirs, 'IDR')
  const fields = { account: cash, toUsername: 'siti', action: ['books.account.view'] }
  for (const named of [theirs, taxpayer])
    expect(await actions.giveAccountAccess(null, formOf({ ...fields, taxpayer: named }))).toEqual(denied)
  expect(await db.selectFrom('access_grants').select('id').execute()).toEqual([])
})

test('the form sends foreign money as JSON, for saving and for the button', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  const bought = { what: 'bought', amount: '100', rate: '14000', day: '' }
  const lines = (foreign: string[], more = {}) => ({ account: [usd, cash], foreign, ...more })
  const purchase = { debit: ['1400000', ''], credit: ['', '1400000'] }
  for (const broken of ['x', '{', '[]', '{"what":1}', ''])
    expect(await save(lines([broken, ''], purchase))).toEqual({ ok: false, error: 'entry.foreignInvalid' })
  await expect(save(lines([JSON.stringify(bought), ''], purchase))).rejects.toThrow('redirect to')

  const form = formOf({
    taxpayer,
    date: '2026-03-02',
    description: '',
    ...lines([JSON.stringify({ what: 'out', amount: '50', rate: '', day: '' }), '']),
    debit: ['', ''],
    credit: ['', ''],
    memo: ['', ''],
  })
  expect(await actions.workOutEntry(null, form)).toEqual({ ok: true, values: ['700000.00', null] })
  expect(refresh).not.toHaveBeenCalled()
  expect(await entries()).toHaveLength(1)
})

test('giving an account away reads the form and shows the page again, and not after a refusal', async () => {
  const gone = await addUser(household, { switched_off_at: new Date() })
  const ani = await addAbleUser(household, { role: 'reader' })
  const account = await addPrivateCash(taxpayer, gone)
  const send = (to: string) => actions.giveAccount(null, formOf({ taxpayer, account, to }))
  expect(await send('')).toEqual(denied)
  expect(refresh).not.toHaveBeenCalled()
  expect(await send(ani)).toEqual({ ok: true })
  expect(refresh).toHaveBeenCalledOnce()
  await signInAs(ani)
  expect(await send(ani)).toEqual(denied)
})

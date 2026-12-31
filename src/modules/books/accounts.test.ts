import { db } from '@/db/client'
import { AccessDenied, can } from '@/modules/access/check'
import {
  addAbleUser,
  addGrant,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  signInAs,
} from '@/modules/access/test-support'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  accountOf,
  addAccount,
  changeAccount,
  giveAccount,
  ledgerOf,
  ledgerTotals,
  newOwners,
  ownerless,
  removeAccount,
  setPrivate,
  setTaxLine,
  storedAccount,
  unarchiveAccount,
} from './accounts'
import { cancelEntry, saveEntry } from './entries'
import { booksOf, lockBooks, openBooks } from './ledger'
import { accountId, addPrivateCash, closeIntoOther, enter, fieldsOf, openBooksOfKeeper } from './test-support'
import { resourceOf } from './visible'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))
vi.mock('./ledger', async (original) => {
  const ledger = await original<typeof import('./ledger')>()
  return { ...ledger, booksOf: vi.fn(ledger.booksOf) }
})

const BOOKKEEPING = [
  'books.account.create',
  'books.account.edit',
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
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const give = (to_user_id: string, actions: string[], record_id?: string, given_by = keeper) =>
  addGrant(
    { to_user_id, given_by, taxpayer_id: taxpayer, ...(record_id && { record_kind: 'books.account', record_id }) },
    actions
  )
const fresh = {
  code: '1300',
  name: 'Piutang Lain',
  flow: 'operating',
  type: 'asset',
  isCash: false,
  owner: '',
  currency: '',
}
const add = (more: Partial<typeof fresh> = {}) => addAccount(taxpayer, { ...fresh, ...more })
const stored = async (code: string) => storedAccount(taxpayer, await accountId(taxpayer, code))

test('adds an account, trimmed', async () => {
  expect(await add({ code: ' 1300 ', name: ' Piutang Lain ' })).toEqual(ok)
  expect(await stored('1300')).toMatchObject({ name: 'Piutang Lain', type: 'asset', is_cash: false, flow: 'operating' })
  expect(await add({ code: 'A.1-b', type: 'liability', isCash: true, flow: 'financing' })).toEqual(ok)
  expect(await stored('A.1-b')).toMatchObject({ type: 'liability', is_cash: false, owner_user_id: null })
})

test('the name of an account is stored without a NUL character', async () => {
  expect(await add({ name: '\0Piutang\0 Lain' })).toEqual(ok)
  expect(await stored('1300')).toMatchObject({ name: 'Piutang Lain' })
})

test('access that ends while an account is added is a refusal', async () => {
  vi.mocked(booksOf).mockResolvedValueOnce(null)
  expect(await add()).toEqual(refused('denied'))
})

test('refuses a code or a name that breaks its rule, a code in use, and what the form does not offer', async () => {
  for (const code of ['', '  ', '12345678901', 'a b', 'é'])
    expect(await add({ code })).toEqual(refused('accounts.invalid'))
  for (const name of ['', '   ', 'x'.repeat(101)]) expect(await add({ name })).toEqual(refused('accounts.invalid'))
  expect(await add({ code: '1000' })).toEqual(refused('accounts.codeTaken'))
  expect(await add({ type: 'cash' })).toEqual(refused('denied'))
  expect(await add({ flow: 'other' })).toEqual(refused('denied'))
  expect(await add({ isCash: true, owner })).toEqual(refused('denied'))

  const id = await accountId(taxpayer, '1200')
  const change = (more: object) => changeAccount(taxpayer, id, { code: '1200', name: 'A', flow: 'operating', ...more })
  expect(await change({ code: '1000' })).toEqual(refused('accounts.codeTaken'))
  expect(await change({ name: ' ' })).toEqual(refused('accounts.invalid'))
  expect(await change({ flow: 'other' })).toEqual(refused('denied'))
  expect(await stored('1200')).toMatchObject({ name: 'Receivables' })
  expect(await db.selectFrom('books_accounts').select('id').execute()).toHaveLength(12)
})

test("a cash account is the keeper's or, from the start private, the adder's", async () => {
  await give(other, BOOKKEEPING)
  await signInAs(other)
  expect(await add({ code: '1101', isCash: true })).toEqual(ok)
  expect(await stored('1101')).toMatchObject({ is_cash: true, owner_user_id: keeper, private: false })
  expect(await add({ code: '1102', isCash: true, owner: other })).toEqual(ok)
  expect(await stored('1102')).toMatchObject({ owner_user_id: other, private: true })
  expect(await add({ code: '1103', isCash: true, owner })).toEqual(refused('denied'))
})

test('changes code, name and group, and never the group of a cash account', async () => {
  const id = await accountId(taxpayer, '1200')
  expect(await changeAccount(taxpayer, id, { code: '1250', name: ' Tagihan ', flow: 'investing' })).toEqual(ok)
  expect(await stored('1250')).toMatchObject({ id, name: 'Tagihan', flow: 'investing' })
  const cash = await accountId(taxpayer, '1000')
  expect(await changeAccount(taxpayer, cash, { code: '1000', name: 'Kas', flow: 'financing' })).toEqual(ok)
  expect(await stored('1000')).toMatchObject({ name: 'Kas', flow: 'operating' })
})

test('without the permission, or under another taxpayer, nothing changes', async () => {
  const id = await accountId(taxpayer, '1200')
  const theirs = await addTaxpayerOf(other, household)
  const all = (of: string) => [
    changeAccount(of, id, { code: '1', name: 'A', flow: 'operating' }),
    setPrivate(of, id, true),
    removeAccount(of, id),
    unarchiveAccount(of, id),
  ]
  await signInAs(other)
  await openBooks(theirs, 'IDR')
  for (const of of [taxpayer, theirs]) expect(await Promise.all(all(of))).toEqual(Array(4).fill(refused('denied')))
  await give(other, ['books.account.view'])
  expect(await Promise.all(all(taxpayer))).toEqual(Array(4).fill(refused('denied')))
  expect(await add()).toEqual(refused('denied'))
  expect(await stored('1200')).toMatchObject({ name: 'Receivables', archived_at: null })
})

test('an account without lines is deleted with the grants on it, one with a line is archived and used again', async () => {
  const id = await accountId(taxpayer, '1200')
  await give(other, ['books.account.view'], id)
  expect(await removeAccount(taxpayer, id)).toEqual(ok)
  expect(await storedAccount(taxpayer, id)).toBeNull()
  expect(await db.selectFrom('access_grants').select('id').execute()).toEqual([])
  expect(await db.selectFrom('access_events').select('kind').execute()).toEqual([{ kind: 'grants_removed' }])

  const entry = await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  // A line of an older version keeps the account too.
  const elsewhere: [string, number][] = [
    ['1000', 5],
    ['4100', -5],
  ]
  await saveEntry(await fieldsOf(taxpayer, '2026-03-01', elsewhere, { entry, version: 1 }))
  const income = await accountId(taxpayer, '4000')
  expect(await removeAccount(taxpayer, income)).toEqual(ok)
  expect((await stored('4000'))!.archived_at).not.toBeNull()
  expect(await unarchiveAccount(taxpayer, income)).toEqual(ok)
  expect((await stored('4000'))!.archived_at).toBeNull()
})

test('only the owner of a cash account says whether it is private', async () => {
  const bank = await accountId(taxpayer, '1100')
  const theirs = await addPrivateCash(taxpayer, owner)
  expect(await setPrivate(taxpayer, bank, true)).toEqual(ok)
  expect(await stored('1100')).toMatchObject({ private: true })
  expect(await setPrivate(taxpayer, theirs, false)).toEqual(refused('denied'))
  expect(await setPrivate(taxpayer, await accountId(taxpayer, '1200'), true)).toEqual(refused('denied'))
  await give(owner, [...BOOKKEEPING, 'books.account.delete'])
  await signInAs(owner)
  expect(await setPrivate(taxpayer, bank, false)).toEqual(refused('denied'))
  expect(await setPrivate(taxpayer, theirs, false)).toEqual(ok)
})

test("the keeper's bookkeeping does not open another's cash account until its owner does", async () => {
  const theirs = await addPrivateCash(taxpayer, owner)
  await give(other, BOOKKEEPING)
  const answers = async () => {
    const account = (await storedAccount(taxpayer, theirs))!
    return [(await accountOf(taxpayer, theirs)) !== null, await can('books.account.post', resourceOf(account))]
  }
  await signInAs(other)
  expect(await answers()).toEqual([false, false])

  const grant = await give(other, ['books.account.view', 'books.account.post'], theirs, owner)
  expect(await answers()).toEqual([true, true])
  await db.deleteFrom('access_grants').where('id', '=', grant).execute()
  expect(await answers()).toEqual([false, false])
  await signInAs(owner)
  await setPrivate(taxpayer, theirs, false)
  await signInAs(other)
  expect(await answers()).toEqual([true, true])
})

test('the ledger runs its balance over everything before, on the side of the type', async () => {
  const at = (date: string, amount: number) =>
    enter(taxpayer, date, [
      ['1000', amount],
      ['4000', -amount],
    ])
  await at('2026-03-02', 20)
  await at('2026-03-01', 10)
  await at('2026-03-03', 40)
  await at('2026-03-03', 80)
  await cancelEntry(taxpayer, await at('2026-03-01', 99), 1)

  const ledger = async (code: string, period = {}, page = 1) => {
    const { lines, more } = await ledgerOf((await stored(code))!, period, page)
    return { more, lines: lines.map(({ date, number, balance }) => [date, number, balance]) }
  }
  const all = [
    ['2026-03-01', 2, '10.00'],
    ['2026-03-02', 1, '30.00'],
    ['2026-03-03', 3, '70.00'],
    ['2026-03-03', 4, '150.00'],
  ]
  expect(await ledger('1000')).toEqual({ more: false, lines: all })
  expect(await ledger('4000')).toEqual({ more: false, lines: all })
  expect(await ledger('1000', { from: '2026-03-02', to: '2026-03-02' })).toEqual({ more: false, lines: [all[1]] })
  expect(await ledger('1000', {}, 2)).toEqual({ more: false, lines: [] })
  expect(await ledger('1100')).toEqual({ more: false, lines: [] })
})

test('the ledger has 100 lines to a page, and the balance goes on over the pages', async () => {
  for (let one = 0; one < 2; one++) {
    const lines = Array.from({ length: 51 }, (): [string, number] => ['1000', 1])
    await enter(taxpayer, '2026-03-01', [...lines, ['4000', -51]])
  }
  const cash = (await stored('1000'))!
  const first = await ledgerOf(cash, {}, 1)
  expect([first.lines.length, first.more, first.lines[99].balance]).toEqual([100, true, '100.00'])
  const second = await ledgerOf(cash, {}, 2)
  expect([second.more, second.lines.map(({ balance }) => balance)]).toEqual([false, ['101.00', '102.00']])
  expect((await ledgerTotals(cash, {}))!.end).toBe(second.lines.at(-1)!.balance)
})

test('the totals of an account: its balance before, what raised and what lowered it, and its balance after', async () => {
  const at = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await at('2025-03-01', '1000', '4000', 3)
  await at('2026-03-01', '1000', '4000', 5)
  await at('2026-06-01', '4000', '1000', 1)
  await cancelEntry(taxpayer, await at('2026-04-01', '1000', '4000', 99), 1)
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await at('2026-03-02', '1000', '1900', 9)
  await at('2026-03-03', '1900', '4000', 4)
  await signInAs(keeper)

  const totals = async (code: string, period = {}) => {
    const found = (await ledgerTotals((await stored(code))!, period))!
    return [found.start, found.added, found.takenOff, found.end]
  }
  const year = { from: '2026-01-01', to: '2026-12-31' }
  // Cash counts the 9 of the entry the keeper may not see; the income account leaves its 4 out.
  expect(await totals('1000', year)).toEqual(['3.00', '14.00', '1.00', '16.00'])
  expect(await totals('4000', year)).toEqual(['3.00', '5.00', '1.00', '7.00'])
  expect(await totals('1000', { to: year.to })).toEqual(['0.00', '17.00', '1.00', '16.00'])
  expect(await totals('4000')).toEqual(['0.00', '8.00', '1.00', '7.00'])
  // Without a line in the period the balance stays, and without any line there is none.
  expect(await totals('1000', { from: '2027-01-01' })).toEqual(['16.00', '0.00', '0.00', '16.00'])
  expect(await totals('1100', year)).toEqual(['0.00', '0.00', '0.00', '0.00'])

  for (const code of ['1000', '4000'])
    for (const period of [year, {}])
      expect((await ledgerOf((await stored(code))!, period, 1)).lines.at(-1)!.balance).toBe(
        (await totals(code, period))[3]
      )

  const cash = (await stored('1000'))!
  await signInAs(other)
  expect(await ledgerTotals(cash, year)).toBeNull()
})

test('the totals of an expense and of a liability hold the first and the last day of the period', async () => {
  const at = (date: string, debit: string, credit: string, amount: number) =>
    enter(taxpayer, date, [
      [debit, amount],
      [credit, -amount],
    ])
  await at('2025-12-31', '5000', '2500', 100)
  await at('2026-01-01', '5000', '2500', 20)
  await at('2026-12-31', '2500', '5000', 3)
  await at('2027-01-01', '5000', '2500', 400)
  const year = { from: '2026-01-01', to: '2026-12-31' }
  for (const code of ['5000', '2500']) {
    const account = (await stored(code))!
    // 100 before, 20 on the first day, 3 off on the last; the 400 come a day later.
    expect(await ledgerTotals(account, year)).toEqual({
      start: '100.00',
      added: '20.00',
      takenOff: '3.00',
      end: '117.00',
    })
    expect((await ledgerOf(account, year, 1)).lines.at(-1)!.balance).toBe('117.00')
  }
})

test('an id that is none finds nothing', async () => {
  for (const id of ['x', '', randomUUID()]) {
    expect(await accountOf(taxpayer, id)).toBeNull()
    expect(await removeAccount(taxpayer, id)).toEqual(refused('denied'))
  }
})

test('a tax line is stored, and who chose it and when only with the one that leaves the account out', async () => {
  const set = async (code: string, line: string | null) => {
    const id = await accountId(taxpayer, code)
    await db.transaction().execute((trx) => setTaxLine(id, line, keeper, trx))
    const { tax_line, tax_line_by, tax_line_at } = (await stored(code))!
    return [tax_line, tax_line_by, tax_line_at instanceof Date]
  }
  expect(await set('4000', 'turnover')).toEqual(['turnover', null, false])
  expect(await set('4000', 'notForTax')).toEqual(['notForTax', keeper, true])
  expect(await set('4000', 'otherIncome')).toEqual(['otherIncome', null, false])
  expect(await set('4000', 'notForTax')).toEqual(['notForTax', keeper, true])
  expect(await set('4000', null)).toEqual([null, null, false])
})

test('a tax line for an account that is gone takes back what the transaction did before', async () => {
  const id = await accountId(taxpayer, '4000')
  const both = db.transaction().execute(async (trx) => {
    await setTaxLine(id, 'turnover', keeper, trx)
    await setTaxLine(randomUUID(), 'turnover', keeper, trx)
  })
  await expect(both).rejects.toThrow(AccessDenied)
  expect(await stored('4000')).toMatchObject({ tax_line: null })
})

test('closed books take no account, change none and make none private; a private one is still opened', async () => {
  const [bank, unused] = [await accountId(taxpayer, '1100'), await accountId(taxpayer, '1200')]
  expect(await setPrivate(taxpayer, bank, true)).toEqual(ok)
  await closeIntoOther(taxpayer, household, keeper)
  const before = await db.selectFrom('books_accounts').selectAll().orderBy('id').execute()
  const answers = [
    await add(),
    await changeAccount(taxpayer, unused, { code: '1250', name: 'Tagihan', flow: 'operating' }),
    await removeAccount(taxpayer, unused),
    await unarchiveAccount(taxpayer, unused),
    await setPrivate(taxpayer, await accountId(taxpayer, '1000'), true),
  ]
  expect(answers).toEqual(Array(5).fill(refused('closed')))
  expect(await db.selectFrom('books_accounts').selectAll().orderBy('id').execute()).toEqual(before)

  expect(await setPrivate(taxpayer, bank, false)).toEqual(ok)
  expect(await stored('1100')).toMatchObject({ private: false })
  // Whoever may not hears no more than before.
  await signInAs(other)
  expect(await add()).toEqual(refused('denied'))
})

test('an account that took over a balance is not made private, and the others are', async () => {
  await enter(taxpayer, '2025-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  const into = await closeIntoOther(taxpayer, household, keeper)
  const [cash, bank] = [await accountId(into, '1000'), await accountId(into, '1100')]
  expect(await setPrivate(into, cash, true)).toEqual(refused('accounts.carried'))
  expect(await storedAccount(into, cash)).toMatchObject({ private: false })
  expect(await setPrivate(into, cash, false)).toEqual(ok)
  expect(await setPrivate(into, bank, true)).toEqual(ok)
})

const codes = async () =>
  (
    await db.selectFrom('books_accounts').select(['code', 'name', 'type', 'flow', 'currency']).orderBy('code').execute()
  ).map(({ code, name, type, flow, currency }) => [code, name, type, flow, currency])

test('a cash account can be in another currency, and the first one brings the accounts for gain and loss', async () => {
  const usd = { code: '1010', name: 'Dolar', isCash: true, currency: ' usd ' }
  expect(await add(usd)).toEqual(ok)
  expect(await stored('1010')).toMatchObject({ currency: 'USD', is_cash: true })
  const all = await codes()
  expect(all).toHaveLength(15)
  expect(all).toContainEqual(['4900', 'Gain from currency exchange', 'income', 'operating', null])
  expect(all).toContainEqual(['5900', 'Loss from currency exchange', 'expense', 'operating', null])

  // They come once: whoever removed one does not get it back.
  await removeAccount(taxpayer, await accountId(taxpayer, '5900'))
  expect(await add({ ...usd, code: '1020', currency: 'AUD' })).toEqual(ok)
  expect((await codes()).map(([code]) => code)).not.toContain('5900')
})

test("the books' own currency, or none, is stored as none, and only a cash account has one", async () => {
  expect(await add({ code: '1010', isCash: true, currency: 'idr' })).toEqual(ok)
  expect(await add({ code: '1020', isCash: true, currency: ' ' })).toEqual(ok)
  expect(await add({ code: '1030', currency: 'USD' })).toEqual(ok)
  for (const code of ['1010', '1020', '1030']) expect(await stored(code)).toMatchObject({ currency: null })
  expect(await db.selectFrom('books_accounts').select('id').execute()).toHaveLength(15)
  for (const currency of ['XYZ', 'US', 'DOLLAR'])
    expect(await add({ code: '1040', isCash: true, currency })).toEqual(refused('open.currencyInvalid'))
})

test('a code for gain or loss that is taken stays as it is', async () => {
  await add({ code: '4900', name: 'Sewa', type: 'income' })
  expect(await add({ code: '5900', name: 'Dolar', isCash: true, currency: 'USD' })).toEqual(ok)
  const all = await codes()
  expect(all).toHaveLength(14)
  expect(all).toContainEqual(['4900', 'Sewa', 'income', 'operating', null])
  expect(all).toContainEqual(['5900', 'Dolar', 'asset', 'operating', 'USD'])
})

test('a line of an account in another currency has its amount there, below zero for what goes out', async () => {
  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  await enter(taxpayer, '2026-03-02', [
    ['4000', 2],
    ['1000', -2],
  ])
  const cash = (await stored('1000'))!
  // A saved line is never changed, so a copy of each with an amount in another currency is put beside it.
  const lines = await db.selectFrom('books_lines').selectAll().where('account_id', '=', cash.id).execute()
  await db
    .insertInto('books_lines')
    .values(lines.map(({ id: _, position, ...line }) => ({ ...line, position: position + 10, foreign_amount: '0.50' })))
    .execute()
  const { lines: shown } = await ledgerOf(cash, {}, 1)
  expect(shown.map((line) => line.foreign)).toEqual([null, '0.50', null, '-0.50'])
})

/** Somebody of the household who is switched off, with a private, a plain and an archived cash account. */
async function leftBehind() {
  const gone = await addUser(household, { display_name: 'Joko Contoh', role: 'reader', switched_off_at: new Date() })
  const [hidden, plain, archived] = [
    await addPrivateCash(taxpayer, gone, '1900'),
    await addPrivateCash(taxpayer, gone, '1901'),
    await addPrivateCash(taxpayer, gone, '1902'),
  ]
  await db.updateTable('books_accounts').set({ private: false }).where('id', '=', plain).execute()
  await db.updateTable('books_accounts').set({ archived_at: new Date() }).where('id', '=', archived).execute()
  const ani = await addAbleUser(household, { display_name: 'Ani Contoh', role: 'reader' })
  return { gone, hidden, plain, archived, ani }
}
const ownerOf = async (id: string) => (await storedAccount(taxpayer, id))!.owner_user_id
const switchOn = (user: string, switched_off_at: Date | null = null) =>
  db.updateTable('users').set({ switched_off_at }).where('id', '=', user).execute()
const grantsOn = async (id: string) =>
  (await db.selectFrom('access_grants').select('id').where('record_id', '=', id).execute()).length
const givenEvents = () =>
  db
    .selectFrom('access_events')
    .select(['actor_user_id', 'subject_user_id', 'detail'])
    .where('kind', '=', 'account_given')
    .execute()

test('an admin sees the cash accounts of a switched-off owner, and who may have them', async () => {
  const { gone, hidden, plain, archived, ani } = await leftBehind()
  await addUser(household, { display_name: 'Belum Masuk' })
  await addAbleUser(household, { display_name: 'Sudah Pergi', switched_off_at: new Date() })
  const line = (id: string, code: string) => ({ id, code, name: 'Kas Siti', owner: 'Joko Contoh' })
  const all = [line(hidden, '1900'), line(plain, '1901'), line(archived, '1902')]
  expect(await ownerless(taxpayer)).toEqual(all)
  expect(await newOwners(taxpayer)).toEqual([{ id: ani, name: 'Ani Contoh' }])

  const manager = await addUser(household, { role: 'manager' })
  await give(other, BOOKKEEPING)
  for (const user of [manager, ani, owner, other]) {
    await signInAs(user)
    expect([await ownerless(taxpayer), await newOwners(taxpayer)]).toEqual([[], []])
  }
  newBrowser()
  expect([await ownerless(taxpayer), await newOwners(taxpayer)]).toEqual([[], []])

  await signInAs(keeper)
  for (const id of ['x', randomUUID()]) expect([await ownerless(id), await newOwners(id)]).toEqual([[], []])
  await switchOn(gone)
  expect(await ownerless(taxpayer)).toEqual([])
  await switchOn(gone, new Date())
  await closeIntoOther(taxpayer, household, keeper)
  expect(await ownerless(taxpayer)).toEqual([])
})

test('an account given away has its new owner, stays private, and the access on it ends', async () => {
  const { gone, hidden, plain, archived, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await give(owner, ['books.account.view'], hidden)
  await give(other, ['books.account.view'], plain)
  await give(other, ['books.account.view'])
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(ok)
  expect(await storedAccount(taxpayer, hidden)).toMatchObject({ owner_user_id: ani, private: true, archived_at: null })
  expect([await grantsOn(hidden), await grantsOn(plain)]).toEqual([0, 1])
  expect(await db.selectFrom('access_grants').select('id').where('record_id', 'is', null).execute()).toHaveLength(1)
  expect(await givenEvents()).toEqual([
    { actor_user_id: keeper, subject_user_id: ani, detail: { household, taxpayer, account: hidden, from: gone } },
  ])

  expect(await accountOf(taxpayer, hidden)).toBeNull()
  await signInAs(ani)
  expect(await accountOf(taxpayer, hidden)).toMatchObject({ id: hidden })

  await signInAs(keeper)
  expect(await giveAccount(taxpayer, archived, ani)).toEqual(ok)
  expect(await storedAccount(taxpayer, archived)).toMatchObject({ owner_user_id: ani, archived_at: expect.any(Date) })
  expect((await ownerless(taxpayer)).map(({ id }) => id)).toEqual([plain])
  // Whoever comes back does not get it back.
  await switchOn(gone)
  expect(await ownerOf(hidden)).toBe(ani)
})

test('an admin takes a private account themself', async () => {
  const { hidden } = await leftBehind()
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', keeper).execute()
  expect(await accountOf(taxpayer, hidden)).toBeNull()
  expect(await giveAccount(taxpayer, hidden, keeper)).toEqual(ok)
  expect(await accountOf(taxpayer, hidden)).toMatchObject({ owner_user_id: keeper, private: true })
})

test('nobody else gives an account away, and none of an active owner', async () => {
  const { gone, hidden, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await give(other, [...BOOKKEEPING, 'books.account.delete'])
  const manager = await addAbleUser(household, { role: 'manager' })
  const theirs = await addTaxpayerOf(other, await addHousehold(), 'Warung Contoh')
  const isKept = async () => {
    expect([await ownerOf(hidden), await grantsOn(hidden), await givenEvents()]).toEqual([gone, 1, []])
  }

  for (const user of [manager, ani, owner, other]) {
    await signInAs(user)
    for (const to of [user, ani]) expect(await giveAccount(taxpayer, hidden, to)).toEqual(refused('denied'))
  }
  await signInAs(manager)
  await switchOn(manager, new Date())
  await expect(giveAccount(taxpayer, hidden, ani)).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  await expect(giveAccount(taxpayer, hidden, ani)).rejects.toThrow('redirect to /sign-in')
  await isKept()

  await signInAs(keeper)
  const able = await addAbleUser(await addHousehold())
  // Of another household, switched off, not set up yet, nobody, and no id.
  for (const to of [able, gone, manager, await addUser(household), randomUUID(), 'x', ''])
    expect(await giveAccount(taxpayer, hidden, to)).toEqual(refused('denied'))
  // An account of an active owner, one that is no cash account, one of other books, none, and no id.
  for (const id of [await accountId(taxpayer, '1000'), await accountId(taxpayer, '4000'), randomUUID(), 'x'])
    expect(await giveAccount(taxpayer, id, ani)).toEqual(refused('denied'))
  for (const of of [theirs, randomUUID(), 'x']) expect(await giveAccount(of, hidden, ani)).toEqual(refused('denied'))
  const second = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(second, 'IDR')
  expect(await giveAccount(second, hidden, ani)).toEqual(refused('denied'))
  await switchOn(gone)
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(refused('denied'))
  await isKept()
  expect(await ownerOf(await accountId(taxpayer, '1000'))).toBe(keeper)
})

test('in closed books no account is given away', async () => {
  const { gone, hidden, ani } = await leftBehind()
  await give(other, ['books.account.view'], hidden, gone)
  await closeIntoOther(taxpayer, household, keeper)
  expect(await giveAccount(taxpayer, hidden, ani)).toEqual(refused('closed'))
  expect([await ownerOf(hidden), await grantsOn(hidden), await givenEvents()]).toEqual([gone, 1, []])
})

test('of two admins who give one account at once, one is refused', async () => {
  const { hidden, ani } = await leftBehind()
  const dewi = await addAbleUser(household, { display_name: 'Dewi Contoh' })
  const { answers } = await db.transaction().execute(async (trx) => {
    await lockBooks(trx, taxpayer)
    const first = giveAccount(taxpayer, hidden, ani)
    await connectionsWait(1)
    await signInAs(dewi)
    const second = giveAccount(taxpayer, hidden, dewi)
    await connectionsWait(2)
    return { answers: Promise.all([first, second]) }
  })
  const both = await answers
  expect(both).toContainEqual(ok)
  expect(both).toContainEqual(refused('denied'))
  expect(await ownerOf(hidden)).toBe(both[0].ok ? ani : dewi)
  expect(await givenEvents()).toHaveLength(1)
})

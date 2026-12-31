import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { ownersToView } from '@/modules/assets/assets'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { addAccount } from './accounts'
import { cancelEntry, saveEntry } from './entries'
import { booksOf, booksToEnter, lockBooks, mayOpen, openBooks } from './ledger'
import { addPrivateCash, enter } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let keeper: string
let member: string
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  keeper = await addUser(household)
  member = await addUser(await addHousehold())
  taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
  await signInAs(keeper)
})

const ok = { ok: true }
const refused = (error: string) => ({ ok: false, error })
const give = (actions: string[], to_user_id = member) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)
const ledgers = () => db.selectFrom('books_ledgers').select(['taxpayer_id', 'currency', 'opened_by']).execute()
const accounts = () =>
  db
    .selectFrom('books_accounts')
    .select(['code', 'name', 'type', 'is_cash', 'flow', 'owner_user_id', 'private'])
    .orderBy('code')
    .execute()

test('opens the books with the twelve accounts, named in the language of the moment', async () => {
  expect(await booksOf(taxpayer)).toMatchObject({
    currency: null,
    suggestedCurrency: 'IDR',
    zone: 'Asia/Jakarta',
    country: 'ID',
    kind: 'person',
  })
  expect(await openBooks(taxpayer, ' idr ')).toEqual(ok)
  expect(await ledgers()).toEqual([{ taxpayer_id: taxpayer, currency: 'IDR', opened_by: keeper }])
  const cash = { type: 'asset', is_cash: true, flow: 'operating', owner_user_id: keeper, private: false }
  const plain = { is_cash: false, owner_user_id: null, private: false }
  expect(await accounts()).toEqual([
    { code: '1000', name: 'Cash', ...cash },
    { code: '1100', name: 'Bank', ...cash },
    { code: '1200', name: 'Receivables', type: 'asset', flow: 'operating', ...plain },
    { code: '1500', name: 'Fixed assets', type: 'asset', flow: 'investing', ...plain },
    { code: '1600', name: 'Investments', type: 'asset', flow: 'investing', ...plain },
    { code: '2000', name: 'Payables', type: 'liability', flow: 'operating', ...plain },
    { code: '2500', name: 'Loans', type: 'liability', flow: 'financing', ...plain },
    { code: '3000', name: 'Equity', type: 'equity', flow: 'financing', ...plain },
    { code: '4000', name: 'Income', type: 'income', flow: 'operating', ...plain },
    { code: '4100', name: 'Other income', type: 'income', flow: 'operating', ...plain },
    { code: '5000', name: 'Expenses', type: 'expense', flow: 'operating', ...plain },
    { code: '5100', name: 'Taxes', type: 'expense', flow: 'operating', ...plain },
  ])
})

test('opening twice changes nothing, also at once', async () => {
  expect(await Promise.all([openBooks(taxpayer, 'IDR'), openBooks(taxpayer, 'IDR')])).toEqual([ok, ok])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
  expect(await ledgers()).toHaveLength(1)
  expect(await accounts()).toHaveLength(12)
})

test('another currency is taken before the first entry and refused after it', async () => {
  await openBooks(taxpayer, 'IDR')
  expect(await openBooks(taxpayer, 'AUD')).toEqual(ok)
  expect(await ledgers()).toMatchObject([{ currency: 'AUD' }])
  expect(await accounts()).toHaveLength(12)

  await enter(taxpayer, '2026-03-01', [
    ['1000', 5],
    ['4000', -5],
  ])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  expect(await ledgers()).toMatchObject([{ currency: 'AUD' }])
})

test('an unknown currency, and a user who may not, open nothing', async () => {
  for (const currency of ['', 'XYZ', 'RUPIAH'])
    expect(await openBooks(taxpayer, currency)).toEqual(refused('open.currencyInvalid'))
  expect(await openBooks('x', 'IDR')).toEqual(refused('denied'))
  expect(await openBooks(randomUUID(), 'IDR')).toEqual(refused('denied'))
  await signInAs(member)
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  await give(['access.taxpayer.view'])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  expect(await ledgers()).toEqual([])
})

test('a bookkeeper who opens the books does not become the owner of the cash accounts', async () => {
  await give(['books.ledger.open'])
  await signInAs(member)
  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
  expect(await ledgers()).toMatchObject([{ opened_by: member }])
  const owners = (await accounts()).filter(({ is_cash }) => is_cash).map(({ owner_user_id }) => owner_user_id)
  expect(owners).toEqual([keeper, keeper])
})

test('while the books are not open nothing is stored, and who may not enter hears no more than that', async () => {
  const account = {
    code: '1300',
    name: 'Contoh',
    flow: 'operating',
    type: 'asset',
    isCash: false,
    owner: '',
    currency: '',
  }
  const entry = { taxpayer, date: '2026-03-01', description: 'Contoh', lines: [] }
  const answers = async () => [
    await addAccount(taxpayer, account),
    await saveEntry(entry),
    await cancelEntry(taxpayer, randomUUID(), 1),
  ]
  expect(await answers()).toEqual(Array(3).fill(refused('notOpened')))
  await signInAs(member)
  expect(await answers()).toEqual(Array(3).fill(refused('denied')))
  expect(await accounts()).toEqual([])
})

test('lists the taxpayers whose books the user may open, wherever they are', async () => {
  const elsewhere = await addHousehold()
  const stranger = await addUser(elsewhere)
  const theirs = await addTaxpayerOf(stranger, elsewhere, 'Bengkel Contoh')
  await addTaxpayerOf(stranger, elsewhere, 'Rahasia Contoh')
  await openBooks(taxpayer, 'IDR')
  const names = async () => (await booksToEnter()).map(({ name }) => name)
  expect(await names()).toEqual(['Toko Contoh'])

  await signInAs(member)
  expect(await names()).toEqual([])
  // Under the taxpayer of another household, with one action that opens it.
  await addGrant({ to_user_id: member, given_by: stranger, taxpayer_id: theirs }, ['books.report.view'])
  // A grant on a household's document has no taxpayer.
  const document = { record_kind: 'documents.household', record_id: taxpayer }
  await addGrant({ to_user_id: member, given_by: stranger, household_id: elsewhere, ...document }, [
    'documents.household.view',
  ])
  await addPrivateCash(taxpayer, member)
  expect(await names()).toEqual(['Bengkel Contoh', 'Toko Contoh'])
  expect(await booksOf(theirs)).toMatchObject({ household: 'Rumah Contoh', currency: null })
  expect(await booksOf('x')).toBeNull()

  await signInAs(stranger)
  expect(await names()).toEqual(['Bengkel Contoh', 'Rahasia Contoh'])
})

test('every user of a household reaches its taxpayers and their assets, whatever their role', async () => {
  await addTaxpayerOf(member, await addHousehold(), 'Rahasia Contoh')
  await signInAs(await addUser(household, { role: 'reader' }))
  for (const reached of [await booksToEnter(), await ownersToView()])
    expect(reached.map(({ id }) => id)).toEqual([taxpayer])
  expect(await openBooks(taxpayer, 'IDR')).toEqual(refused('denied'))
  await signInAs(await addUser(household, { role: 'manager' }))
  expect(await openBooks(taxpayer, 'IDR')).toEqual(ok)
})

test('a grant for one document opens neither the books nor the assets', async () => {
  const elsewhere = await addHousehold()
  const stranger = await addUser(elsewhere)
  const theirs = await addTaxpayerOf(stranger, elsewhere, 'Bengkel Contoh')
  const reached = async () => [await booksToEnter(), await ownersToView()].map((all) => all.map(({ id }) => id))
  const from = { to_user_id: member, given_by: stranger }
  const household = { record_kind: 'documents.household', record_id: randomUUID() }
  await addGrant({ ...from, household_id: elsewhere, ...household }, ['documents.household.view'])
  const personal = { record_kind: 'documents.personal', record_id: randomUUID() }
  await addGrant({ ...from, taxpayer_id: theirs, ...personal }, ['documents.personal.view'])

  await signInAs(member)
  expect(await reached()).toEqual([[], []])
  await addGrant({ ...from, taxpayer_id: theirs }, ['books.report.view'])
  expect(await reached()).toEqual([[theirs], []])
  await addGrant({ ...from, taxpayer_id: theirs }, ['assets.asset.view'])
  expect(await reached()).toEqual([[theirs], [theirs]])
})

test('lists the taxpayers the user keeps in another household, with books open or not', async () => {
  const names = async () => (await booksToEnter()).map(({ name }) => name)
  const closed = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await addTaxpayerOf(keeper, household, 'Rahasia Contoh')
  await openBooks(taxpayer, 'IDR')
  const away = await addUser(await addHousehold())
  await signInAs(away)
  expect(await names()).toEqual([])

  // The cash accounts stay with the keeper before.
  await db.updateTable('taxpayers').set({ keeper_user_id: away }).where('id', 'in', [taxpayer, closed]).execute()
  expect(await names()).toEqual(['Toko Contoh', 'Warung Contoh'])
})

/** Closes books in the table alone: nothing is carried. */
const closeRow = (carried_into: string) =>
  db
    .updateTable('books_ledgers')
    .set({ closed_on: '2025-12-31', carried_into })
    .where('taxpayer_id', '=', taxpayer)
    .execute()

test('closed books say when they closed and into whose, and whether the user may open those', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(taxpayer, 'IDR')
  expect(await booksOf(taxpayer)).toMatchObject({ closed: null })
  await closeRow(into)
  const closed = (mayEnter: boolean) => ({
    closed: { on: '2025-12-31', into: { id: into, name: 'Warung Contoh', mayEnter } },
  })
  expect(await booksOf(taxpayer)).toMatchObject(closed(true))
  await give(['access.taxpayer.view'])
  await signInAs(member)
  expect(await booksOf(taxpayer)).toMatchObject(closed(false))
})

test('closed books without an entry are not opened again, and their currency stays', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(taxpayer, 'IDR')
  expect(await mayOpen(taxpayer)).toBe(true)
  await closeRow(into)
  expect(await mayOpen(taxpayer)).toBe(false)
  expect(await openBooks(taxpayer, 'AUD')).toEqual(refused('closed'))
  expect(await ledgers()).toMatchObject([{ currency: 'IDR' }])
})

test('the lock says whether the books are closed', async () => {
  const into = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  const answer = (of = taxpayer) => db.transaction().execute((trx) => lockBooks(trx, of))
  expect(await answer()).toEqual({ isClosed: false })
  await openBooks(taxpayer, 'IDR')
  expect(await answer()).toEqual({ isClosed: false })
  await closeRow(into)
  expect(await answer()).toEqual({ isClosed: true })
  expect(await answer(into)).toEqual({ isClosed: false })
})

test('correcting the currency of the books empties that of an account which now has the same', async () => {
  await openBooks(taxpayer, 'IDR')
  const account = { name: 'Contoh', flow: 'operating', type: 'asset', isCash: true, owner: '' }
  await addAccount(taxpayer, { ...account, code: '1010', currency: 'USD' })
  await addAccount(taxpayer, { ...account, code: '1020', currency: 'AUD' })
  expect(await openBooks(taxpayer, 'USD')).toEqual(ok)
  const kept = db.selectFrom('books_accounts').select(['code', 'currency']).where('currency', 'is not', null)
  expect(await kept.execute()).toEqual([{ code: '1020', currency: 'AUD' }])
})

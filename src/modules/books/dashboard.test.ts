import { db } from '@/db/client'
import { addGrant, signInAs } from '@/modules/access/test-support'
import { beforeEach, expect, test, vi } from 'vitest'
import { dashboardOf } from './dashboard'
import { cancelEntry } from './entries'
import { firstYear } from './ledger'
import { sumOf } from './money'
import { balanceSheet, byMonth, profitLoss } from './reports'
import { addForeignCash, addPrivateCash, buy, enter, enterForeign, openBooksOfKeeper, out } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

const TODAY = '2026-03-15'

let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

const move = (date: string, debit: string, credit: string, amount: number) =>
  enter(taxpayer, date, [
    [debit, amount],
    [credit, -amount],
  ])
const give = (to_user_id: string, actions: string[]) =>
  addGrant({ to_user_id, given_by: keeper, taxpayer_id: taxpayer }, actions)
const addExpense = (code: string) =>
  db
    .insertInto('books_accounts')
    .values({ taxpayer_id: taxpayer, code, name: `Cost ${code}`, type: 'expense', flow: 'operating' })
    .execute()
const addCash = (code: string, archived_at: Date | null = null) =>
  db
    .insertInto('books_accounts')
    .values({
      taxpayer_id: taxpayer,
      code,
      name: `Cash ${code}`,
      type: 'asset',
      flow: 'operating',
      is_cash: true,
      owner_user_id: keeper,
      archived_at,
    })
    .execute()
const dashboard = async (year = '2026') => (await dashboardOf(taxpayer, year, TODAY))!
const balances = ({ cash }: Awaited<ReturnType<typeof dashboard>>) =>
  cash.accounts.map(({ code, now, before }) => [code, now, before])
const month = (income: string, expense: string) => ({ income, expense })
const NONE = month('0.00', '0.00')

/** Nine entries that count up to 15 March 2026, three of them up to 15 March 2025; one is cancelled, one is ahead. */
async function twoYears() {
  await move('2025-01-10', '1000', '4000', 100)
  await move('2025-02-01', '5000', '1000', 30)
  await move('2025-03-15', '1100', '4000', 40)
  await move('2025-03-16', '1000', '4000', 7)
  await move('2025-11-05', '5100', '1100', 20)
  await move('2026-01-05', '1000', '4000', 250)
  await cancelEntry(taxpayer, await move('2026-01-06', '1000', '4000', 77), 1)
  await move('2026-02-10', '1100', '4100', 50)
  await move('2026-02-11', '5000', '1000', 60)
  await move('2026-03-15', '5100', '1100', 15)
  await move('2026-03-16', '1000', '4000', 999)
}

test('this year stops today and stands beside the same days of last year', async () => {
  await twoYears()
  const found = await dashboard()
  expect(found.period).toEqual({ from: '2026-01-01', to: '2026-03-15' })
  expect(found.lastPeriod).toEqual({ from: '2025-01-01', to: '2025-03-15' })
  // Income 250 + 50, before 100 + 40. Expenses 60 + 15, before 30.
  expect(found.income).toEqual({ now: '300.00', before: '140.00' })
  expect(found.expense).toEqual({ now: '75.00', before: '30.00' })
  expect(found.result).toEqual({ now: '225.00', before: '110.00' })
  // 1000: 100 - 30 = 70 a year ago, then + 7 + 250 - 60 = 267. 1100: 40 a year ago, then - 20 + 50 - 15 = 55.
  expect(balances(found)).toEqual([
    ['1000', '267.00', '70.00'],
    ['1100', '55.00', '40.00'],
  ])
  expect([found.cash.now, found.cash.before]).toEqual(['322.00', '110.00'])
  // The same as the reports say for these days.
  const report = (await profitLoss(taxpayer, found.period))!
  expect([report.income.total, report.expense.total, report.result]).toEqual(['300.00', '75.00', '225.00'])
  const { asset } = (await balanceSheet(taxpayer, TODAY))!
  expect(sumOf(asset.rows.filter(({ account }) => account.is_cash).map(({ amount }) => amount))).toBe('322.00')
})

test('an earlier year is whole, and so is the one before it', async () => {
  await twoYears()
  const found = await dashboard('2025')
  expect(found.period).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  expect(found.lastPeriod).toEqual({ from: '2024-01-01', to: '2024-12-31' })
  // Income 100 + 40 + 7, expenses 30 + 20.
  expect(found.income).toEqual({ now: '147.00', before: '0.00' })
  expect(found.expense).toEqual({ now: '50.00', before: '0.00' })
  expect(found.result).toEqual({ now: '97.00', before: '0.00' })
  expect(balances(found)).toEqual([
    ['1000', '77.00', '0.00'],
    ['1100', '20.00', '0.00'],
  ])
  expect(found.months.now).toHaveLength(12)
  expect(found.months.now[10]).toEqual(month('0.00', '20.00'))
  expect(found.months.now).not.toContain(null)
  expect(found.ring.parts).toEqual([
    { name: 'Expenses', share: 0.6, before: 0 },
    { name: 'Taxes', share: 0.4, before: 0 },
  ])
})

test('the months of this year stop today, and those of last year are whole', async () => {
  await twoYears()
  const { months } = await dashboard()
  expect(months.now).toEqual([
    month('250.00', '0.00'),
    month('50.00', '60.00'),
    month('0.00', '15.00'),
    ...Array(9).fill(null),
  ])
  expect(months.before).toEqual([
    month('100.00', '0.00'),
    month('0.00', '30.00'),
    month('47.00', '0.00'),
    ...Array(7).fill(NONE),
    month('0.00', '20.00'),
    NONE,
  ])
})

test('the months sum to the profit and loss of the same days', async () => {
  await twoYears()
  const all = (await byMonth(taxpayer, '2026'))!
  // With the 999 of 16 March, and without the 77 that was cancelled.
  expect(all[2]).toEqual(month('999.00', '15.00'))
  const { income, expense } = (await profitLoss(taxpayer, { from: '2026-01-01', to: '2026-12-31' }))!
  expect([income.total, expense.total]).toEqual(['1299.00', '75.00'])
  expect(sumOf(all.map((one) => one.income))).toBe('1299.00')
  expect(sumOf(all.map((one) => one.expense))).toBe('75.00')
})

test('a cash account at zero is listed, an archived one only with a balance in one of the two years', async () => {
  await twoYears()
  await addCash('1010')
  await addCash('1020', new Date())
  await addCash('1030')
  await addCash('1040')
  await move('2025-02-20', '1030', '3000', 5)
  await move('2025-12-01', '1000', '1030', 5)
  await move('2025-12-02', '1040', '3000', 8)
  await db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('code', 'in', ['1030', '1040'])
    .execute()
  const found = await dashboard()
  expect(balances(found)).toEqual([
    ['1000', '272.00', '70.00'],
    ['1010', '0.00', '0.00'],
    ['1030', '0.00', '5.00'],
    ['1040', '8.00', '0.00'],
    ['1100', '55.00', '40.00'],
  ])
  expect([found.cash.now, found.cash.before]).toEqual(['335.00', '115.00'])
})

test('up to three expense accounts are a part each, with last year beside them', async () => {
  await move('2025-01-02', '5000', '1000', 30)
  await move('2025-06-02', '5100', '1000', 90)
  await move('2026-01-02', '5000', '1000', 60)
  await move('2026-01-03', '5100', '1000', 20)
  // Up to 15 March last year there was only the first account.
  expect((await dashboard()).ring.parts).toEqual([
    { name: 'Expenses', share: 0.75, before: 1 },
    { name: 'Taxes', share: 0.25, before: 0 },
  ])
  await addExpense('5200')
  await move('2026-01-04', '5200', '1000', 80)
  expect((await dashboard()).ring.parts).toEqual([
    { name: 'Cost 5200', share: 0.5, before: 0 },
    { name: 'Expenses', share: 0.375, before: 1 },
    { name: 'Taxes', share: 0.125, before: 0 },
  ])
})

test('more accounts are the three largest and the rest, without one that is not above zero', async () => {
  for (const code of ['5200', '5300', '5400', '5500', '5600']) await addExpense(code)
  await move('2025-01-02', '5000', '1000', 30)
  await move('2025-01-03', '5300', '1000', 10)
  await move('2025-01-04', '5600', '1000', 20)
  await move('2025-01-05', '1000', '5500', 10)
  await move('2026-01-02', '5400', '1000', 2)
  await move('2026-01-02', '5300', '1000', 8)
  await move('2026-01-02', '5200', '1000', 20)
  await move('2026-01-02', '5100', '1000', 20)
  await move('2026-01-02', '5000', '1000', 50)
  // More came back than was spent.
  await move('2026-01-03', '1000', '5500', 10)
  const { ring, expense } = await dashboard()
  // The ring is of 50 + 20 + 20 + 8 + 2 = 100, the box of 90. Last year it was 30 and 10 + 20 of 60.
  expect(ring.parts).toEqual([
    { name: 'Expenses', share: 0.5, before: 0.5 },
    { name: 'Taxes', share: 0.2, before: 0 },
    { name: 'Cost 5200', share: 0.2, before: 0 },
    { name: null, share: 0.1, before: 0.5 },
  ])
  expect(ring.parts.reduce((sum, { share }) => sum + share, 0)).toBeCloseTo(1)
  expect([ring.total, expense.now]).toEqual(['100.00', '90.00'])
})

test('without an expense above zero the ring has no part', async () => {
  await move('2026-01-03', '1000', '5000', 10)
  expect((await dashboard()).ring.parts).toEqual([])
})

test('each user gets the figures of what they may see, and the number of entries left out', async () => {
  await twoYears()
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.report.view', 'books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('2025-02-20', '1900', '4000', 4)
  await move('2026-02-20', '1900', '4000', 9)

  // The owner of the private account sees everything: 300 + 9, 140 + 4, and 4 + 9 = 13 on the account.
  const all = await dashboard()
  expect(all.income).toEqual({ now: '309.00', before: '144.00' })
  expect(all.months.now[1]).toEqual(month('59.00', '60.00'))
  expect(balances(all)).toContainEqual(['1900', '13.00', '4.00'])
  expect([all.cash.now, all.cash.before]).toEqual(['335.00', '114.00'])
  expect([all.hidden, all.hiddenBefore]).toEqual([0, 0])

  // The keeper sees neither the account nor the two entries on it.
  await signInAs(keeper)
  const own = await dashboard()
  expect(own.income).toEqual({ now: '300.00', before: '140.00' })
  expect(own.months.now[1]).toEqual(month('50.00', '60.00'))
  expect(own.months.before[1]).toEqual(month('0.00', '30.00'))
  expect(balances(own).map(([code]) => code)).toEqual(['1000', '1100'])
  expect([own.cash.now, own.cash.before]).toEqual(['322.00', '110.00'])
  expect([own.hidden, own.hiddenBefore]).toEqual([2, 1])

  // With the reports and no account there is nothing to sum: 9 + 2 entries are left out, 3 + 1 of them a year ago.
  await give(other, ['books.report.view'])
  await signInAs(other)
  const nothing = await dashboard()
  expect([nothing.income.now, nothing.expense.now, nothing.cash.now]).toEqual(['0.00', '0.00', '0.00'])
  expect([nothing.cash.accounts, nothing.ring.parts]).toEqual([[], []])
  expect([nothing.hidden, nothing.hiddenBefore]).toEqual([11, 4])
})

test('without the right to reports there are no figures, and without access no first year', async () => {
  await twoYears()
  await signInAs(other)
  expect(await firstYear(taxpayer)).toBeNull()
  await give(other, ['books.entry.view', 'books.account.view'])
  expect(await dashboardOf(taxpayer, '2026', TODAY)).toBeNull()
  expect(await byMonth(taxpayer, '2026')).toBeNull()
  expect(await firstYear(taxpayer)).toBe('2025')
})

test('the first year counts a cancelled entry and a hidden one, and has four digits', async () => {
  expect(await firstYear(taxpayer)).toBeNull()
  await cancelEntry(taxpayer, await move('2023-05-01', '1000', '4000', 1), 1)
  expect(await firstYear(taxpayer)).toBe('2023')
  await addPrivateCash(taxpayer, owner)
  await give(owner, ['books.entry.create', 'books.account.view', 'books.account.post'])
  await signInAs(owner)
  await move('0987-05-01', '1900', '4000', 1)
  await signInAs(keeper)
  expect(await firstYear(taxpayer)).toBe('0987')
})

test('an account in another currency shows its foreign amount at the end of the period', async () => {
  await addForeignCash(taxpayer, keeper)
  await addForeignCash(taxpayer, keeper, { code: '1020', currency: 'AUD' })
  await enterForeign(taxpayer, '2026-01-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  await enterForeign(taxpayer, '2026-03-01', [out('1010', '40', '560000'), ['5000', 560000]])
  // After the 15 March of `TODAY`.
  await enterForeign(taxpayer, '2026-03-20', [out('1010', '10', '140000'), ['5000', 140000]])
  const { cash } = await dashboard()
  expect(cash.accounts.map(({ code, now, foreign }) => [code, now, foreign])).toEqual([
    ['1000', '-1400000.00', null],
    ['1010', '840000.00', { currency: 'USD', amount: '60.00' }],
    ['1020', '0.00', { currency: 'AUD', amount: '0.00' }],
    ['1100', '0.00', null],
  ])
})

import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { makeAsset, pass, tamper } from '@/modules/assets/test-support'
import { cancelEntry } from '@/modules/books/entries'
import { openBooks } from '@/modules/books/ledger'
import { balanceSheet } from '@/modules/books/reports'
import {
  addForeignCash,
  addPrivateCash,
  buy,
  carry,
  enter,
  enterForeign,
  enterWith,
  moved,
  openBooksOfKeeper,
  openSecond,
  out,
  type Lines,
} from '@/modules/books/test-support'
import { sql } from 'kysely'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { figures, type AssetRow, type Figures, type Month } from './figures'
import { addAccountOf, archive, choose } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))

let household: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const of = async (year: string) => (await figures(taxpayer, year))!
const byCode = (rows: { code: string; amount: string }[]) => rows.map(({ code, amount }) => [code, amount])
const costsOf = ({ file }: Figures) => file.costs.map(({ line, rows, total }) => [line, byCode(rows), total])
/** Each row as its name, its cost and its amount; the name of an account is its code. */
const assetsOf = ({ file }: Figures) =>
  file.assets.rows.map((row: AssetRow) => [
    row.of === 'asset' ? (row.record?.name ?? 'unreadable') : `${row.of} ${row.account.code}`,
    row.cost,
    row.amount,
  ])
const month = (month: number | null, more: Partial<Month> = {}): Month => ({
  month,
  turnover: '0.00',
  turnoverSoFar: month === null ? null : '0.00',
  wages: '0.00',
  withheld: '0.00',
  paidOver: '0.00',
  income: '0.00',
  expenses: '0.00',
  result: '0.00',
  ...more,
})

test('the months, and the income and costs of the year', async () => {
  await addAccountOf(taxpayer, '1210', 'asset')
  await addAccountOf(taxpayer, '2100', 'liability')
  await addAccountOf(taxpayer, '4200', 'income')
  await addAccountOf(taxpayer, '4300', 'income')
  await addAccountOf(taxpayer, '4400', 'income')
  await addAccountOf(taxpayer, '5200', 'expense')
  await choose(taxpayer, keeper, {
    '1210': 'taxCredit',
    '2100': 'withheld',
    '4000': 'turnover',
    '5100': 'taxCredit',
    '5200': 'wages',
  })
  // Before and after the year.
  await enter(taxpayer, '2025-12-31', [['1000', 390], ['3000', -300], ['4000', -90]]) // prettier-ignore
  await enter(taxpayer, '2027-01-01', [['1000', 9], ['4000', -9]]) // prettier-ignore
  await enter(taxpayer, '2026-01-31', [['1000', 1000], ['4000', -1000]]) // prettier-ignore
  // A credit note, in a month without other turnover.
  await enter(taxpayer, '2026-02-01', [['4000', 150], ['1000', -150]]) // prettier-ignore
  // Withheld in March, paid over in April.
  await enter(taxpayer, '2026-03-25', [['5200', 400], ['2100', -40], ['1000', -360]]) // prettier-ignore
  await enter(taxpayer, '2026-04-10', [['2100', 40], ['1000', -40]]) // prettier-ignore
  await enter(taxpayer, '2026-04-30', [['1000', 500.25], ['4000', -500.25]]) // prettier-ignore
  const cancelled = await enter(taxpayer, '2026-05-01', [['1000', 999], ['4000', -999]]) // prettier-ignore
  await cancelEntry(taxpayer, cancelled, 1)
  await enter(taxpayer, '2026-06-01', [['1000', 70], ['4200', -70]]) // prettier-ignore
  await enter(taxpayer, '2026-06-02', [['1210', 12], ['5100', 8], ['1000', -20]]) // prettier-ignore
  await enter(taxpayer, '2026-07-01', [['1000', 5], ['4300', -5]]) // prettier-ignore
  // A part of the wages taken back, in a month without other wages.
  await enter(taxpayer, '2026-08-05', [['1000', 30], ['5200', -30]]) // prettier-ignore
  // The last day of the year.
  await enter(taxpayer, '2026-12-31', [['1000', 2], ['4000', -2]]) // prettier-ignore
  await archive(taxpayer, '4300')
  await archive(taxpayer, '4400')

  const seen = await of('2026')
  expect(seen.file.months).toEqual([
    month(1, { turnover: '1000.00', turnoverSoFar: '1000.00', income: '1000.00', result: '1000.00' }),
    // 1000 - 150
    month(2, { turnover: '-150.00', turnoverSoFar: '850.00', income: '-150.00', result: '-150.00' }),
    month(3, { turnoverSoFar: '850.00', wages: '400.00', withheld: '40.00', expenses: '400.00', result: '-400.00' }),
    // 850 + 500.25
    month(4, { turnover: '500.25', turnoverSoFar: '1350.25', paidOver: '40.00', income: '500.25', result: '500.25' }),
    month(5, { turnoverSoFar: '1350.25' }),
    // 70 without a tax line, less the 8 on an expense; the 12 on an asset account are no expense
    month(6, { turnoverSoFar: '1350.25', income: '70.00', expenses: '8.00', result: '62.00' }),
    month(7, { turnoverSoFar: '1350.25', income: '5.00', result: '5.00' }),
    month(8, { turnoverSoFar: '1350.25', wages: '-30.00', expenses: '-30.00', result: '30.00' }),
    ...[9, 10, 11].map((one) => month(one, { turnoverSoFar: '1350.25' })),
    // 1350.25 + 2
    month(12, { turnover: '2.00', turnoverSoFar: '1352.25', income: '2.00', result: '2.00' }),
    // Turnover: 1000 - 150 + 500.25 + 2. Income: 70 + 5 more. Wages: 400 - 30. Expenses: 8 more.
    month(null, {
      turnover: '1352.25',
      wages: '370.00',
      withheld: '40.00',
      paidOver: '40.00',
      income: '1427.25',
      expenses: '378.00',
      result: '1049.25',
    }),
  ])
  expect(costsOf(seen)).toEqual([
    ['turnover', [['4000', '1352.25']], '1352.25'],
    ['wages', [['5200', '370.00']], '370.00'],
    ['taxCredit', [['1210', '12.00'], ['5100', '8.00']], '20.00'], // prettier-ignore
  ])
  // The archived one with movement is listed; the one without is not counted. 4100, 4200, 4300 and 5000.
  expect(byCode(seen.file.unassigned.rows)).toEqual([['4200', '70.00'], ['4300', '5.00']]) // prettier-ignore
  expect(seen.file.unassigned.count).toBe(4)
  const about = (code: string) => {
    const found = seen.accounts.find(({ account }) => account.code === code)
    return found && [found.moved, found.stands, found.isUnassigned]
  }
  expect(about('4300')).toEqual(['5.00', false, true])
  expect(about('4400')).toEqual([null, false, true])
  expect(about('1210')).toEqual(['12.00', true, false])
  // Withheld and paid over: it moved, and nothing is left.
  expect(about('2100')).toEqual(['0.00', false, false])
  expect(about('3000')).toBeUndefined()

  // 390 + 1000 - 150 - 360 - 40 + 500.25 + 70 - 20 + 5 + 30 + 2
  expect(assetsOf(seen)).toEqual([['cash 1000', '1427.25', '1427.25'], ['rest 1210', '12.00', '12.00']]) // prettier-ignore
  expect(seen.file.assets.total).toBe('1439.25')
  // What was withheld is paid over.
  expect(seen.file.debts).toEqual({ rows: [], total: '0.00' })
})

test('a year without entries has zeros and no costs, and the assets and debts of before', async () => {
  await enter(taxpayer, '2024-03-01', [['1000', 100], ['2500', -60], ['2000', -40]]) // prettier-ignore
  const seen = await of('2026')
  expect(seen.file.months).toEqual([...Array(12).keys()].map((index) => month(index + 1)).concat(month(null)))
  expect([seen.file.costs, seen.file.unassigned.rows, seen.left]).toEqual([[], [], []])
  expect(seen.file.assets.total).toBe('100.00')
  expect(seen.file.debts.rows.map(({ account, amount }) => [account.code, amount])).toEqual([['2000', '40.00'], ['2500', '60.00']]) // prettier-ignore
  expect(seen.file.debts.total).toBe('100.00')
})

test('an account whose lines add up to zero has movement, and a line that does not fit counts as none', async () => {
  await choose(taxpayer, keeper, { '4000': 'turnover', '5000': 'lineOfAnotherCountry', '1200': 'withheld' })
  await enter(taxpayer, '2026-01-01', [['1000', 5], ['4000', -5]]) // prettier-ignore
  await enter(taxpayer, '2026-01-02', [['1000', -5], ['4000', 5]]) // prettier-ignore
  await enter(taxpayer, '2026-01-03', [['5000', 3], ['1200', -3]]) // prettier-ignore
  const seen = await of('2026')
  expect(costsOf(seen)).toEqual([['turnover', [['4000', '0.00']], '0.00']])
  expect(byCode(seen.file.unassigned.rows)).toEqual([['5000', '3.00']])
  expect(assetsOf(seen)).toEqual([['rest 1200', '-3.00', '-3.00']])
})

test('accounts that do not count are in no figure, and are named with their totals, by whom and when', async () => {
  await choose(taxpayer, owner, { '1100': 'notForTax' })
  await choose(taxpayer, keeper, {
    '1600': 'notForTax',
    '2500': 'notForTax',
    '4000': 'notForTax',
    '5000': 'notForTax',
  })
  // The next day in Jakarta.
  await db.updateTable('books_accounts').set({ tax_line_at: new Date('2026-03-01T18:00:00Z') }).where('tax_line', '=', 'notForTax').execute() // prettier-ignore
  await enter(taxpayer, '2025-05-05', [['1600', 7], ['5000', 3], ['1100', -10]]) // prettier-ignore
  await enter(taxpayer, '2026-02-01', [['1100', 200], ['4000', -200]]) // prettier-ignore
  await enter(taxpayer, '2026-02-02', [['5000', 30], ['1100', -30]]) // prettier-ignore
  await enter(taxpayer, '2026-02-03', [['1600', 50], ['1100', -50]]) // prettier-ignore
  await enter(taxpayer, '2026-02-04', [['1100', 80], ['2500', -80]]) // prettier-ignore
  await enter(taxpayer, '2026-03-01', [['1000', 11], ['4100', -11]]) // prettier-ignore
  // A debt that counts, beside the one left out.
  await enter(taxpayer, '2026-03-02', [['1000', 4], ['2000', -4]]) // prettier-ignore

  const { file, left } = await of('2026')
  const [siti, budi] = ['Siti Contoh', 'Budi Contoh'].map((by) => ({ by, on: '2026-03-02' }))
  expect(left.map(({ code, type, by, on, total }) => ({ code, type, by, on, total }))).toEqual([
    // -10 + 200 - 30 - 50 + 80, up to the end of the year
    { code: '1100', type: 'asset', ...siti, total: '190.00' },
    // 7 + 50
    { code: '1600', type: 'asset', ...budi, total: '57.00' },
    { code: '2500', type: 'liability', ...budi, total: '80.00' },
    { code: '4000', type: 'income', ...budi, total: '200.00' },
    // Within the year alone, so without the 3.
    { code: '5000', type: 'expense', ...budi, total: '30.00' },
  ])
  const only = { income: '11.00', result: '11.00' }
  expect(file.months).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, null].map((one) => month(one, one === 3 || !one ? only : {}))) // prettier-ignore
  expect(file.costs).toEqual([])
  expect(byCode(file.unassigned.rows)).toEqual([['4100', '11.00']])
  // 4100 and 5100
  expect(file.unassigned.count).toBe(2)
  expect(file.assets.rows).toMatchObject([{ of: 'cash', account: { code: '1000' }, amount: '15.00' }])
  expect(file.assets.total).toBe('15.00')
  expect(file.debts).toMatchObject({ rows: [{ account: { code: '2000' }, amount: '4.00' }], total: '4.00' })
  for (const code of ['1100', '1600', '2500', '4000', '5000']) expect(JSON.stringify(file)).not.toContain(`"${code}"`)

  // Without an entry the total is zero, and the account is named all the same.
  expect((await of('2024')).left.map(({ total }) => total)).toEqual(['0.00', '0.00', '0.00', '0.00', '0.00'])
})

test('an asset follows its account, and the assets add up to the balance sheet without what is left out', async () => {
  const names = ['Rumah', 'Kebun', 'Mobil', 'Kapal', 'Motor', 'Perahu', 'Sawah']
  const [house, garden, car, ship, bike, boat, field] = await Promise.all(
    names.map((name) => makeAsset(taxpayer, keeper, { name }))
  )
  const post = (date: string, ...lines: Lines) => enterWith(taxpayer, date, lines)
  await choose(taxpayer, keeper, { '1600': 'notForTax' })
  await post('2024-01-01', ['1000', 1000], ['3000', -1000])
  await post('2024-02-01', ['1500', 100, house], ['1000', -100])
  // Bought on the account left out.
  await post('2024-02-02', ['1600', 20, garden], ['1000', -20])
  // Moved there in 2026.
  await post('2024-02-03', ['1500', 30, car], ['1000', -30])
  await post('2026-03-01', ['1600', 30, car], ['1500', -30, car])
  // Partly on each.
  await post('2024-02-04', ['1500', 40, ship], ['1600', 5, ship], ['1000', -45])
  // Moved there and sold in the same year.
  await post('2024-02-05', ['1500', 60, bike], ['1000', -60])
  await post('2026-04-01', ['1600', 60, bike], ['1500', -60, bike])
  await post('2026-05-01', ['1000', 60], ['1600', -60, bike])
  // Sold in 2026, and never there.
  await post('2024-02-06', ['1500', 25, boat], ['1000', -25])
  await post('2026-06-01', ['1000', 25], ['1500', -25, boat])
  // Moved there after the year.
  await post('2024-02-07', ['1500', 9, field], ['1000', -9])
  await post('2027-01-01', ['1600', 9, field], ['1500', -9, field])
  // Without an asset: on an account that is there for assets, and a receivable.
  await post('2024-03-01', ['1500', 3], ['1200', 14], ['1000', -17])
  // A payment on an account left out does not leave the asset out.
  await choose(taxpayer, keeper, { '5000': 'notForTax' })
  await post('2024-03-02', ['5000', 1, house], ['2000', -1])

  const of2025 = await of('2025')
  // 1000 - 100 - 20 - 30 - 45 - 60 - 25 - 9 - 17
  expect(assetsOf(of2025)).toEqual([
    ['cash 1000', '694.00', '694.00'],
    ['Mobil', '30.00', '30.00'],
    ['Motor', '60.00', '60.00'],
    ['Perahu', '25.00', '25.00'],
    ['Rumah', '100.00', '100.00'],
    ['Sawah', '9.00', '9.00'],
    ['rest 1200', '14.00', '14.00'],
    // 3 without an asset, and the 40 of the ship, which does not count
    ['rest 1500', '43.00', '43.00'],
  ])
  const of2026 = await of('2026')
  expect(assetsOf(of2026)).toEqual([
    // 694 + 60 + 25
    ['cash 1000', '779.00', '779.00'],
    ['Perahu', '25.00', '0.00'],
    ['Rumah', '100.00', '100.00'],
    ['Sawah', '9.00', '9.00'],
    ['rest 1200', '14.00', '14.00'],
    ['rest 1500', '43.00', '43.00'],
  ])
  expect(of2026.file.assets.rows[1]).toMatchObject({ sold: '2026' })
  const of2027 = await of('2027')
  expect(assetsOf(of2027)).toEqual([
    ['cash 1000', '779.00', '779.00'],
    ['Rumah', '100.00', '100.00'],
    ['rest 1200', '14.00', '14.00'],
    ['rest 1500', '43.00', '43.00'],
  ])

  // All assets are 1000 in each year; left out are 20 + 5, then 30 more, then 9 more.
  for (const [year, seen, total, out] of [
    ['2025', of2025, '975.00', '25.00'],
    ['2026', of2026, '945.00', '55.00'],
    ['2027', of2027, '936.00', '64.00'],
  ] as const) {
    expect(seen.file.assets.total).toBe(total)
    expect(seen.left.find(({ code }) => code === '1600')!.total).toBe(out)
    expect((await balanceSheet(taxpayer, `${year}-12-31`))!.asset.total).toBe('1000.00')
  }
})

test('the assets come by group, those without one later, and what cannot be read last', async () => {
  const names = ['Zebra', 'Mobil', 'Tanah', 'Rusak']
  const groups = ['B', undefined, 'A', 'A']
  const ids: string[] = []
  for (const [index, name] of names.entries()) {
    const id = await makeAsset(taxpayer, keeper, { name, group: groups[index] })
    ids.push(id)
    await enterWith(taxpayer, '2026-05-01', [['1500', 10, id], ['2000', -10]]) // prettier-ignore
  }
  await tamper(sql`update asset_versions set data = 'x' where asset_id = ${ids[3]}`)
  expect(assetsOf(await of('2026')).map(([name]) => name)).toEqual(['Tanah', 'Zebra', 'Mobil', 'unreadable'])
})

test('what rests on an account the user may not see is left out and counted', async () => {
  const cash = await addPrivateCash(taxpayer, owner)
  await choose(taxpayer, keeper, { '1600': 'notForTax' })
  const asset = await makeAsset(taxpayer, keeper)
  await enterWith(taxpayer, '2026-02-01', [['1500', 50, asset], ['1000', -50]]) // prettier-ignore
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'assets.asset.view',
    'books.account.post',
    'books.account.view',
    'books.entry.create',
    'books.report.view',
  ])
  await signInAs(owner)
  await enterWith(taxpayer, '2026-03-01', [['1600', 10, asset], ['1900', -10]]) // prettier-ignore
  await enter(taxpayer, '2027-03-01', [['1900', 4], ['4000', -4]]) // prettier-ignore

  // The owner sees that a line of the asset is on the account left out.
  const own = await of('2026')
  expect(own.file.hidden).toBe(0)
  expect(assetsOf(own)).toEqual([
    ['cash 1000', '-50.00', '-50.00'],
    ['cash 1900', '-10.00', '-10.00'],
    ['rest 1500', '50.00', '50.00'],
  ])
  expect(own.left[0].total).toBe('10.00')

  await signInAs(keeper)
  const seen = await of('2026')
  // The entry of 2027 is not among those up to the end of the year.
  expect(seen.file.hidden).toBe(1)
  expect(assetsOf(seen)).toEqual([['cash 1000', '-50.00', '-50.00'], ['Tanah Contoh', '50.00', '50.00']]) // prettier-ignore
  expect(seen.left[0].total).toBe('0.00')
  for (const secret of ['Kas Siti', '"1900"', cash, '"10.00"']) expect(JSON.stringify(seen)).not.toContain(secret)
  expect((await of('2027')).file.hidden).toBe(2)

  // Left out, a private account is named to its owner alone.
  await choose(taxpayer, owner, { '1900': 'notForTax' })
  expect((await of('2026')).left.map(({ code }) => code)).toEqual(['1600'])
  await signInAs(owner)
  expect((await of('2026')).left.map(({ code }) => code)).toEqual(['1600', '1900'])
})

test('nobody gets figures without both rights, without open books, or in a country without lines', async () => {
  const closed = await addTaxpayerOf(keeper, household)
  expect(await figures(closed, '2026')).toBeNull()
  expect(await figures('x', '2026')).toBeNull()

  await signInAs(other)
  expect(await figures(taxpayer, '2026')).toBeNull()
  const give = (action: string) => addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [action])
  await give('books.report.view')
  expect(await figures(taxpayer, '2026')).toBeNull()
  await db.deleteFrom('access_grant_actions').execute()
  await give('assets.asset.view')
  expect(await figures(taxpayer, '2026')).toBeNull()
  await give('books.report.view')
  // No account is given, so none is named.
  expect(await figures(taxpayer, '2026')).toMatchObject({ accounts: [], left: [] })

  await signInAs(keeper)
  await db.updateTable('households').set({ country: 'AU' }).execute()
  expect(await figures(taxpayer, '2026')).toBeNull()
})

test('an asset that went into other books is in the file of who held it at the end of the year', async () => {
  const to = await addTaxpayerOf(keeper, household, 'Warung Contoh')
  await openBooks(to, 'IDR')
  const asset = await makeAsset(taxpayer, keeper)
  await enterWith(taxpayer, '2024-05-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore
  await pass(asset, taxpayer, to, '2026-01-01', keeper)
  // Before the cost is taken off it is still an amount of the old books, which no asset of theirs has.
  expect(assetsOf(await of('2026'))).toEqual([['rest 1500', '100.00', '100.00']])
  await enterWith(taxpayer, '2026-01-01', [['1500', -100, asset], ['2000', 100]]) // prettier-ignore
  await enterWith(to, '2026-01-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore

  const inFile = async (books: string, year: string) => assetsOf((await figures(books, year))!)
  const held = [['Tanah Contoh', '100.00', '100.00']]
  expect(await inFile(taxpayer, '2025')).toEqual(held)
  expect(await inFile(taxpayer, '2026')).toEqual([])
  expect(await inFile(to, '2025')).toEqual([])
  expect(await inFile(to, '2026')).toEqual(held)

  await pass(asset, to, taxpayer, '2027-03-01', keeper)
  await enterWith(to, '2027-03-01', [['1500', -100, asset], ['2000', 100]]) // prettier-ignore
  await enterWith(taxpayer, '2027-03-01', [['1500', 100, asset], ['2000', -100]]) // prettier-ignore
  expect(await inFile(taxpayer, '2026')).toEqual([])
  expect(await inFile(taxpayer, '2027')).toEqual(held)
  expect(await inFile(to, '2026')).toEqual(held)
  expect(await inFile(to, '2027')).toEqual([])
})

test('what is carried over counts in the balances of one of the books, and in no month', async () => {
  const into = await openSecond(keeper, household)
  for (const books of [taxpayer, into]) {
    await addAccountOf(books, '1210', 'asset')
    await addAccountOf(books, '2100', 'liability')
    await addAccountOf(books, '5200', 'expense')
    await choose(books, keeper, { '1210': 'taxCredit', '2100': 'withheld', '4000': 'turnover', '5200': 'wages' })
  }
  await enter(taxpayer, '2025-11-01', [['1000', 1000], ['4000', -1000]]) // prettier-ignore
  await enter(taxpayer, '2025-12-25', [['5200', 400], ['2100', -40], ['1000', -360]]) // prettier-ignore
  await enter(taxpayer, '2025-12-26', [['1210', 12], ['1000', -12]]) // prettier-ignore
  const old = await of('2025')
  expect(costsOf(old)).toContainEqual(['taxCredit', [['1210', '12.00']], '12.00'])
  expect(old.file.months[11]).toEqual(
    month(12, { turnoverSoFar: '1000.00', wages: '400.00', withheld: '40.00', expenses: '400.00', result: '-400.00' })
  )
  expect(await carry(taxpayer, into, keeper)).toEqual({ ok: true })
  // Paid over in January, from the new books.
  await enter(into, '2026-01-10', [['2100', 40], ['1000', -40]]) // prettier-ignore

  expect(await of('2025')).toEqual(old)
  const nothing = [...Array.from({ length: 12 }, (_, index) => month(index + 1)), month(null)]
  const empty = async (books: string, year: string) => {
    const seen = (await figures(books, year))!
    expect(seen.file.months).toEqual(nothing)
    expect(costsOf(seen)).toEqual([])
    expect(assetsOf(seen)).toEqual([])
    expect([seen.file.assets.total, seen.file.debts]).toEqual(['0.00', { rows: [], total: '0.00' }])
  }
  // The old books in the new year, and the new books in the old one.
  await empty(taxpayer, '2026')
  await empty(into, '2025')

  const seen = (await figures(into, '2026'))!
  // The 40 carried over are not withheld in January; they are paid over there.
  const [january, ...others] = nothing
  expect(seen.file.months).toEqual([
    { ...january, paidOver: '40.00' },
    ...others.slice(0, -1),
    { ...others.at(-1)!, paidOver: '40.00' },
  ])
  // The 12 paid in advance stand among the assets and are not paid again.
  expect(costsOf(seen)).toEqual([])
  // 1000 - 360 - 12 - 40
  expect(assetsOf(seen)).toEqual([
    ['cash 1000', '588.00', '588.00'],
    ['rest 1210', '12.00', '12.00'],
  ])
  expect(seen.file.debts).toEqual({ rows: [], total: '0.00' })
})

test('an asset that went along is in the file of one of the books each year', async () => {
  const into = await openSecond(keeper, household)
  const land = await makeAsset(taxpayer, keeper)
  await enterWith(taxpayer, '2025-05-01', [['1500', 300, land], ['3000', -300]]) // prettier-ignore
  await carry(taxpayer, into, keeper)
  const listed = async (books: string, year: string) => assetsOf((await figures(books, year))!)
  const row = [['Tanah Contoh', '300.00', '300.00']]
  expect([await listed(taxpayer, '2025'), await listed(into, '2025')]).toEqual([row, []])
  expect([await listed(taxpayer, '2026'), await listed(into, '2026')]).toEqual([[], row])
})

const purchasesOf = ({ file }: Figures) =>
  file.assets.rows.flatMap((row) =>
    row.of !== 'asset' && row.purchase
      ? [[row.account.code, row.purchase.day, row.purchase.amount, row.purchase.rate, row.cost, row.amount]]
      : []
  )

test('foreign money is listed purchase by purchase at its own rate, as held at the end of the year', async () => {
  const usd = await addForeignCash(taxpayer, keeper)
  await enterForeign(taxpayer, '2025-01-05', [buy('1010', '100', '14000'), ['3000', -1400000]])
  await enterForeign(taxpayer, '2025-02-10', [buy('1010', '100', '16000'), ['3000', -1600000]])
  await enterForeign(taxpayer, '2025-03-01', [out('1010', '100', '1400000'), ['5000', 1400000]])
  await enterForeign(taxpayer, '2025-04-01', [buy('1010', '5', '15000'), ['3000', -75000]])
  await enterForeign(taxpayer, '2026-01-10', [buy('1010', '1', '17000'), ['3000', -17000]])
  await enterForeign(taxpayer, '2026-01-11', [out('1010', '100', '1600000'), ['5000', 1600000]])
  const year = await of('2025')
  expect(purchasesOf(year)).toEqual([
    ['1010', '2025-02-10', '100.00', '16000', '1600000.00', '1600000.00'],
    ['1010', '2025-04-01', '5.00', '15000', '75000.00', '75000.00'],
  ])
  expect(year.file.assets.rows).toHaveLength(2)
  expect(year.file.assets.rows[0]).toMatchObject({ of: 'cash', purchase: { currency: 'USD' } })
  expect(year.file.assets.total).toBe('1675000.00')
  expect(purchasesOf(await of('2026')).map(([, day]) => day)).toEqual(['2025-04-01', '2026-01-10'])

  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const without = await of('2025')
  expect(without.file.assets.rows).toEqual([])
  expect(without.left).toMatchObject([{ id: usd, total: '1675000.00' }])
})

test('foreign money from a private account is listed with its day and rate, and nothing else of that account', async () => {
  const secret = await addForeignCash(taxpayer, owner, { code: '1900', name: 'Kas Siti', isPrivate: true })
  const usd = await addForeignCash(taxpayer, keeper)
  const actions = ['books.entry.create', 'books.entry.view', 'books.account.post', 'books.account.view']
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, actions)
  await signInAs(owner)
  await enterForeign(taxpayer, '2025-06-01', [buy('1900', '100', '14000', '2025-05-31'), ['3000', -1400000]])
  await enterForeign(taxpayer, '2025-07-01', [out('1900', '40', '560000'), moved('1010', '40', '560000')])
  await signInAs(keeper)
  const { file } = await of('2025')
  expect(file.assets.rows).toMatchObject([
    { amount: '560000.00', purchase: { day: '2025-05-31', amount: '40.00', rate: '14000', currency: 'USD' } },
  ])
  expect(file.hidden).toBe(2)
  for (const word of [secret, 'Kas Siti', '1900']) expect(JSON.stringify(file)).not.toContain(word)

  // Marked as not for tax it is left out with the same value, though the user may open no entry on it.
  await choose(taxpayer, keeper, { '1010': 'notForTax' })
  const marked = await of('2025')
  expect(marked.file.assets.rows).toEqual([])
  expect(marked.left).toMatchObject([{ id: usd, total: '560000.00' }])
  expect(marked.accounts.find(({ account }) => account.id === usd)?.stands).toBe(true)
  const before = await of('2024')
  expect(before.left).toMatchObject([{ id: usd, total: '0.00' }])
  expect(before.accounts.find(({ account }) => account.id === usd)?.stands).toBe(false)
  for (const word of [secret, 'Kas Siti', '"1900"']) expect(JSON.stringify(marked)).not.toContain(word)
})

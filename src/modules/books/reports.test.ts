import { db } from '@/db/client'
import { addGrant, addTaxpayerOf, signInAs } from '@/modules/access/test-support'
import { beforeEach, expect, test, vi } from 'vitest'
import { cancelEntry } from './entries'
import { openBooks } from './ledger'
import { balanceSheet, cashFlow, combined, ownZone, profitLoss, reportDates, type Section } from './reports'
import { addPrivateCash, enter, openBooksOfKeeper } from './test-support'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('./test-support'))

let household: string
let elsewhere: string
let keeper: string
let owner: string
let other: string
let taxpayer: string

beforeEach(async () => {
  ;({ household, elsewhere, keeper, owner, other, taxpayer } = await openBooksOfKeeper())
})

const year = { from: '2026-01-01', to: '2026-12-31' }
const rowsOf = ({ rows, total }: Section<unknown>) => ({
  rows: Object.fromEntries(rows.map(({ account, amount }) => [account.code, amount])),
  total,
})

async function inventedYear() {
  const entries: [date: string, lines: [string, number][]][] = [
    // Last year: the start of this one.
    [
      '2025-12-31',
      [
        ['1000', 1000],
        ['3000', -1000],
      ],
    ],
    [
      '2026-01-01',
      [
        ['1000', 500],
        ['4000', -500],
      ],
    ],
    [
      '2026-02-01',
      [
        ['1500', 300],
        ['1000', -300],
      ],
    ],
    [
      '2026-03-01',
      [
        ['1100', 200],
        ['2500', -200],
      ],
    ],
    // Cash and a payable on one expense.
    [
      '2026-04-01',
      [
        ['5000', 90.5],
        ['1000', -40.25],
        ['2000', -50.25],
      ],
    ],
    // Between two cash accounts.
    [
      '2026-05-01',
      [
        ['1100', 60],
        ['1000', -60],
      ],
    ],
    // No cash at all.
    [
      '2026-06-01',
      [
        ['1200', 25],
        ['4100', -25],
      ],
    ],
    [
      '2027-01-01',
      [
        ['1000', 9],
        ['4000', -9],
      ],
    ],
  ]
  for (const [date, lines] of entries) await enter(taxpayer, date, lines)
  await cancelEntry(
    taxpayer,
    await enter(taxpayer, '2026-07-01', [
      ['1000', 77],
      ['4000', -77],
    ]),
    1
  )
}

test('the balance sheet balances and shows the result so far under equity', async () => {
  await inventedYear()
  const { asset, liability, equity, resultSoFar } = (await balanceSheet(taxpayer, year.to))!
  expect(rowsOf(asset)).toEqual({
    rows: { '1000': '1099.75', '1100': '260.00', '1200': '25.00', '1500': '300.00' },
    total: '1684.75',
  })
  expect(rowsOf(liability)).toEqual({ rows: { '2000': '50.25', '2500': '200.00' }, total: '250.25' })
  expect(resultSoFar).toBe('434.50')
  expect(rowsOf(equity)).toEqual({ rows: { '3000': '1000.00' }, total: '1434.50' })
})

test('an account that stands at zero is left off the balance sheet', async () => {
  await enter(taxpayer, '2026-01-01', [
    ['1000', 5],
    ['2000', -5],
  ])
  await enter(taxpayer, '2026-01-02', [
    ['2000', 5],
    ['1100', -5],
  ])
  const { asset, liability } = (await balanceSheet(taxpayer, year.to))!
  expect(rowsOf(asset)).toEqual({ rows: { '1000': '5.00', '1100': '-5.00' }, total: '0.00' })
  expect(rowsOf(liability)).toEqual({ rows: {}, total: '0.00' })
})

test('profit and loss has the movement of the period alone', async () => {
  await inventedYear()
  const { income, expense, result } = (await profitLoss(taxpayer, year))!
  expect(rowsOf(income)).toEqual({ rows: { '4000': '500.00', '4100': '25.00' }, total: '525.00' })
  expect(rowsOf(expense)).toEqual({ rows: { '5000': '90.50' }, total: '90.50' })
  expect(result).toBe('434.50')
})

test('the cash flow groups the other side, and start plus net change is the cash at the end', async () => {
  await inventedYear()
  const { start, groups, netChange, end } = (await cashFlow(taxpayer, year))!
  expect(start).toBe('1000.00')
  expect(groups.map((group) => [group.of, rowsOf(group)])).toEqual([
    ['operating', { rows: { '2000': '50.25', '4000': '500.00', '5000': '-90.50' }, total: '459.75' }],
    ['investing', { rows: { '1500': '-300.00' }, total: '-300.00' }],
    ['financing', { rows: { '2500': '200.00' }, total: '200.00' }],
  ])
  expect(netChange).toBe('359.75')
  // What the two cash accounts hold on the balance sheet of that day: 1099.75 and 260.00.
  expect(end).toBe('1359.75')
})

test('the dates of a report have their defaults, each by itself', () => {
  const zone = 'Asia/Jakarta'
  vi.useFakeTimers({ now: new Date('2026-12-31T23:00:00Z') })
  try {
    const defaults = { asOf: '2027-01-01', from: '2027-01-01', to: '2027-12-31' }
    expect(reportDates({}, zone)).toEqual(defaults)
    expect(reportDates({ asOf: '2026-02-30', from: '2026-07-01', to: 'x' }, zone)).toEqual({
      ...defaults,
      from: '2026-07-01',
    })
    expect(reportDates({ asOf: '2020-01-01', from: '2028-01-01' }, zone)).toEqual({ ...defaults, asOf: '2020-01-01' })
  } finally {
    vi.useRealTimers()
  }
})

test('the combined view adds up one currency, and gives another its own table', async () => {
  const [warung, bengkel] = [
    await addTaxpayerOf(keeper, household, 'Warung Contoh'),
    await addTaxpayerOf(keeper, household, 'Bengkel Contoh'),
  ]
  // Open to nobody else, and not open at all.
  const hidden = await addTaxpayerOf(other, elsewhere, 'Rahasia Contoh')
  await addTaxpayerOf(keeper, household, 'Belum Contoh')
  await openBooks(warung, 'IDR')
  await openBooks(bengkel, 'AUD')
  await enter(taxpayer, '2026-03-01', [
    ['1000', 100],
    ['4000', -100],
  ])
  await enter(warung, '2026-03-01', [
    ['1000', 0.1],
    ['2500', -0.1],
  ])
  await enter(warung, '2026-03-02', [
    ['5000', 0.2],
    ['1000', -0.2],
  ])
  await enter(bengkel, '2026-03-01', [
    ['1000', 9],
    ['3000', -9],
  ])
  await signInAs(other)
  await openBooks(hidden, 'IDR')
  await enter(hidden, '2026-03-01', [
    ['1000', 1],
    ['4000', -1],
  ])
  await signInAs(keeper)

  const dates = { ...year, asOf: year.to }
  const tables = async (report: Parameters<typeof combined>[0]) =>
    (await combined(report, dates)).map(({ currency, columns, rows }) => ({
      currency,
      names: columns.map(({ name }) => name),
      rows: Object.fromEntries(rows.map(({ key, amounts, total }) => [key, [...amounts, total]])),
    }))
  expect(await tables('balance-sheet')).toEqual([
    {
      currency: 'AUD',
      names: ['Bengkel Contoh'],
      rows: {
        'type.asset': ['9.00', '9.00'],
        'type.liability': ['0.00', '0.00'],
        'report.resultSoFar': ['0.00', '0.00'],
        'type.equity': ['9.00', '9.00'],
      },
    },
    {
      currency: 'IDR',
      names: ['Toko Contoh', 'Warung Contoh'],
      rows: {
        'type.asset': ['100.00', '-0.10', '99.90'],
        'type.liability': ['0.00', '0.10', '0.10'],
        'report.resultSoFar': ['100.00', '-0.20', '99.80'],
        'type.equity': ['100.00', '-0.20', '99.80'],
      },
    },
  ])
  expect((await tables('profit-loss'))[1].rows).toEqual({
    'type.income': ['100.00', '0.00', '100.00'],
    'type.expense': ['0.00', '0.20', '0.20'],
    'report.result': ['100.00', '-0.20', '99.80'],
  })
  expect((await tables('cash-flow'))[1].rows).toEqual({
    'report.cashStart': ['0.00', '0.00', '0.00'],
    'flow.operating': ['100.00', '-0.20', '99.80'],
    'flow.investing': ['0.00', '0.00', '0.00'],
    'flow.financing': ['0.00', '0.10', '0.10'],
    'report.cashEnd': ['100.00', '-0.10', '99.90'],
  })

  // Seeing the books is not seeing the reports.
  await signInAs(other)
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: warung }, ['books.entry.view'])
  expect(await tables('profit-loss')).toMatchObject([{ names: ['Rahasia Contoh'] }])
})

test('each column of the combined view says how many entries its report leaves out', async () => {
  await openBooks(await addTaxpayerOf(keeper, household, 'Warung Contoh'), 'IDR')
  await addPrivateCash(taxpayer, owner)
  await addGrant({ to_user_id: owner, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.account.post',
    'books.account.view',
    'books.entry.create',
  ])
  await signInAs(owner)
  await enter(taxpayer, '2026-03-01', [
    ['1900', 5],
    ['4000', -5],
  ])
  await signInAs(keeper)
  const [{ columns }] = await combined('profit-loss', { ...year, asOf: year.to })
  expect(columns.map(({ name, hidden }) => [name, hidden])).toEqual([
    ['Toko Contoh', 1],
    ['Warung Contoh', 0],
  ])
})

test('the combined view uses the time of the household itself', async () => {
  expect(await ownZone()).toBe('Asia/Jakarta')
  await db.updateTable('households').set({ country: 'AU' }).where('id', '=', household).execute()
  expect(await ownZone()).toBe('Australia/Sydney')
})

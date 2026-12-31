import readExcelFile from 'read-excel-file/node'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import writeExcelFile, { type CellObject } from 'write-excel-file/node'
import type { Figures, Month } from './figures'
import { workbook } from './workbook'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
// The real one, watched: what it is given says more than what can be read back.
vi.mock('write-excel-file/node', async (original) => {
  const real = await original<typeof import('write-excel-file/node')>()
  return { ...real, default: vi.fn(real.default) }
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-01T18:00:00Z') })
  vi.mocked(writeExcelFile).mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

type File = Figures['file']
const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, null].map((month): Month => ({
  month,
  turnover: '0.00',
  turnoverSoFar: month === null ? null : '0.00',
  wages: '0.00',
  withheld: '0.00',
  paidOver: '0.00',
  income: '0.00',
  expenses: '0.00',
  result: '0.00',
}))
const empty: File = {
  months,
  costs: [],
  unassigned: { count: 0, rows: [] },
  assets: { rows: [], total: '0.00' },
  debts: { rows: [], total: '0.00' },
  hidden: 0,
}
const account = (code: string, name: string, type: 'asset' | 'income' | 'expense' | 'liability') => ({
  id: code,
  code,
  name,
  type,
})
const books = { name: 'Budi Contoh', country: 'ID', currency: 'IDR', zone: 'Asia/Jakarta' }
const TOP = [
  'Budi Contoh',
  '2026',
  'IDR',
  // The day in Jakarta.
  'Made on 2026-03-02',
  'These figures come from the books. Treasury does not work out the tax.',
]

/** The rows of each sheet as they are read back from the file, without the empty cells at the end of a row. */
async function sheetsOf(file: Partial<File>, of = books) {
  const { bytes } = await workbook({ ...empty, ...file }, of, '2026')
  const sheets = await readExcelFile(bytes)
  const trimmed = (row: unknown[]) => row.slice(0, row.findLastIndex((cell) => cell !== null) + 1)
  return Object.fromEntries(sheets.map(({ sheet, data }) => [sheet, data.map(trimmed)]))
}
/** What the library was given last: the rows of a sheet and the widths of its columns. */
const given = (index: number) => {
  const sheet = (vi.mocked(writeExcelFile).mock.lastCall![0] as unknown[])[index]
  return sheet as { data: (CellObject | null)[][]; columns: { width: number }[] }
}

test('a year with nothing in it has four sheets with their tops, heads and zeros', async () => {
  const sheets = await sheetsOf({})
  expect(Object.keys(sheets)).toEqual(['Months', 'Income and costs', 'Assets', 'Debts'])
  for (const rows of Object.values(sheets)) expect(rows.slice(0, 6)).toEqual([...TOP.map((line) => [line]), []])
  const zeros = Array(8).fill(0)
  expect(sheets.Months.slice(6)).toEqual([
    [
      'Month',
      'Turnover',
      'Turnover since January',
      'Gross wages',
      'Tax withheld',
      'Tax paid over',
      'Income',
      'Expenses',
      'Difference',
    ],
    [
      null,
      'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)',
      null,
      'SPT Masa PPh Pasal 21/26: penghasilan bruto',
      'SPT Masa PPh Pasal 21/26: PPh yang dipotong',
    ],
    ['January', ...zeros],
    ['February', ...zeros],
    ['March', ...zeros],
    ['April', ...zeros],
    ['May', ...zeros],
    ['June', ...zeros],
    ['July', ...zeros],
    ['August', ...zeros],
    ['September', ...zeros],
    ['October', ...zeros],
    ['November', ...zeros],
    ['December', ...zeros],
    ['Total', 0, null, 0, 0, 0, 0, 0, 0],
  ])
  expect(sheets['Income and costs'].slice(6)).toEqual([
    ['Tax line', 'Part of the form', 'Type', 'Code', 'Name', 'Amount'],
  ])
  expect(sheets.Assets.slice(6)).toEqual([
    [
      'What it is',
      'Group',
      'Year acquired',
      'Cost',
      'Assessed value',
      'Amount at the end of the year',
      'Sold in',
      'Kind of document',
      'Document number',
      'Quantity',
      'Unit',
      'Bought on',
      'Rate',
      'Country',
      'Notes',
    ],
    ['Total', null, null, null, null, 0],
    [],
    ['Each asset is described as it is today, and one that went into other books as it was then.'],
  ])
  expect(sheets.Debts.slice(6)).toEqual([
    ['Code', 'Name', 'Amount'],
    [null, 'Total', 0],
  ])
  expect(given(0).data[6]!.every((cell) => cell!.fontWeight === 'bold')).toBe(true)
  expect(given(0).data[7]!.some((cell) => cell?.fontWeight)).toBe(false)
})

test('each figure of a month stands under its own head', async () => {
  const march: Month = {
    month: 3,
    turnover: '1.00',
    turnoverSoFar: '2.00',
    wages: '3.00',
    withheld: '4.00',
    paidOver: '5.00',
    income: '6.00',
    expenses: '7.00',
    result: '8.00',
  }
  const sheets = await sheetsOf({ months: months.map((row) => (row.month === 3 ? march : row)) })
  // In the order of the heads: turnover, since January, wages, withheld, paid over, income, expenses, difference.
  expect(sheets.Months[10]).toEqual(['March', 1, 2, 3, 4, 5, 6, 7, 8])
})

test('what is hidden and what has no line yet is said on every sheet', async () => {
  const sheets = await sheetsOf({ hidden: 1, unassigned: { count: 2, rows: [] } })
  for (const rows of Object.values(sheets))
    expect(rows.slice(5, 8)).toEqual([
      ['1 entry is not shown because of an account you may not see.'],
      ['2 accounts have no tax line yet.'],
      [],
    ])
})

test('income and costs stand under their line with its sum, the unassigned ones last and without one', async () => {
  const sheets = await sheetsOf({
    costs: [
      { line: 'turnover', form: 'Lampiran', rows: [{ ...account('4000', '=1+1', 'income'), amount: '5.50' }], total: '5.50' }, // prettier-ignore
      { line: 'businessCost', form: null, rows: [{ ...account('5000', 'Sewa', 'expense'), amount: '-2.00' }], total: '-2.00' }, // prettier-ignore
    ],
    unassigned: { count: 1, rows: [{ ...account('4100', 'Lain', 'income'), amount: '1.00' }] },
  })
  expect(sheets['Income and costs'].slice(8)).toEqual([
    ['Business turnover', 'Lampiran', 'Income', '4000', '=1+1', 5.5],
    ['Business turnover', null, null, null, 'Total', 5.5],
    ['Business costs', null, 'Expenses', '5000', 'Sewa', -2],
    ['Business costs', null, null, null, 'Total', -2],
    ['Not assigned', null, 'Income', '4100', 'Lain', 1],
  ])
  // A text, and no formula.
  expect(given(1).data[8][4]).toEqual({ value: '=1+1', type: String })
})

test('assets of each kind, and debts', async () => {
  const text = { group: 'Tanah', status: null, documentPlace: null, place: null, checkedOn: null, checkedBy: null }
  const tax = { taxNumber: null, taxName: null, taxAddress: null }
  const record = {
    ...text,
    ...tax,
    name: 'Rumah',
    year: '2020',
    documentType: 'Sertifikat',
    documentNumber: '007',
    quantity: '1.5',
    unit: 'are',
    country: 'ID',
    notes: 'satu\ndua',
    assessed: { '2025': '9.00', '2026': '1500000.50' },
  }
  const sheets = await sheetsOf({
    assets: {
      rows: [
        { of: 'cash', account: account('1000', 'Kas', 'asset'), cost: '7.00', amount: '7.00' },
        {
          of: 'cash',
          account: account('1010', 'Kas USD', 'asset'),
          cost: '800000.00',
          amount: '800000.00',
          purchase: { day: '2025-02-10', amount: '50.00', rate: '16000.5', currency: 'USD' },
        },
        { of: 'asset', id: 'a', record, passes: [], cost: '100.00', amount: '0.00', sold: '2026' },
        { of: 'asset', id: 'b', record: null, passes: [], cost: '3.00', amount: '3.00' },
        { of: 'rest', account: account('1200', 'Piutang', 'asset'), cost: '4.00', amount: '4.00' },
      ],
      total: '14.00',
    },
    debts: { rows: [{ account: account('2000', 'Utang', 'liability'), amount: '6.00' }], total: '6.00' },
  })
  expect(sheets.Assets.slice(7, 13)).toEqual([
    ['1000 Kas', null, null, 7, null, 7],
    // The foreign amount is a number and has no total; the rate is a text, as other quantities are.
    ['1010 Kas USD', null, '2025', 800000, null, 800000, null, null, null, 50, 'USD', '2025-02-10', '16000.5'],
    // The assessed value of 2026. The year, the number of the document and the quantity are texts.
    [
      'Rumah',
      'Tanah',
      '2020',
      100,
      1500000.5,
      0,
      2026,
      'Sertifikat',
      '007',
      '1.5',
      'are',
      null,
      null,
      'Indonesia',
      'satu\ndua',
    ],
    ['The record of this asset cannot be read: b', null, null, 3, null, 3],
    ['Not given to an asset: 1200 Piutang', null, null, 4, null, 4],
    ['Total', null, null, null, null, 14],
  ])
  // Each line of a note stands on a line of its own.
  expect(given(2).data[9][14]).toEqual({ value: 'satu\ndua', type: String, wrap: true })
  expect(sheets.Debts.slice(7)).toEqual([
    ['2000', 'Utang', 6],
    [null, 'Total', 6],
  ])
})

test('an amount is a number while a spreadsheet keeps all of its digits, and else a text', async () => {
  const amounts = ['0.00', '-0.01', '1500000.50', '9999999999999.99', '12345678901234.56', '99999999999999.99']
  const rows = amounts.map((amount) => ({ account: account('2000', 'Utang', 'liability'), amount }))
  const sheets = await sheetsOf({ debts: { rows, total: '-12345678901234.56' } })
  expect(sheets.Debts.slice(7).map(([, , amount]) => amount)).toEqual([
    0,
    -0.01,
    1500000.5,
    9999999999999.99,
    '12345678901234.56',
    '99999999999999.99',
    '-12345678901234.56',
  ])
  const cells = given(3)
    .data.slice(7)
    .map((row) => row[2]!)
  expect(cells[3]).toEqual({ value: 9999999999999.99, type: Number, format: '#,##0.00' })
  expect(cells[4]).toEqual({ value: '12345678901234.56', type: String })
  // 9,999,999,999,999.99 and two more
  expect(given(3).columns[2].width).toBe(22)
})

test('every column is as wide as the longest cell of the table, up to what a file can say', async () => {
  const rows = [
    { account: account('2000', '长期借款', 'liability'), amount: '6.00' },
    { account: account('2100', 'x'.repeat(300), 'liability'), amount: '6.00' },
  ]
  await sheetsOf({ debts: { rows: rows.slice(0, 1), total: '6.00' } })
  // `2000` or `Code`, four characters that take two places each, and `Amount`
  expect(given(3).columns).toEqual([{ width: 6 }, { width: 10 }, { width: 8 }])
  for (const index of [0, 1, 2, 3])
    expect(given(index).columns).toHaveLength(Math.max(...given(index).data.map((row) => row.length)))
  await sheetsOf({ debts: { rows, total: '12.00' } })
  expect(given(3).columns[1].width).toBe(255)
})

test('the file is a spreadsheet, and its name holds nothing a system refuses', async () => {
  const { name, bytes } = await workbook(empty, { ...books, name: 'A/B\\C:D*E?F"G<H>I|J\n K.' }, '2026')
  expect(name).toBe('2026 ABCDEFGHIJ K..xlsx')
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
})

import { locales } from '@/i18n/locales'
import { loadMessages } from '@/i18n/messages'
import { types } from '@/modules/books/standard-chart'
import { expect, test } from 'vitest'
import { lineOf, linesFor, linesOf } from './lines'

const lines = linesOf('ID')!
const keysFor = (type: (typeof types)[number], is_cash = false) =>
  linesFor(lines, { type, is_cash }).map(({ key }) => key)

test('each type of account has its lines, and a cash account only the one that leaves it out', () => {
  expect(Object.fromEntries(types.map((type) => [type, keysFor(type)]))).toEqual({
    asset: ['taxCredit', 'notForTax'],
    liability: ['withheld', 'notForTax'],
    equity: [],
    income: ['employment', 'turnover', 'otherIncome', 'finalIncome', 'exemptIncome', 'foreignIncome', 'notForTax'],
    expense: ['wages', 'businessCost', 'deduction', 'taxCredit', 'notForTax'],
  })
  expect(keysFor('asset', true)).toEqual(['notForTax'])
})

test('each line names its part of the form, in the words of the form', () => {
  expect(Object.fromEntries(lines.map(({ key, form }) => [key, form]))).toEqual({
    employment: 'Lampiran 1: Penghasilan neto dalam negeri dari pekerjaan',
    turnover: 'Lampiran 3B: Rekapitulasi peredaran bruto (PPh final)',
    otherIncome: 'Lampiran 3A-4: Penghasilan neto dalam negeri lainnya',
    finalIncome: 'Lampiran 2: Penghasilan yang dikenakan PPh bersifat final',
    exemptIncome: 'Lampiran 2: Penghasilan yang tidak termasuk objek pajak',
    foreignIncome: 'Lampiran 2: Penghasilan neto luar negeri',
    wages: 'SPT Masa PPh Pasal 21/26: penghasilan bruto',
    businessCost: null,
    deduction: 'Lampiran 5: Pengurang penghasilan neto',
    taxCredit: 'Lampiran 1: Daftar bukti pemotongan/pemungutan PPh',
    withheld: 'SPT Masa PPh Pasal 21/26: PPh yang dipotong',
    notForTax: null,
  })
})

test('a stored line that does not fit the account counts as none', () => {
  const line = (type: (typeof types)[number], tax_line: string | null, is_cash = false) =>
    lineOf(lines, { type, tax_line, is_cash })
  expect(line('income', 'turnover')).toBe('turnover')
  expect(line('income', null)).toBeNull()
  expect(line('expense', 'turnover')).toBeNull()
  expect(line('income', 'lineOfAnotherCountry')).toBeNull()
  expect(line('asset', 'taxCredit')).toBe('taxCredit')
  expect(line('asset', 'taxCredit', true)).toBeNull()
  expect(line('asset', 'notForTax', true)).toBe('notForTax')
})

test('a country without lines has none', () => {
  expect(linesOf('AU')).toBeNull()
})

test.each(locales)('every line has its text in %s', async (locale) => {
  const { line } = (await loadMessages(locale)).tax as { line: Record<string, string> }
  expect(Object.keys(line)).toEqual(lines.map(({ key }) => key))
  expect(Object.values(line).every(Boolean)).toBe(true)
})

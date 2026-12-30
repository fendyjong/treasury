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

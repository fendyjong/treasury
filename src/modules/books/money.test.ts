import { expect, test } from 'vitest'
import {
  amountFormat,
  fromHundredths,
  isUnclearRate,
  parseAmount,
  parseRate,
  rateField,
  sumOf,
  toHundredths,
  valueAt,
} from './money'

test.each([
  ['1500000', '1500000.00'],
  ['1500000,50', '1500000.50'],
  [' 0.5 ', '0.50'],
  ['007', '7.00'],
  ['9999999999999.99', '9999999999999.99'],
])('takes %j as an amount', (typed, amount) => {
  expect(parseAmount(typed)).toBe(amount)
})

test.each([
  '',
  ' ',
  '0',
  '0,00',
  '-5',
  '+5',
  '1.234',
  '1.500.000',
  '1,500.00',
  '1 500',
  '1.',
  '.5',
  '1e3',
  'lima',
  '10000000000000',
])('refuses %j', (typed) => {
  expect(parseAmount(typed)).toBeNull()
})

test('adds without a floating-point error', () => {
  expect(sumOf(['0.10', '0.20'])).toBe('0.30')
  expect(sumOf(['9999999999999999.99', '0.01'])).toBe('10000000000000000.00')
  expect(sumOf([])).toBe('0.00')
})

test.each(['-0.05', '-12.30', '0.00', '7.00'])('%s stays the same through hundredths', (amount) => {
  expect(fromHundredths(toHundredths(amount))).toBe(amount)
})

test('shows two decimals and every digit, whatever is usual for the currency', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ')
  expect(plain(amountFormat('en', 'JPY')('1234.50'))).toBe('¥1,234.50')
  expect(plain(amountFormat('id', 'IDR')('9999999999999999.99'))).toBe('Rp 9.999.999.999.999.999,99')
  expect(plain(amountFormat('en', 'IDR')('-5.00'))).toBe('-IDR 5.00')
})

test.each([
  ['14000', '14000'],
  [' 0014000,50 ', '14000.5'],
  ['14000.0', '14000'],
  ['0.0000000000000001', '0.0000000000000001'],
  ['9999999999.9999999999999999', '9999999999.9999999999999999'],
])('takes %j as a rate, as the database writes it', (typed, rate) => {
  expect(parseRate(typed)).toBe(rate)
})

test.each(['', ' ', '0', '0,000', '-1', '+1', '1.', '.5', '1e3', '1,000.5', '12345678901', '1.12345678901234567', 'x'])(
  '%j is no rate',
  (typed) => {
    expect(parseRate(typed)).toBeNull()
  }
)

test.each([
  ['100.00', '14000', '1400000.00'],
  ['1000000000.00', '0.00009615385', '96153.85'],
  ['1000000.00', '0.0000613497', '61.35'],
  ['33.33', '14123.4567', '470734.81'],
  // Half a hundredth goes up, and a little less than half is nothing.
  ['0.01', '0.5', '0.01'],
  ['0.01', '0.4999999999999999', null],
  // The largest amount keeps every digit; one above it is none.
  ['9999999999999.99', '1', '9999999999999.99'],
  ['9999999999999.99', '1.01', null],
])('%s at %s is worth %s', (amount, rate, value) => {
  expect(valueAt(amount, rate)).toBe(value)
})

test.each(['14.000', '14,000', ' 1.085 ', '1.000', '010.500', '999,999'])(
  '%j could have a mark for thousands and is no rate',
  (typed) => {
    expect(isUnclearRate(typed)).toBe(true)
    expect(parseRate(typed)).toBeNull()
  }
)

test.each([
  ['14000', '14000'],
  ['14000.5', '14000.5'],
  ['14000.125', '14000.125'],
  ['15.25', '15.25'],
  ['0.065', '0.065'],
  ['1.0850', '1.085'],
  ['14.0000', '14'],
])('%j can be read in one way only', (typed, rate) => {
  expect(isUnclearRate(typed)).toBe(false)
  expect(parseRate(typed)).toBe(rate)
})

test.each(['1.085', '14000', '14000.5', '0.065', '1.0855', '123.456'])(
  'the stored rate %s stands in a field so that it is read as the same',
  (rate) => {
    expect(parseRate(rateField(rate))).toBe(rate)
  }
)
test('only an unclear rate gets one more zero', () => {
  expect(['1.085', '14000.5', '0.065'].map(rateField)).toEqual(['1.0850', '14000.5', '0.065'])
})

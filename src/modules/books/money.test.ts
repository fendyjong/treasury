import { expect, test } from 'vitest'
import { amountFormat, fromHundredths, parseAmount, sumOf, toHundredths } from './money'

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

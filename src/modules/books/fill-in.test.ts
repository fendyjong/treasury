import { expect, test } from 'vitest'
import { changed, fillIn, needsValue, noForeign, opened, type FilledLine, type FormAccount } from './fill-in'
import type { AccountType } from './standard-chart'

const account = (id: string, type: AccountType, isCash = false, currency: string | null = null): FormAccount => ({
  id,
  code: id,
  name: id,
  archived: false,
  type,
  isCash,
  currency,
})
const accounts = [
  account('1100', 'asset', true),
  account('1010', 'asset', true, 'USD'),
  account('1011', 'asset', true, 'USD'),
  account('2000', 'liability'),
  account('4900', 'income'),
  account('5000', 'expense'),
  account('5100', 'expense'),
  account('5900', 'expense'),
]
const line = (account: string, debit = '', credit = '', more: Partial<FilledLine> = {}): FilledLine => ({
  account,
  debit,
  credit,
  memo: '',
  asset: '',
  foreign: noForeign,
  ...more,
})
const out = (amount: string, credit = '') =>
  line('1010', '', credit, { foreign: { ...noForeign, what: 'out', amount } })
/** Presses the button when the first line goes out and is worth `value`. */
const press = (lines: FilledLine[], value: string, of = accounts) =>
  fillIn(lines, [value, ...lines.slice(1).map(() => null)], of, () => line(''))
const shown = (lines: FilledLine[]) => lines.map(({ account, debit, credit }) => [account, debit, credit])

test('a gain and a loss get a line of their own', () => {
  const sold = [out('50'), line('1100', '800000.00')]
  expect(shown(press(sold, '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '800000.00', ''],
    ['4900', '', '100000.00'],
  ])
  expect(shown(press(sold, '900000.00')).at(-1)).toEqual(['5900', '100000.00', ''])
  expect(press(sold, '800000.00')).toHaveLength(2)
})

test('the one line with an account and no amount gets the difference, and gets it anew at the next press', () => {
  const spent = press([out('20'), line('5000'), line('')], '280000.00')
  expect(shown(spent)).toEqual([
    ['1010', '', '280000.00'],
    ['5000', '280000.00', ''],
    ['', '', ''],
  ])
  expect(shown(press(spent, '280000.00'))).toEqual(shown(spent))
  const more = changed(spent[0], { foreign: { ...spent[0].foreign, amount: '25' } }, accounts)
  expect([more.debit, more.credit]).toEqual(['', ''])
  expect(shown(press([more, ...spent.slice(1)], '350000.00'))[1]).toEqual(['5000', '350000.00', ''])
})

test('two lines without an amount are left, and the difference gets a line', () => {
  const both = press([out('20'), line('5000'), line('5100')], '280000.00')
  expect(shown(both).slice(1)).toEqual([
    ['5000', '', ''],
    ['5100', '', ''],
    ['5900', '280000.00', ''],
  ])
})

test('nothing is filled in while a bank account has no amount, and what was filled in is taken back', () => {
  expect(shown(press([out('150'), line('1100'), line('5000')], '2200000.00')).slice(1)).toEqual([
    ['1100', '', ''],
    ['5000', '', ''],
  ])
  const sold = press([out('50'), line('1100', '800000.00')], '700000.00')
  expect(shown(press([sold[0], line('1100'), sold[2]], '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '', ''],
  ])
})

test('an added line keeps an account and a memo somebody changed, and goes when nothing is left over', () => {
  const [first, bank, gain] = press([out('50'), line('1100', '800000.00')], '700000.00')
  const [, , loss] = press([first, bank, { ...gain, memo: 'kurs' }], '900000.00')
  expect(loss).toMatchObject({ account: '5900', debit: '100000.00', credit: '', memo: 'kurs' })
  const [, , kept] = press([first, bank, { ...gain, account: '2000' }], '900000.00')
  expect(kept).toMatchObject({ account: '2000', debit: '100000.00', credit: '' })
  expect(press([first, bank, kept], '600000.00')[2]).toMatchObject({ account: '2000', credit: '200000.00' })
  expect(press([first, bank, gain], '800000.00')).toHaveLength(2)
})

test('an amount somebody changed stays, in an added line and in one that was filled in', () => {
  const [first, bank, gain] = press([out('50'), line('1100', '800000.00')], '700000.00')
  expect(shown(press([first, bank, { ...gain, credit: '90000' }], '700000.00')).slice(2)).toEqual([
    ['4900', '', '90000'],
    ['4900', '', '10000.00'],
  ])
  const [paid, cost] = press([out('20'), line('5000')], '280000.00')
  expect(shown(press([paid, { ...cost, debit: '270000' }], '280000.00')).slice(1)).toEqual([
    ['5000', '270000', ''],
    ['5900', '10000.00', ''],
  ])
})

test('an entry that is opened again: its one line for gain or loss, else its one expense, was filled in', () => {
  const sold = opened(
    [out('60', '840000.00'), line('1100', '800000.00'), line('5900', '40000.00', '', { memo: 'kurs' })],
    accounts
  )
  expect(shown(press(sold, '700000.00'))).toEqual([
    ['1010', '', '700000.00'],
    ['1100', '800000.00', ''],
    ['4900', '', '100000.00'],
  ])
  const spent = opened([out('20', '280000.00'), line('5000', '280000.00')], accounts)
  expect(shown(press(spent, '350000.00'))).toEqual([
    ['1010', '', '350000.00'],
    ['5000', '350000.00', ''],
  ])
  const two = [out('20', '280000.00'), line('5000', '200000.00'), line('5100', '80000.00')]
  expect(opened(two, accounts)).toEqual(two)
  // With several lines for gain and loss nobody knows which one the button added, so nothing is taken back.
  const both = [
    out('60', '840000.00'),
    line('1100', '820000.00'),
    line('5900', '30000.00'),
    line('4900', '', '10000.00'),
  ]
  expect(opened(both, accounts)).toEqual(both)
  expect(shown(press(opened(both, accounts), '900000.00'))).toEqual([
    ['1010', '', '900000.00'],
    ...shown(both).slice(1),
    ['5900', '60000.00', ''],
  ])
})

test('without an account for the gain the line has none, and an archived one or one of another type is not used', () => {
  const sold = [out('50'), line('1100', '800000.00')]
  const wrong = [
    accounts.filter(({ id }) => id !== '4900'),
    accounts.map((one) => (one.id === '4900' ? { ...one, archived: true } : one)),
    accounts.map((one) => (one.id === '4900' ? { ...one, type: 'liability' as const } : one)),
  ]
  for (const of of wrong) expect(shown(press(sold, '700000.00', of)).at(-1)).toEqual(['', '', '100000.00'])
})

test('a value goes to the side of its line', () => {
  const moved = line('1010', '', '', { foreign: { ...noForeign, what: 'moved', amount: '5' } })
  expect(shown(fillIn([out('5'), moved], ['70000.00', '70000.00'], accounts, () => line('')))).toEqual([
    ['1010', '', '70000.00'],
    ['1010', '70000.00', ''],
  ])
})

test('the debit of a purchase follows what is typed, and a value is empty once its line changed', () => {
  const buy = (amount: string, rate: string) =>
    changed(line('1010', '', '9'), { foreign: { ...noForeign, amount, rate } }, accounts)
  expect(buy('100', '14000,5')).toMatchObject({ debit: '1400050.00', credit: '' })
  // prettier-ignore
  for (const [amount, rate] of [['', '14000'], ['100', ''], ['x', '1'], ['0.01', '0.1']])
    expect(buy(amount, rate)).toMatchObject({ debit: '', credit: '' })

  const paid = out('20', '280000.00')
  expect(changed(paid, { memo: 'x' }, accounts).credit).toBe('280000.00')
  expect(changed(paid, { foreign: { ...paid.foreign, what: 'moved' } }, accounts).credit).toBe('')
  expect(changed(paid, { account: '1100' }, accounts).credit).toBe('')
  expect(changed(line('1100', '5'), { account: '1010' }, accounts).debit).toBe('')
  expect(changed(line('1100', '5'), { account: '2000' }, accounts).debit).toBe('5')
})

test('only what is moved in or goes out needs the button', () => {
  expect([out('5'), line('1010'), line('1100')].map((one) => needsValue(one, accounts))).toEqual([true, false, false])
})

test('an added line turned into a move is not the button’s any more', () => {
  const [paid, loss] = press([out('100')], '1400000.00')
  const moved = changed(loss, { account: '1011', foreign: { ...noForeign, what: 'moved', amount: '100' } }, accounts)
  const first = fillIn([paid, moved], ['1400000.00', '1400000.00'], accounts, () => line(''))
  const more = changed(first[0], { foreign: { ...first[0].foreign, amount: '101' } }, accounts)
  expect(shown(fillIn([more, first[1]], ['1414000.00', '1400000.00'], accounts, () => line('')))).toEqual([
    ['1010', '', '1414000.00'],
    ['1011', '1400000.00', ''],
    ['5900', '14000.00', ''],
  ])
})

test('a filled line turned into a purchase keeps its debit', () => {
  const [paid, cost] = press([out('20'), line('5000')], '280000.00')
  const bought = changed(cost, { account: '1011', foreign: { ...noForeign, amount: '20', rate: '14000' } }, accounts)
  const more = changed(paid, { foreign: { ...paid.foreign, amount: '25' } }, accounts)
  expect(shown(press([more, bought], '350000.00'))).toEqual([
    ['1010', '', '350000.00'],
    ['1011', '280000.00', ''],
    ['5900', '70000.00', ''],
  ])
})

test('an added line put on a bank account keeps what the bank received', () => {
  const [paid, loss] = press([out('50')], '700000.00')
  const received = changed(loss, { account: '1100' }, accounts)
  const more = changed(paid, { foreign: { ...paid.foreign, amount: '60' } }, accounts)
  expect(shown(press([more, received], '840000.00'))).toEqual([
    ['1010', '', '840000.00'],
    ['1100', '700000.00', ''],
    ['5900', '140000.00', ''],
  ])
})

test('a fee in an opened sale is not the button’s, and the difference is the gain', () => {
  const stored = [out('100', '1400000.00'), line('1100', '1390000.00'), line('5000', '10000.00')]
  const sale = opened(stored, accounts)
  expect(sale).toEqual(stored)
  const [usd, bank, fee] = sale
  expect(shown(press([usd, { ...bank, debit: '1450000' }, fee], '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1450000', ''],
    ['5000', '10000.00', ''],
    ['4900', '', '60000.00'],
  ])
  // The same beside a loan that is paid back.
  const loan = [out('100', '1400000.00'), line('2000', '1390000.00'), line('5000', '10000.00')]
  expect(opened(loan, accounts)).toEqual(loan)
  // With foreign money alone beside it, the expense is what the button filled in.
  const two = [out('10', '140000.00'), { ...out('5', '70000.00'), account: '1011' }, line('5000', '210000.00')]
  expect(opened(two, accounts)[2].put).toBe('210000.00')
})

test('nothing more is filled in while an amount cannot be read, and what was filled in is taken back', () => {
  const sold = [out('100'), line('1100', '1.500.000')]
  expect(shown(press(sold, '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1.500.000', ''],
  ])
  expect(shown(press([out('100'), line('5000'), line('2000', 'x')], '1400000.00'))[1]).toEqual(['5000', '', ''])
  const [usd, bank, gain] = press([out('100'), line('1100', '1500000')], '1400000.00')
  expect(gain).toMatchObject({ account: '4900', credit: '100000.00' })
  expect(shown(press([usd, { ...bank, debit: '1.500.000' }, gain], '1400000.00'))).toEqual([
    ['1010', '', '1400000.00'],
    ['1100', '1.500.000', ''],
  ])
})

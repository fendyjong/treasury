import { expect, test } from 'vitest'
import { sumOf, valueAt } from './money'
import { replay, type Move, type Moves } from './purchases'

const none = { value: '0.00', rate: null, day: null }
const buy = (account: string, amount: string, rate: string, day: string | null = null): Move => ({
  account,
  what: 'bought',
  amount,
  rate,
  day,
  value: valueAt(amount, rate)!,
})
const out = (account: string, amount: string): Move => ({ ...none, account, what: 'out', amount })
const moved = (account: string, amount: string): Move => ({ ...none, account, what: 'moved', amount })
const entry = (number: number, date: string, ...lines: Move[]): Moves => ({ entry: `e${number}`, number, date, lines })
/** Each part as its day, its amount and its rate. */
const taken = (entries: Moves[], number: number) =>
  replay(entries)
    .taken.get(`e${number}`)!
    .map((line) => line && [line.value, ...line.parts.map(({ day, amount, rate }) => `${day} ${amount} at ${rate}`)])
const held = (entries: Moves[], account: string) =>
  (replay(entries).held.get(account) ?? []).map(
    ({ day, amount, rate, value }) => `${day} ${amount} at ${rate}: ${value}`
  )

const twoPurchases = [
  entry(1, '2026-01-05', buy('A', '100.00', '14000')),
  entry(2, '2026-02-10', buy('A', '100.00', '16000')),
]

test('what goes out goes out from the oldest purchase, and the rest stays at its rate', () => {
  const entries = [...twoPurchases, entry(3, '2026-03-01', out('A', '150.00'))]
  expect(taken(entries, 3)).toEqual([['2200000.00', '2026-01-05 100.00 at 14000', '2026-02-10 50.00 at 16000']])
  expect(held(entries, 'A')).toEqual(['2026-02-10 50.00 at 16000: 800000.00'])
  // A purchase takes nothing.
  expect(replay(entries).taken.get('e1')).toEqual([undefined])
})

test('the oldest is the one bought first, also when it was entered later', () => {
  const entries = [
    ...twoPurchases,
    entry(3, '2026-02-20', buy('A', '50.00', '13000', '2026-01-01')),
    entry(4, '2026-03-01', out('A', '60.00')),
  ]
  expect(taken(entries, 4)).toEqual([['790000.00', '2026-01-01 50.00 at 13000', '2026-01-05 10.00 at 14000']])
})

test('several purchases of one day go in the order they came in, whatever the order the entries are given in', () => {
  const entries = [
    entry(3, '2026-01-06', out('A', '25.00')),
    entry(2, '2026-01-05', buy('A', '10.00', '13000')),
    entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('A', '10.00', '15000')),
  ]
  const parts = ['2026-01-05 10.00 at 14000', '2026-01-05 10.00 at 15000', '2026-01-05 5.00 at 13000']
  expect(taken(entries, 3)).toEqual([['355000.00', ...parts]])
  expect([...replay(entries).taken.keys()]).toEqual(['e1', 'e2', 'e3'])
})

test('an entry without a number comes last on its day', () => {
  const first: Moves = { entry: 'new', number: null, date: '2026-01-05', lines: [out('A', '10.00')] }
  const { taken } = replay([first, entry(9, '2026-01-05', buy('A', '10.00', '2'))])
  expect(taken.get('new')).toMatchObject([{ value: '20.00' }])
})

test('the parts add up to the purchase', () => {
  const third = ['333333.33', '333333.33', '333333.34']
  const entries = [
    entry(1, '2026-01-05', buy('A', '1000000.00', '0.0000613497')),
    ...third.map((amount, index) => entry(index + 2, `2026-02-0${index + 1}`, out('A', amount))),
  ]
  const values = [2, 3, 4].map((number) => taken(entries, number)[0]![0])
  expect(values).toEqual(['20.45', '20.45', '20.45'])
  expect(sumOf(values)).toBe('61.35')
  expect(held(entries, 'A')).toEqual([])
})

test('what is moved in keeps its days and rates, and what nobody takes was spent', () => {
  const entries = [
    entry(1, '2026-01-05', buy('A', '60.00', '14000')),
    entry(2, '2026-02-10', buy('A', '60.00', '16000')),
    entry(3, '2026-03-01', moved('B', '99.00'), out('A', '100.00')),
  ]
  expect(taken(entries, 3)).toEqual([
    ['1464000.00', '2026-01-05 60.00 at 14000', '2026-02-10 39.00 at 16000'],
    ['1480000.00', '2026-01-05 60.00 at 14000', '2026-02-10 40.00 at 16000'],
  ])
  expect(held(entries, 'A')).toEqual(['2026-02-10 20.00 at 16000: 320000.00'])
  expect(held(entries, 'B')).toEqual(['2026-01-05 60.00 at 14000: 840000.00', '2026-02-10 39.00 at 16000: 624000.00'])
})

test('a move and a sale in one entry', () => {
  // 20 moved to B, 90 to C and 10 spent: what is moved in takes the older money.
  const entries = [
    ...twoPurchases,
    entry(3, '2026-03-01', out('A', '120.00'), moved('B', '20.00'), moved('C', '90.00')),
  ]
  expect(taken(entries, 3)).toEqual([
    ['1720000.00', '2026-01-05 100.00 at 14000', '2026-02-10 20.00 at 16000'],
    ['280000.00', '2026-01-05 20.00 at 14000'],
    ['1280000.00', '2026-01-05 80.00 at 14000', '2026-02-10 10.00 at 16000'],
  ])
})

test('from two accounts, money of one day is taken in the order in which it went out', () => {
  const start = entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('C', '10.00', '15000'))
  const both = (first: string, second: string) => [
    start,
    entry(2, '2026-01-07', out(first, '10.00'), out(second, '10.00'), moved('B', '10.00'), moved('D', '10.00')),
  ]
  expect(held(both('C', 'A'), 'B')).toEqual(['2026-01-05 10.00 at 15000: 150000.00'])
  expect(held(both('A', 'C'), 'B')).toEqual(['2026-01-05 10.00 at 14000: 140000.00'])
})

test('money bought in an entry can go out in the same one', () => {
  const entries = [entry(1, '2026-01-05', out('A', '4.00'), buy('A', '10.00', '3'))]
  expect(taken(entries, 1)).toEqual([['12.00', '2026-01-05 4.00 at 3'], undefined])
})

test('a line for which there is not that much takes what there is, and the counting goes on', () => {
  const entries = [
    entry(1, '2026-01-05', buy('A', '10.00', '14000'), buy('C', '10.00', '15000')),
    entry(2, '2026-01-07', out('A', '15.00')),
    entry(3, '2026-01-08', out('C', '4.00')),
    entry(4, '2026-01-09', buy('A', '1.00', '2')),
    entry(5, '2026-01-10', out('A', '1.00')),
  ]
  expect([2, 3, 5].map((number) => taken(entries, number))).toEqual([
    [null],
    [['60000.00', '2026-01-05 4.00 at 15000']],
    [['2.00', '2026-01-09 1.00 at 2']],
  ])
  const more = [entries[0], entry(2, '2026-01-07', out('A', '5.00'), moved('B', '6.00'))]
  expect(taken(more, 2)).toEqual([['70000.00', '2026-01-05 5.00 at 14000'], null])
})

test('a rest that is worth nothing stays, and does not go out by itself', () => {
  // 1,000 at 0.0001 are 0.10; of the 40 that stay the value is 0.004.
  const entries = [entry(1, '2026-01-05', buy('A', '1000.00', '0.0001')), entry(2, '2026-01-06', out('A', '960.00'))]
  expect(taken(entries, 2)[0]![0]).toBe('0.10')
  expect(held(entries, 'A')).toEqual(['2026-01-05 40.00 at 0.0001: 0.00'])
  expect(taken([...entries, entry(3, '2026-01-07', out('A', '40.00'))], 3)).toEqual([null])
})

test('a rest is never worth more than the part was', () => {
  const entries = [
    entry(1, '2026-01-01', buy('A', '1.00', '1')),
    entry(2, '2026-01-02', buy('A', '0.08', '0.3')),
    entry(3, '2026-01-03', out('A', '1.03'), moved('B', '1.03')),
  ]
  // 0.05 of the 0.08 stay and are worth 0.02, all that there was.
  expect(held(entries, 'A')).toEqual(['2026-01-02 0.05 at 0.3: 0.02'])
  expect(held(entries, 'B')).toEqual(['2026-01-01 1.00 at 1: 1.00', '2026-01-02 0.03 at 0.3: 0.00'])
  const more = [...entries, entry(4, '2026-01-04', out('B', '1.01'))]
  expect(taken(more, 4)[0]![0]).toBe('1.00')
  expect(held(more, 'B')).toEqual(['2026-01-02 0.02 at 0.3: 0.00'])
})

test('no digit of a rate with sixteen decimals is lost', () => {
  const rate = '0.0000961538461538'
  // 1,000,000,000 × the rate = 96,153.8461538 → 96,153.85; the rest 400,000,000 = 38,461.53846152 → 38,461.54.
  const entries = [
    entry(1, '2026-01-05', buy('A', '1000000000.00', rate)),
    entry(2, '2026-02-01', out('A', '600000000.00')),
  ]
  expect(taken(entries, 2)).toEqual([['57692.31', `2026-01-05 600000000.00 at ${rate}`]])
  expect(held(entries, 'A')).toEqual([`2026-01-05 400000000.00 at ${rate}: 38461.54`])
})

test('whatever goes out, moves and is bought, the values of the parts and of the rest add up', () => {
  let seed = 7
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below
  const amount = (hundredths: number) => (hundredths / 100).toFixed(2)
  for (let round = 0; round < 300; round++) {
    const rate = `0.${String(next(9999) + 1).padStart(4, '0')}`
    const bought = 200 + next(50000)
    const went = 100 + next(bought - 100)
    const on = 1 + next(went)
    const purchase = buy('A', amount(bought), rate)
    if (purchase.value === null) continue
    const entries = [
      entry(1, '2026-01-01', purchase, buy('A', '1.00', '1', '2025-01-01')),
      entry(2, '2026-01-02', out('A', amount(went)), moved('B', amount(went))),
      entry(3, '2026-01-03', out('B', amount(on)), moved('C', amount(on))),
    ]
    const all = [...replay(entries).held.values()].flat()
    expect(all.every(({ value }) => !value.startsWith('-'))).toBe(true)
    expect(sumOf(all.map(({ value }) => value))).toBe(sumOf([purchase.value, '1.00']))
    expect(sumOf(all.map(({ amount }) => amount))).toBe(sumOf([purchase.amount, '1.00']))
  }
})

import { expect, test } from 'vitest'
import { countFormat, percentFormat, periodBefore, ratioOf, statOf } from './compare'
import { yearBefore } from './today'

test.each([
  ['2026-03-01', '2025-03-01'],
  ['2028-02-29', '2027-02-28'],
  ['2029-02-28', '2028-02-28'],
  ['1000-01-01', '0999-01-01'],
])('a year before %s is %s', (day, before) => {
  expect(yearBefore(day)).toBe(before)
})

test('a period moves as a whole, and not without a first or a last day or before the year 1', () => {
  expect(periodBefore({ from: '2026-01-01', to: '2026-11-30' })).toEqual({ from: '2025-01-01', to: '2025-11-30' })
  expect(periodBefore({ from: '2026-01-01' })).toBeNull()
  expect(periodBefore({ to: '2026-01-01' })).toBeNull()
  expect(periodBefore({ from: '0001-01-01', to: '2026-01-01' })).toBeNull()
})

test.each([
  ['a rise', '250.00', '200.00', 0.25],
  ['a fall', '60.00', '100.00', -0.4],
  ['no change', '5.00', '5.00', 0],
  ['nothing before', '5.00', '0.00', null],
  ['less of a loss', '-50.00', '-100.00', 0.5],
  ['from a loss to a gain', '100.00', '-100.00', 2],
  ['amounts whose hundredths no number holds', '180143985094819.86', '90071992547409.93', 1],
  ['a count', '3', '2', 0.5],
])('the ratio of %s', (_, now, before, ratio) => {
  expect(ratioOf(now, before)).toBe(ratio)
})

const show = (amount: string) => `<${amount}>`
const percent = percentFormat('en')
const toneOf = (now: string, before: string, good?: 'up' | 'down') =>
  statOf({ label: 'A', now, before, good }, show, percent).tone

test('a box has both figures, the change, and whether it is for the better', () => {
  const figure = { label: 'Income', now: '250.00', before: '200.00', good: 'up' } as const
  expect(statOf(figure, show, percent)).toEqual({
    label: 'Income',
    value: '<250.00>',
    before: '<200.00>',
    change: '+25.0%',
    tone: 'better',
  })
  expect(toneOf('60.00', '100.00', 'up')).toBe('worse')
  expect(toneOf('250.00', '200.00', 'down')).toBe('worse')
  expect(toneOf('60.00', '100.00', 'down')).toBe('better')
  expect(toneOf('250.00', '200.00')).toBeUndefined()
})

test('a change that shows as zero has no tone, and the smallest that shows has one', () => {
  for (const now of ['10004.00', '9996.00', '10000.00']) {
    const stat = statOf({ label: 'A', now, before: '10000.00', good: 'up' }, show, percent)
    expect([stat.change, stat.tone]).toEqual(['0.0%', undefined])
  }
  expect(toneOf('10005.00', '10000.00', 'up')).toBe('better')
})

test('without a figure of last year there is no second line, and after a zero no change', () => {
  const alone = statOf({ label: 'A', now: '5.00', good: 'up' }, show, percent)
  expect([alone.value, alone.before, alone.change, alone.tone]).toEqual(['<5.00>', undefined, undefined, undefined])
  const first = statOf({ label: 'A', now: '5.00', before: '0.00', good: 'up' }, show, percent)
  expect([first.before, first.change, first.tone]).toEqual(['<0.00>', undefined, undefined])
})

test('a percent and a count are written as the language does', () => {
  expect(percentFormat('en')(0.092)).toBe('+9.2%')
  expect(percentFormat('en')(-0.4)).toBe('-40.0%')
  expect(percentFormat('id')(0.092)).toBe('+9,2%')
  expect(countFormat('en')('1234')).toBe('1,234')
  expect(countFormat('id')('1234')).toBe('1.234')
})

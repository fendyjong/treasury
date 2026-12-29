import { countries } from '@/modules/access/countries'
import { expect, test } from 'vitest'
import { isDay, periodOf, settingsOf, today, yearOf } from './today'

test('the date follows the country, also over the end of a year', () => {
  const now = new Date('2026-12-31T23:00:00Z')
  expect(today(settingsOf('ID').zone, now)).toBe('2027-01-01')
  expect(today(settingsOf('AU').zone, now)).toBe('2027-01-01')
  expect(today('UTC', now)).toBe('2026-12-31')
})

test('every country offered has a zone and a currency', () => {
  const missing = countries.filter((country) => {
    try {
      const { zone, currency } = settingsOf(country)
      return !today(zone) || !Intl.supportedValuesOf('currency').includes(currency)
    } catch {
      return true
    }
  })
  expect(missing).toEqual([])
  expect(() => settingsOf('ZZ')).toThrow('ZZ')
})

test.each([
  ['2026-02-28', true],
  ['2028-02-29', true],
  ['2026-02-30', false],
  ['2026-13-01', false],
  ['0000-01-01', false],
  ['2026-1-1', false],
  ['', false],
  [undefined, false],
  [['2026-01-01'], false],
])('%j is a day: %s', (text, answer) => {
  expect(isDay(text)).toBe(answer)
})

test('a wrong date takes its own default, and dates in the wrong order take both', () => {
  const defaults = yearOf('2026-05-17')
  expect(defaults).toEqual({ from: '2026-01-01', to: '2026-12-31' })
  expect(periodOf({}, defaults)).toEqual(defaults)
  expect(periodOf({ from: 'x', to: '2026-06-30' }, defaults)).toEqual({ from: '2026-01-01', to: '2026-06-30' })
  expect(periodOf({ from: '2026-07-01', to: '2026-06-30' }, defaults)).toEqual(defaults)
  expect(periodOf({ from: '2027-07-01' }, defaults)).toEqual(defaults)
  expect(periodOf({ from: '2026-07-01' })).toEqual({ from: '2026-07-01' })
  expect(periodOf({ from: '2026-07-01', to: '2026-06-30' })).toEqual({})
})

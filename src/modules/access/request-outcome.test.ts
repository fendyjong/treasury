import { expect, test } from 'vitest'
import { outcome, tally, type Asked, type RequestState } from './request-outcome'

const start = new Date('2026-01-01T00:00:00Z')
const onDay = (days: number) => new Date(start.getTime() + days * 24 * 60 * 60 * 1000)

const yes: Asked = { answer: 'approve', able: true, admin: false }
const no: Asked = { answer: 'refuse', able: true, admin: false }
const silent: Asked = { answer: null, able: true, admin: false }
const admin = (person: Asked): Asked => ({ ...person, admin: true })
const gone = (person: Asked): Asked => ({ ...person, able: false })

const decided = (people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
  outcome({ createdAt: start, adminDecides: false, proposer: { able: true }, ...more }, people, onDay(day))

test('lapses when the proposer is not able any more, also with every approval or a refusal', () => {
  for (const people of [[yes, yes, yes], [no], []])
    for (const adminDecides of [false, true])
      expect(decided(people.map(admin), 1, { proposer: { able: false }, adminDecides })).toBe('lapsed')
})

test('takes effect at once with three approvals, or with all when fewer count', () => {
  expect(decided([yes, yes, silent, silent, silent])).toBe('open')
  expect(decided([yes, yes, yes, silent, silent], 0)).toBe('done')
  expect(decided([yes, silent])).toBe('open')
  expect(decided([yes, yes])).toBe('done')
  expect(decided([silent])).toBe('open')
})

test('a refusal ends it, also after approvals and by somebody who is switched off since', () => {
  expect(decided([yes, yes, no])).toBe('refused')
  expect(decided([yes, yes, yes, no])).toBe('refused')
  expect(decided([yes, gone(no)])).toBe('refused')
  expect(decided([silent, no], 20)).toBe('refused')
})

test('of two people asked, one approval is enough from day 14 on', () => {
  expect(decided([yes, silent], 13.99)).toBe('open')
  expect(decided([yes, silent], 14)).toBe('done')
})

test('an approval by somebody who is switched off since does not count', () => {
  expect(decided([gone(yes), silent])).toBe('open')
  expect(decided([gone(yes), yes])).toBe('done')
  expect(decided([yes, gone(silent)])).toBe('done')
  expect(decided([gone(yes)])).toBe('lapsed')
})

test('lapses when nobody answers for 14 days, nobody who was asked is left, or nobody was asked', () => {
  expect(decided([silent, silent], 13.99)).toBe('open')
  expect(decided([silent, silent], 14)).toBe('lapsed')
  expect(decided([gone(silent)])).toBe('lapsed')
  expect(decided([], 0)).toBe('lapsed')
})

test('a request without a proposer, as a reset is, never takes effect without an approval that counts', () => {
  for (const day of [0, 14, 60]) {
    for (const people of [[], [silent], [silent, silent], [gone(silent)], [gone(yes)], [gone(yes), silent], [yes, no]])
      expect(decided(people, day, { proposer: null })).not.toBe('done')
    expect(decided([], day, { proposer: null, adminDecides: true })).toBe('lapsed')
    expect(decided([yes], day, { proposer: null })).toBe('done')
  }
})

test('when the admin decides and nobody is asked, it is done at once', () => {
  expect(decided([], 0, { adminDecides: true })).toBe('done')
})

test.each([
  ['with a proposer', { able: true }],
  ['without one', null],
])('when the admin decides a request %s, the answer of one admin counts and no other', (_, proposer) => {
  const by = (people: Asked[], day = 1) => decided(people, day, { adminDecides: true, proposer })
  expect(by([admin(yes), admin(silent), silent])).toBe('done')
  expect(by([admin(no), admin(silent)])).toBe('refused')
  expect(by([admin(gone(no)), admin(silent)])).toBe('refused')

  // Somebody who was an admin when asked and is none now neither lets it through nor stops it.
  for (const answer of [yes, no]) {
    expect(by([answer, admin(silent)])).toBe('open')
    expect(by([answer, answer, answer])).toBe('lapsed')
  }
  // Neither does an admin who is switched off, and with none left it waits for nobody.
  expect(by([admin(gone(yes)), admin(silent)])).toBe('open')
  expect(by([admin(gone(silent)), silent])).toBe('lapsed')

  expect(by([admin(silent)], 13.99)).toBe('open')
  expect(by([admin(silent)], 14)).toBe('lapsed')
})

test('when the admin decides, one approval is needed and only admins are counted', () => {
  const people = [admin(silent), admin(silent), silent, yes]
  expect(tally(start, people, onDay(1), true)).toEqual({ counting: 2, approved: 0, needed: 1 })
  expect(tally(start, [admin(yes), ...people], onDay(14), true)).toEqual({ counting: 1, approved: 1, needed: 1 })
  expect(tally(start, people, onDay(14), true)).toEqual({ counting: 0, approved: 0, needed: 1 })
})

test('counts who counts now, who approved and how many are needed', () => {
  expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1), false)).toEqual({
    counting: 4,
    approved: 1,
    needed: 3,
  })
  expect(tally(start, [yes, silent], onDay(14), false)).toEqual({ counting: 1, approved: 1, needed: 1 })
  expect(tally(start, [silent, no], onDay(14), false)).toEqual({ counting: 0, approved: 0, needed: 0 })
})

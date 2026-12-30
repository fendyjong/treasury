import { expect, test } from 'vitest'
import { outcome, tally, type Asked, type RequestState } from './request-outcome'

const start = new Date('2026-01-01T00:00:00Z')
const onDay = (days: number) => new Date(start.getTime() + days * 24 * 60 * 60 * 1000)

const yes: Asked = { answer: 'approve', able: true }
const no: Asked = { answer: 'refuse', able: true }
const silent: Asked = { answer: null, able: true }
const gone = (person: Asked): Asked => ({ ...person, able: false })

const request = (kind: string, more: Partial<RequestState> = {}): RequestState => ({
  kind,
  createdAt: start,
  objected: false,
  proposer: { able: true, inHousehold: true },
  ...more,
})
const decided = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
  outcome(request(kind, more), people, onDay(day))

const kinds = ['user_add', 'user_off', 'user_on', 'household_join', 'taxpayer_hand_over', 'household_delete']
const others = kinds.filter((kind) => kind !== 'user_off')

test.each(kinds)('%s lapses when the proposer is not able any more, also with every approval', (kind) => {
  expect(decided(kind, [yes, yes, yes], 1, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
})

test('only adding a user asks that the proposer still belongs to the household', () => {
  const moved = { proposer: { able: true, inHousehold: false } }
  expect(decided('user_add', [yes], 1, moved)).toBe('lapsed')
  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 1, moved)).toBe('done')
})

test.each(kinds)('%s takes effect with three approvals, or with all when fewer count', (kind) => {
  expect(decided(kind, [yes, yes, silent, silent, silent])).toBe('open')
  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe('done')
  expect(decided(kind, [yes, silent])).toBe('open')
  expect(decided(kind, [yes, yes])).toBe('done')
  expect(decided(kind, [silent])).toBe('open')
})

test.each(kinds)('a refusal ends %s, also after two approvals and by somebody who is switched off since', (kind) => {
  expect(decided(kind, [yes, yes, no])).toBe('refused')
  expect(decided(kind, [yes, gone(no)])).toBe('refused')
  expect(decided(kind, [silent, no], 20)).toBe('refused')
})

test.each(kinds)('of two people asked for %s, one approval is enough from day 14 on', (kind) => {
  expect(decided(kind, [yes, silent], 13.99)).toBe('open')
  expect(decided(kind, [yes, silent], 14)).toBe('done')
})

test.each(kinds)('for %s an approval by somebody who is switched off since does not count', (kind) => {
  expect(decided(kind, [gone(yes), silent])).toBe('open')
  expect(decided(kind, [gone(yes), yes])).toBe('done')
  expect(decided(kind, [yes, gone(silent)])).toBe('done')
  // Alone it carries nothing: a switch-off goes on waiting for its 60th day.
  expect(decided(kind, [gone(yes)])).toBe(kind === 'user_off' ? 'open' : 'lapsed')
})

test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was asked is left', (kind) => {
  expect(decided(kind, [silent, silent], 13.99)).toBe('open')
  expect(decided(kind, [silent, silent], 14)).toBe('lapsed')
  expect(decided(kind, [gone(silent)])).toBe('lapsed')
})

test('switching a user off takes effect after 60 days when nobody is there or nobody answers', () => {
  for (const people of [[], [silent, silent]]) {
    expect(decided('user_off', people, 14)).toBe('open')
    expect(decided('user_off', people, 59.99)).toBe('open')
    expect(decided('user_off', people, 60)).toBe('done')
  }
  expect(decided('user_off', [silent, yes], 20)).toBe('done')
})

test('an objection decides once nobody else counts, also when it was made earlier', () => {
  const objected = { objected: true }
  expect(decided('user_off', [silent], 5, objected)).toBe('open')
  expect(decided('user_off', [silent], 14, objected)).toBe('objected')
  expect(decided('user_off', [silent], 60, objected)).toBe('objected')
  expect(decided('user_off', [], 0, objected)).toBe('objected')
  expect(decided('user_off', [yes], 5, objected)).toBe('done')
})

test('with nobody to ask, the proposer alone adds a user or switches one on, and nothing else', () => {
  expect(others.map((kind) => decided(kind, [], 0))).toEqual(['done', 'done', 'lapsed', 'lapsed', 'lapsed'])
})

test('a request without a proposer never takes effect without an approval', () => {
  const nobody = { proposer: null }
  for (const kind of ['user_add', 'user_on', 'sign_in_reset']) {
    expect(decided(kind, [], 0, nobody)).toBe('lapsed')
    expect(decided(kind, [yes], 0, nobody)).toBe('done')
  }
})

test('a reset, which has no proposer, never ends as done without an approval that still counts', () => {
  const reset = (people: Asked[], day: number) => decided('sign_in_reset', people, day, { proposer: null })
  for (const day of [0, 14, 60]) {
    for (const people of [[], [silent], [silent, silent], [gone(silent)], [gone(yes)], [gone(yes), silent], [yes, no]])
      expect(reset(people, day)).not.toBe('done')
    expect(reset([yes], day)).toBe('done')
  }
})

test('counts who counts now, who approved and how many are needed', () => {
  expect(tally(start, [yes, silent, silent, silent, gone(yes)], onDay(1))).toEqual({
    counting: 4,
    approved: 1,
    needed: 3,
  })
  expect(tally(start, [yes, silent], onDay(14))).toEqual({ counting: 1, approved: 1, needed: 1 })
  expect(tally(start, [silent, no], onDay(14))).toEqual({ counting: 0, approved: 0, needed: 0 })
})

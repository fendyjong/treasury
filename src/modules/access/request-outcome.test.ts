import { expect, test } from 'vitest'
import { outcome, tally, type Asked, type RequestState } from './request-outcome'

const start = new Date('2026-01-01T00:00:00Z')
const onDay = (days: number) => new Date(start.getTime() + days * 24 * 60 * 60 * 1000)

const yes: Asked = { answer: 'approve', able: true, admin: false }
const no: Asked = { answer: 'refuse', able: true, admin: false }
const silent: Asked = { answer: null, able: true, admin: false }
const admin = (person: Asked): Asked => ({ ...person, admin: true })
const gone = (person: Asked): Asked => ({ ...person, able: false })

const request = (kind: string, more: Partial<RequestState> = {}): RequestState => ({
  kind,
  createdAt: start,
  objected: false,
  adminDecides: false,
  proposer: { able: true, inHousehold: true },
  ...more,
})
const decided = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
  outcome(request(kind, more), people, onDay(day))

const kinds = [
  'user_add',
  'user_off',
  'role_take',
  'user_on',
  'household_join',
  'taxpayer_hand_over',
  'household_delete',
]
const against = ['user_off', 'role_take']
const others = kinds.filter((kind) => !against.includes(kind))
/** What enough approvals give before day 14. */
const early = (kind: string) => (['taxpayer_hand_over', 'household_delete'].includes(kind) ? 'done' : 'open')

test.each(kinds)('%s lapses when the proposer is not able any more, also with every approval', (kind) => {
  expect(decided(kind, [yes, yes, yes], 1, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
})

test('only adding a user asks that the proposer still belongs to the household', () => {
  const moved = { proposer: { able: true, inHousehold: false } }
  expect(decided('user_add', [yes], 1, moved)).toBe('lapsed')
  expect(decided('user_add', [yes], 14, moved)).toBe('lapsed')
  for (const kind of kinds.slice(1)) expect(decided(kind, [yes], 14, moved)).toBe('done')
})

test.each(kinds)('%s takes effect with three approvals, or with all when fewer count', (kind) => {
  expect(decided(kind, [yes, yes, silent, silent, silent])).toBe('open')
  expect(decided(kind, [yes, yes, yes, silent, silent])).toBe(early(kind))
  expect(decided(kind, [yes, silent])).toBe('open')
  expect(decided(kind, [yes, yes])).toBe(early(kind))
  expect(decided(kind, [silent])).toBe('open')
})

test.each(kinds.filter((kind) => early(kind) === 'open'))(
  '%s takes effect on day 14 at the earliest, however many approve, and a refusal ends it until then',
  (kind) => {
    for (const day of [0, 13, 13.99]) {
      expect(decided(kind, [yes, yes, yes], day)).toBe('open')
      expect(decided(kind, [yes, yes, yes, no], day)).toBe('refused')
    }
    expect(decided(kind, [yes, yes, yes], 14)).toBe('done')
  }
)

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
  expect(decided(kind, [gone(yes), yes], 14)).toBe('done')
  expect(decided(kind, [yes, gone(silent)], 14)).toBe('done')
  // Alone it carries nothing: a step against a person goes on waiting for its 60th day.
  expect(decided(kind, [gone(yes)], 14)).toBe(against.includes(kind) ? 'open' : 'lapsed')
})

test.each(others)('%s lapses when nobody answers for 14 days, or nobody who was asked is left', (kind) => {
  expect(decided(kind, [silent, silent], 13.99)).toBe('open')
  expect(decided(kind, [silent, silent], 14)).toBe('lapsed')
  expect(decided(kind, [gone(silent)])).toBe('lapsed')
})

test.each(against)('%s takes effect after 60 days when nobody is there or nobody answers', (kind) => {
  for (const people of [[], [silent, silent]]) {
    expect(decided(kind, people, 14)).toBe('open')
    expect(decided(kind, people, 59.99)).toBe('open')
    expect(decided(kind, people, 60)).toBe('done')
  }
  expect(decided(kind, [silent, yes], 20)).toBe('done')
})

test.each(against)('an objection ends %s at once, whoever approved', (kind) => {
  for (const people of [[], [silent], [yes], [yes, yes, yes]])
    for (const day of [0, 5, 14, 60]) expect(decided(kind, people, day, { objected: true })).toBe('objected')
})

test.each(others)('an objection means nothing for %s', (kind) => {
  expect(decided(kind, [yes], 14, { objected: true })).toBe('done')
})

test('with nobody to ask, the proposer alone adds a user or switches one on, and nothing else', () => {
  expect(others.map((kind) => decided(kind, [], 0))).toEqual(['done', 'done', 'lapsed', 'lapsed', 'lapsed'])
})

test('a request without a proposer never takes effect without an approval', () => {
  const nobody = { proposer: null }
  for (const kind of ['user_add', 'user_on', 'sign_in_reset']) {
    expect(decided(kind, [], 0, nobody)).toBe('lapsed')
    expect(decided(kind, [], 0, { ...nobody, adminDecides: true })).toBe('lapsed')
    expect(decided(kind, [yes], 14, nobody)).toBe('done')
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

const byAdmin = (kind: string, people: Asked[], day = 1, more: Partial<RequestState> = {}) =>
  decided(kind, people, day, { adminDecides: true, ...more })

test.each(['user_add', 'user_off', 'user_on'])(
  'when the admin decides, %s with nobody asked is done at once',
  (kind) => {
    expect(byAdmin(kind, [], 0)).toBe('done')
    expect(byAdmin(kind, [], 0, { proposer: { able: false, inHousehold: true } })).toBe('lapsed')
  }
)

test.each([
  ['household_join', { able: true, inHousehold: false }],
  ['sign_in_reset', null],
])('when the admin decides %s, the answer of one admin counts and no other', (kind, proposer) => {
  const by = (people: Asked[], day = 1) => byAdmin(kind, people, day, { proposer })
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

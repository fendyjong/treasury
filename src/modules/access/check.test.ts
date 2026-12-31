import { resetDatabase } from '@/db/test-reset'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import {
  AccessDenied,
  authorize,
  can,
  filterAllowed,
  isAdminOfBooks,
  requireServerAdmin,
  requireUser,
  type Resource,
} from './check'
import { decide } from './decide'
import { guarded } from './guard'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let elsewhere: string
let users: Record<'keeper' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  users = {
    keeper: await addUser(household),
    member: await addUser(household, { role: 'reader' }),
    stranger: await addUser(elsewhere),
  }
  taxpayer = await addTaxpayerOf(users.keeper, household)
})

test.each([
  ['access.household.view', 'keeper', true],
  ['access.user.view', 'member', true],
  ['access.taxpayer.create', 'keeper', true],
  ['access.taxpayer.create', 'member', false],
  ['access.household.view', 'stranger', false],
  ['access.user.view', 'stranger', false],
  ['access.taxpayer.create', 'stranger', false],
] as const)('%s on the household, asked by the %s: %s', async (action, who, answer) => {
  await signInAs(users[who])
  expect(await can(action, { household })).toBe(answer)
})

// The owner is the member, who is not the keeper and only reads.
test.each([
  ['under the taxpayer', {}, { keeper: true, member: true, stranger: false }],
  ['owned by the member', { owned: true }, { keeper: true, member: true, stranger: false }],
  ['private to the member', { owned: true, private: true }, { keeper: false, member: true, stranger: false }],
  ['private, without an owner', { private: true }, { keeper: true, member: true, stranger: false }],
])('a record %s', async (_, { owned, ...rest }: { owned?: boolean; private?: boolean }, answers) => {
  const resource: Resource = { taxpayer, id: randomUUID(), ...(owned && { owner: users.member }), ...rest }
  for (const who of ['keeper', 'member', 'stranger'] as const) {
    await signInAs(users[who])
    expect([who, await can('access.taxpayer.view', resource)]).toEqual([who, answers[who]])
  }
})

test('only the mark makes a server admin, and it opens nothing that `can` guards', async () => {
  const marked = await addUser(elsewhere, { role: 'reader', server_admin: true })
  for (const who of [users.keeper, users.member]) {
    await signInAs(who)
    await expect(requireServerAdmin()).rejects.toThrow(AccessDenied)
  }
  await signInAs(marked)
  expect((await requireServerAdmin()).id).toBe(marked)
  for (const action of ['access.household.view', 'access.user.view', 'access.user.role', 'access.taxpayer.create'])
    expect([action, await can(action, { household })]).toEqual([action, false])
  for (const action of ['access.taxpayer.view', 'access.taxpayer.edit'])
    expect([action, await can(action, { taxpayer })]).toEqual([action, false])

  newBrowser()
  await expect(requireServerAdmin()).rejects.toThrow('redirect to /sign-in')
})

test('the keeper sees their own private record', async () => {
  await signInAs(users.keeper)
  expect(await can('access.taxpayer.view', { taxpayer, owner: users.keeper, private: true })).toBe(true)
})

test('an id in capital letters is the same id', async () => {
  await signInAs(users.member)
  expect(await can('access.household.view', { household: household.toUpperCase() })).toBe(true)
  expect(await can('access.taxpayer.view', { taxpayer, owner: users.member.toUpperCase(), private: true })).toBe(true)
})

test('the built-in rule refuses a household action it does not list', async () => {
  await signInAs(users.keeper)
  expect(await decide(await requireUser(), 'books.household.close', { household })).toBe(false)
})

test('an id that is no UUID, or matches nothing, is refused', async () => {
  await signInAs(users.keeper)
  for (const id of ['', '1', `${taxpayer}x`, `${taxpayer}\n`, "' or true --"]) {
    expect(await can('access.taxpayer.view', { taxpayer: id })).toBe(false)
    expect(await can('access.taxpayer.view', { taxpayer, id })).toBe(false)
    expect(await can('access.taxpayer.view', { taxpayer, owner: id })).toBe(false)
    expect(await can('access.household.view', { household: id })).toBe(false)
    expect(await can('documents.household.view', { household, id })).toBe(false)
  }
  expect(await can('access.taxpayer.view', { taxpayer: randomUUID() })).toBe(false)
})

test('an undeclared action and the wrong form of resource throw, also when nobody is signed in', async () => {
  const mistakes = async () => {
    await expect(can('access.taxpayer.burn', { taxpayer })).rejects.toThrow('access.taxpayer.burn')
    await expect(can('access.taxpayer.create', { taxpayer: 'x' })).rejects.toThrow('access.taxpayer.create')
    await expect(can('access.taxpayer.view', { household })).rejects.toThrow('access.taxpayer.view')
  }
  await mistakes()
  await signInAs(users.keeper)
  await mistakes()
})

test('nobody signed in: `can` is false, and the others redirect', async () => {
  expect(await can('access.household.view', { household })).toBe(false)
  await expect(requireUser()).rejects.toThrow('redirect to /sign-in')
  await expect(authorize('access.household.view', { household })).rejects.toThrow('redirect to /sign-in')
})

test('`authorize` passes or throws, and `guarded` turns only the refusal into an answer', async () => {
  await signInAs(users.stranger)
  await authorize('access.household.view', { household: elsewhere })
  await expect(authorize('access.taxpayer.view', { taxpayer })).rejects.toThrow(AccessDenied)

  const denied = await guarded(() => authorize('access.taxpayer.view', { taxpayer }))
  expect(denied).toEqual({ ok: false, error: 'denied' })
  expect(await guarded(async () => 'done')).toBe('done')
  await expect(guarded(async () => Promise.reject(new Error('other')))).rejects.toThrow('other')
})

test('`filterAllowed` keeps the allowed rows in their order', async () => {
  const names = ['c', 'a', 'b']
  const rows = []
  for (const name of names) {
    rows.push({ name, id: await addTaxpayerOf(users.keeper, household, name) })
    rows.push({ name: `not ${name}`, id: await addTaxpayerOf(users.stranger, elsewhere, name) })
  }
  await signInAs(users.keeper)
  const allowed = await filterAllowed('access.taxpayer.view', rows, ({ id }) => ({ taxpayer: id }))
  expect(allowed.map(({ name }) => name)).toEqual(names)
})

test('an admin of the books is one of the household the taxpayer belongs to', async () => {
  const admin = await addUser(household)
  const manager = await addUser(household, { role: 'manager' })
  const answers = {
    [admin]: true,
    [users.keeper]: true,
    [manager]: false,
    [users.member]: false,
    [users.stranger]: false,
  }
  for (const [user, answer] of Object.entries(answers)) {
    await signInAs(user)
    expect(await isAdminOfBooks(taxpayer)).toBe(answer)
  }
  // Keeping the taxpayer is not enough: this one lives in another household.
  const elsewheres = await addTaxpayerOf(users.keeper, elsewhere)
  await signInAs(users.keeper)
  for (const id of [elsewheres, randomUUID(), 'x', '']) expect(await isAdminOfBooks(id)).toBe(false)
  newBrowser()
  expect(await isAdminOfBooks(taxpayer)).toBe(false)
})

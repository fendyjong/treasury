import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { beforeEach, expect, test, vi } from 'vitest'
import { can, type Resource } from './check'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const VIEW = 'access.taxpayer.view'
const EDIT = 'access.taxpayer.edit'

let household: string
let users: Record<'keeper' | 'owner' | 'member' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  users = {
    keeper: await addUser(household),
    owner: await addUser(household),
    member: await addUser(household),
    stranger: await addUser(await addHousehold()),
  }
  taxpayer = await addTaxpayerOf(users.keeper, household)
})

/** The record all these tests are about: the owner's account, open or private, or one without an owner. */
const record = randomUUID()
const open = () => ({ taxpayer, id: record, owner: users.owner })
const secret = () => ({ ...open(), private: true })
const ownerless = () => ({ taxpayer, id: record, private: true })

async function asks(who: keyof typeof users, action: string, resource: Resource) {
  await signInAs(users[who])
  return can(action, resource)
}
const give = (to: keyof typeof users, by: keyof typeof users, more: object = {}, actions = [VIEW]) =>
  addGrant({ to_user_id: users[to], given_by: users[by], taxpayer_id: taxpayer, ...more }, actions)
const onRecord = { record_kind: 'books.account', record_id: record }

test.each(['member', 'stranger'] as const)('without a grant the %s sees nothing', async (who) => {
  for (const resource of [{ taxpayer }, open(), secret(), ownerless()])
    expect(await asks(who, VIEW, resource)).toBe(false)
})

test.each(['member', 'stranger'] as const)(
  'a grant on the whole taxpayer opens to the %s what is not private',
  async (who) => {
    await give(who, 'keeper')
    expect(await asks(who, VIEW, { taxpayer })).toBe(true)
    expect(await asks(who, VIEW, open())).toBe(true)
    expect(await asks(who, VIEW, ownerless())).toBe(true)
    expect(await asks(who, VIEW, secret())).toBe(false)
    // Not even when the record's owner is the keeper, who gave the grant.
    expect(await asks(who, VIEW, { ...secret(), owner: users.keeper })).toBe(false)
    expect(await asks(who, EDIT, { taxpayer })).toBe(false)

    const other = await addTaxpayerOf(users.keeper, household)
    expect(await asks(who, VIEW, { taxpayer: other })).toBe(false)
    expect(await asks(who === 'member' ? 'stranger' : 'member', VIEW, { taxpayer })).toBe(false)
  }
)

test('a grant on one record opens that record and nothing else', async () => {
  await give('stranger', 'keeper', onRecord)
  expect(await asks('stranger', VIEW, open())).toBe(true)
  expect(await asks('stranger', EDIT, open())).toBe(false)
  expect(await asks('stranger', VIEW, { ...open(), id: randomUUID() })).toBe(false)
  expect(await asks('stranger', VIEW, { taxpayer })).toBe(false)
  const other = await addTaxpayerOf(users.keeper, household)
  expect(await asks('stranger', VIEW, { ...open(), taxpayer: other })).toBe(false)
})

test('a private record is opened only by a grant that its owner gave', async () => {
  // Given while the record was open: it counts again when the record is open again.
  await give('stranger', 'keeper', onRecord)
  expect(await asks('stranger', VIEW, secret())).toBe(false)
  expect(await asks('stranger', VIEW, ownerless())).toBe(true)

  await give('stranger', 'owner', onRecord)
  expect(await asks('stranger', VIEW, secret())).toBe(true)
  // The record has another owner now, so the former owner's grant opens nothing.
  expect(await asks('stranger', VIEW, { ...secret(), owner: users.member })).toBe(false)
})

test('the keeper sees a private record of somebody else only when its owner lets them', async () => {
  expect(await asks('keeper', VIEW, secret())).toBe(false)
  await give('keeper', 'owner', onRecord)
  expect(await asks('keeper', VIEW, secret())).toBe(true)
})

test('a grant counts through its last day in UTC, and until it is taken back', async () => {
  const day = (days: number) => sql<string>`(now() at time zone 'utc')::date + ${sql.lit(days)}`
  const seen = async () => asks('stranger', VIEW, { taxpayer })

  const id = await give('stranger', 'keeper', { ends_on: day(-1) })
  expect(await seen()).toBe(false)
  for (const ends_on of [day(0), day(1), null]) {
    await db.updateTable('access_grants').set({ ends_on }).where('id', '=', id).execute()
    expect(await seen()).toBe(true)
  }
  await db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', id).execute()
  expect(await seen()).toBe(false)
})

test('a grant opens nothing of the household itself', async () => {
  await give('stranger', 'keeper', {}, [VIEW, EDIT])
  expect(await asks('stranger', 'access.household.view', { household })).toBe(false)
  expect(await asks('stranger', 'access.user.view', { household })).toBe(false)
})

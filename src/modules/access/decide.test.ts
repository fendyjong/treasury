import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { beforeEach, describe, expect, test, vi } from 'vitest'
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

describe('a record of a household', () => {
  const DOCUMENT = 'documents.household.view'
  const verbs = ['view', 'create', 'edit', 'delete'].map((verb) => `documents.household.${verb}`)
  const document = randomUUID()
  const onDocument = { record_kind: 'documents.household', record_id: document }
  const giveDocument = (actions = [DOCUMENT], more: object = {}) =>
    addGrant(
      { to_user_id: users.stranger, given_by: users.member, household_id: household, ...onDocument, ...more },
      actions
    )

  test('is open to every user of that household, for each of the four actions, and to nobody else', async () => {
    for (const action of verbs)
      for (const resource of [{ household }, { household, id: document }]) {
        for (const who of ['keeper', 'owner', 'member'] as const) expect(await asks(who, action, resource)).toBe(true)
        expect(await asks('stranger', action, resource)).toBe(false)
      }
  })

  test('a grant opens that one record to somebody outside, for the actions it lists', async () => {
    await giveDocument()
    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(true)
    // Ids are compared as texts, and an address may hold capital letters.
    expect(await asks('stranger', DOCUMENT, { household: household.toUpperCase(), id: document.toUpperCase() })).toBe(
      true
    )
    for (const action of verbs.filter((name) => name !== DOCUMENT))
      expect(await asks('stranger', action, { household, id: document })).toBe(false)
  })

  test('the grant opens nothing wider', async () => {
    const actions = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
    // Every declared action, to show that where it counts is what holds it back.
    await giveDocument(actions.map(({ name }) => name))
    const elsewhere = await addHousehold()
    const under = await addTaxpayerOf(users.keeper, household)
    for (const { name, scope } of actions) {
      const others: Resource[] =
        scope === 'household'
          ? [{ household }, { household, id: randomUUID() }, { household: elsewhere, id: document }]
          : [{ taxpayer }, { taxpayer: under, id: document }, { taxpayer: household, id: document }]
      for (const resource of others) expect([name, await asks('stranger', name, resource)]).toEqual([name, false])
    }
  })

  test('a grant under a taxpayer opens nothing of a household, whatever its record is called', async () => {
    await give('stranger', 'keeper', {}, [DOCUMENT])
    await give('stranger', 'keeper', onDocument, [DOCUMENT])
    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(false)
    expect(await asks('stranger', DOCUMENT, { household })).toBe(false)
  })

  test('the grant ends when it is taken back, and stays when its holder moves', async () => {
    const id = await giveDocument()
    await db
      .updateTable('users')
      .set({ household_id: await addHousehold() })
      .where('id', '=', users.stranger)
      .execute()
    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(true)
    await db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', id).execute()
    expect(await asks('stranger', DOCUMENT, { household, id: document })).toBe(false)
  })

  test('whoever leaves the household loses what they had as its user', async () => {
    await db
      .updateTable('users')
      .set({ household_id: await addHousehold() })
      .where('id', '=', users.member)
      .execute()
    for (const action of verbs) expect(await asks('member', action, { household, id: document })).toBe(false)
  })
})

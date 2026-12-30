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
let users: Record<'keeper' | 'owner' | 'admin' | 'manager' | 'reader' | 'stranger', string>
let taxpayer: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  users = {
    // These two only read by their role, so what else they may do comes from keeping and owning.
    keeper: await addUser(household, { role: 'reader' }),
    owner: await addUser(household, { role: 'reader' }),
    admin: await addUser(household, { role: 'admin' }),
    manager: await addUser(household, { role: 'manager' }),
    reader: await addUser(household, { role: 'reader' }),
    // An admin, which counts for nothing outside their own household.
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

test('without a grant a user of another household sees nothing', async () => {
  for (const resource of [{ taxpayer }, open(), secret(), ownerless()])
    expect(await asks('stranger', VIEW, resource)).toBe(false)
})

test('a grant on the whole taxpayer opens to a user of another household what is not private', async () => {
  await give('stranger', 'keeper')
  expect(await asks('stranger', VIEW, { taxpayer })).toBe(true)
  expect(await asks('stranger', VIEW, open())).toBe(true)
  expect(await asks('stranger', VIEW, ownerless())).toBe(true)
  expect(await asks('stranger', VIEW, secret())).toBe(false)
  // Not even when the record's owner is the keeper, who gave the grant.
  expect(await asks('stranger', VIEW, { ...secret(), owner: users.keeper })).toBe(false)
  expect(await asks('stranger', EDIT, { taxpayer })).toBe(false)

  const other = await addTaxpayerOf(users.keeper, household)
  expect(await asks('stranger', VIEW, { taxpayer: other })).toBe(false)
})

const rolesOf = ['admin', 'manager', 'reader'] as const
/** Who of the three may, by their role alone. */
async function byRole(action: string, resource: Resource) {
  const may = []
  for (const who of rolesOf) if (await asks(who, action, resource)) may.push(who)
  return may
}
const EVERYBODY = [...rolesOf]
const MANAGING = ['admin', 'manager']

describe('what a role gives under a taxpayer of the household', () => {
  test.each([
    [VIEW, EVERYBODY],
    ['books.entry.view', EVERYBODY],
    ['books.report.view', EVERYBODY],
    ['assets.asset.view', EVERYBODY],
    ['books.entry.create', MANAGING],
    ['books.ledger.open', MANAGING],
    ['books.account.post', MANAGING],
    ['assets.asset.edit', MANAGING],
    [EDIT, ['admin']],
    ['documents.personal.view', ['admin']],
    ['documents.personal.create', []],
    ['documents.personal.edit', []],
    ['documents.personal.delete', []],
  ])('%s: %j', async (action, who) => {
    // The whole taxpayer, another user's record that is not private, and one that nobody owns.
    for (const resource of [{ taxpayer }, open(), ownerless()]) expect(await byRole(action, resource)).toEqual(who)
    expect(await asks('stranger', action, { taxpayer })).toBe(false)
    expect(await asks('keeper', action, { taxpayer })).toBe(true)
  })

  test('a private account of another member is closed to all three, and open to its owner', async () => {
    for (const action of ['books.account.view', 'books.account.edit']) {
      expect(await byRole(action, secret())).toEqual([])
      expect(await asks('owner', action, secret())).toBe(true)
    }
  })

  test('a taxpayer of another household is closed to all three', async () => {
    const elsewhere = await addTaxpayerOf(users.stranger, await addHousehold())
    for (const action of [VIEW, EDIT, 'books.entry.view', 'documents.personal.view'])
      expect(await byRole(action, { taxpayer: elsewhere })).toEqual([])
  })

  test('a grant gives a reader what their role does not', async () => {
    await give('reader', 'keeper', {}, ['books.entry.create', 'documents.personal.edit'])
    expect(await asks('stranger', 'books.entry.create', { taxpayer })).toBe(false)
    expect(await byRole('books.entry.create', { taxpayer })).toEqual(EVERYBODY)
    expect(await byRole('documents.personal.edit', { taxpayer })).toEqual(['reader'])
    expect(await asks('reader', 'books.entry.edit', { taxpayer })).toBe(false)
  })

  test('a user who moves away loses it, and the role counts in the household they are in now', async () => {
    const there = await addHousehold()
    const theirs = await addTaxpayerOf(users.stranger, there)
    await db.updateTable('users').set({ household_id: there }).where('id', '=', users.admin).execute()
    expect(await asks('admin', VIEW, { taxpayer })).toBe(false)
    expect(await asks('admin', EDIT, { taxpayer: theirs })).toBe(true)
  })
})

test.each([
  ['access.household.view', EVERYBODY],
  ['access.user.view', EVERYBODY],
  ['assistant.settings.view', EVERYBODY],
  ['assistant.settings.edit', EVERYBODY],
  ['documents.household.view', EVERYBODY],
  ['documents.household.create', MANAGING],
  ['documents.household.edit', MANAGING],
  ['documents.household.delete', MANAGING],
  ['access.taxpayer.create', ['admin']],
  ['access.user.role', ['admin']],
])('what a role gives in the household: %s: %j', async (action, who) => {
  expect(await byRole(action, { household })).toEqual(who)
  expect(await asks('stranger', action, { household })).toBe(false)
})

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
  expect(await asks('stranger', VIEW, { ...secret(), owner: users.manager })).toBe(false)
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
      { to_user_id: users.stranger, given_by: users.admin, household_id: household, ...onDocument, ...more },
      actions
    )

  test('is seen by every user of that household, changed by those who manage, and closed to everybody else', async () => {
    for (const action of verbs) {
      expect(await byRole(action, { household, id: document })).toEqual(action === DOCUMENT ? EVERYBODY : MANAGING)
      expect(await asks('stranger', action, { household, id: document })).toBe(false)
    }
  })

  test('a grant lets a reader change that one record', async () => {
    await giveDocument(['documents.household.edit'], { to_user_id: users.reader })
    expect(await asks('reader', 'documents.household.edit', { household, id: document })).toBe(true)
    expect(await asks('reader', 'documents.household.edit', { household, id: randomUUID() })).toBe(false)
    expect(await asks('reader', 'documents.household.edit', { household })).toBe(false)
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
      .where('id', '=', users.manager)
      .execute()
    for (const action of verbs) expect(await asks('manager', action, { household, id: document })).toBe(false)
  })
})

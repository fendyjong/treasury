import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied } from './check'
import { setRole } from './roles'
import { addAbleUser, addHousehold, addUser, connectionsWait, newBrowser, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let budi: string
let siti: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household)
  siti = await addAbleUser(household, { role: 'reader' })
  await signInAs(budi)
})

const lastAdmin = { key: 'role.lastAdmin' }
const roleOf = async (id: string) =>
  (await db.selectFrom('users').select('role').where('id', '=', id).executeTakeFirstOrThrow()).role
const change = (id: string, values: { role: string }) =>
  db.updateTable('users').set(values).where('id', '=', id).execute()
const events = () =>
  db
    .selectFrom('access_events')
    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .orderBy('id')
    .execute()

test('an admin sets each role of a member, with an event', async () => {
  for (const role of ['manager', 'reader', 'admin']) {
    await setRole(siti, role)
    expect(await roleOf(siti)).toBe(role)
  }
  expect(await events()).toEqual(
    ['manager', 'reader', 'admin'].map((role) => ({
      kind: 'role_set',
      actor: budi,
      subject: siti,
      detail: { household, role },
    }))
  )
})

test('nobody else sets a role, not even their own', async () => {
  for (const role of ['manager', 'reader']) {
    await change(siti, { role })
    await signInAs(siti)
    for (const user of [siti, budi]) await expect(setRole(user, 'admin')).rejects.toThrow(AccessDenied)
  }
  expect(await roleOf(siti)).toBe('reader')
  expect(await events()).toEqual([])
  newBrowser()
  await expect(setRole(siti, 'admin')).rejects.toThrow('redirect to /sign-in')
})

test('another admin, a user of another household, an unknown role and an id that is none are denied', async () => {
  const other = await addAbleUser(household)
  const stranger = await addAbleUser(await addHousehold(), { role: 'reader' })
  for (const [user, role] of [
    [other, 'reader'],
    [other, 'admin'],
    [stranger, 'manager'],
    [siti, 'owner'],
    [siti, ''],
    ['x', 'reader'],
    [randomUUID(), 'reader'],
  ])
    await expect(setRole(user, role)).rejects.toThrow(AccessDenied)
  expect(await Promise.all([other, stranger, siti].map(roleOf))).toEqual(['admin', 'reader', 'reader'])
  expect(await events()).toEqual([])
})

test('the last admin who can sign in stays one, and may give it up once there is a second', async () => {
  await addUser(household)
  await addAbleUser(household, { switched_off_at: new Date() })
  await addAbleUser(await addHousehold())
  for (const role of ['manager', 'reader']) await expect(setRole(budi, role)).rejects.toMatchObject(lastAdmin)
  expect(await roleOf(budi)).toBe('admin')
  await setRole(budi, 'admin')

  await setRole(siti, 'admin')
  await setRole(budi, 'manager')
  expect(await roleOf(budi)).toBe('manager')
  await expect(setRole(siti, 'reader')).rejects.toThrow(AccessDenied)
})

test.each([
  ['demoted', { role: 'manager' }],
  ['switched off', { switched_off_at: new Date() }],
])('an admin who is %s between the check and the lock is denied', async (_, values) => {
  let setting
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
    setting = expect(setRole(siti, 'admin')).rejects.toThrow(AccessDenied)
    await connectionsWait(1)
    await trx.updateTable('users').set(values).where('id', '=', budi).execute()
  })
  await setting
  expect(await roleOf(siti)).toBe('reader')
})

test('of two admins who give up the role at once, one stays', async () => {
  await change(siti, { role: 'admin' })
  // The events are held, so neither call commits before the other has counted the admins.
  const calls = await db.transaction().execute(async (trx) => {
    await sql`lock table access_events in share mode`.execute(trx)
    const first = setRole(budi, 'reader')
    await connectionsWait(1)
    await signInAs(siti)
    const both = Promise.allSettled([first, setRole(siti, 'reader')])
    await connectionsWait(2)
    return { both }
  })
  expect(await calls.both).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: lastAdmin }])
  expect([await roleOf(budi), await roleOf(siti)]).toEqual(['reader', 'admin'])
})

describe('the roles of the users that exist when the update comes', () => {
  const day = (days: number) => new Date(Date.UTC(2026, 0, days))
  const started = (user: string, of: string) =>
    db
      .insertInto('access_events')
      .values({ kind: 'household_started', actor_user_id: user, detail: JSON.stringify({ household: of }) })
      .execute()

  test('whoever started the household is its admin, else its oldest user who can sign in, else its oldest', async () => {
    await resetDatabase()
    const roles = new Map<string, string>()
    /** A household with these users, the oldest first, and which of them the update makes its admin. */
    async function seed(admin: number, users: object[], starter?: number) {
      const id = await addHousehold()
      const ids = []
      for (const [index, more] of users.entries())
        ids.push(await addAbleUser(id, { role: 'reader', created_at: day(index + 1), ...more }))
      for (const [index, user] of ids.entries()) roles.set(user, index === admin ? 'admin' : 'manager')
      if (starter !== undefined) await started(ids[starter], id)
      return id
    }
    const off = { switched_off_at: new Date() }
    const cleared = { password_hash: null }
    await seed(1, [{}, {}, {}], 1)
    await seed(0, [{}, off, {}], 1)
    await seed(0, [cleared], 0)
    await seed(1, [{}, cleared], 1)
    await seed(0, [{}])
    // The first household, which `init` made without the event.
    await seed(1, [cleared, {}, {}])
    await seed(2, [off, cleared, {}])
    await seed(0, [cleared, off])
    // Its starter has moved away, into a household that somebody else started.
    const left = await seed(0, [{}, {}])
    const there = await seed(1, [{}, {}], 1)
    const [{ id: moved }] = await db
      .selectFrom('users')
      .select('id')
      .where('household_id', '=', there)
      .orderBy('created_at')
      .execute()
    await started(moved, left)

    await sql.raw(await readFile('db/migrations/20261230160001_access_roles_first.sql', 'utf8')).execute(db)
    const stored = await db.selectFrom('users').select(['id', 'role']).execute()
    expect(new Map(stored.map(({ id, role }) => [id, role]))).toEqual(roles)
  })
})

test('a user stored without a role only reads, and the table takes no other word', async () => {
  const user = { username: 'baru', display_name: 'Baru', household_id: household }
  const { id } = await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()
  expect(await roleOf(id)).toBe('reader')
  await expect(change(id, { role: 'owner' })).rejects.toThrow('check constraint')
})

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied, currentUser } from './check'
import { fillAdmins, setRole } from './roles'
import {
  addAbleUser,
  addAdminWhoIsAway,
  addHousehold,
  addUser,
  connectionsWait,
  newBrowser,
  signInAs,
} from './test-support'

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
  const elsewhere = await addHousehold()
  await addAdminWhoIsAway(elsewhere)
  const stranger = await addAbleUser(elsewhere, { role: 'reader' })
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

describe('a household without an admin', () => {
  const day = (days: number) => new Date(Date.UTC(2026, 0, days))
  const role = 'reader'
  let rumah: string
  let ani: string
  let bima: string
  let citra: string
  beforeEach(async () => {
    rumah = await addHousehold()
    // Not in the order of their days, which counts.
    citra = await addAbleUser(rumah, { role, created_at: day(3) })
    ani = await addAbleUser(rumah, { role, created_at: day(1) })
    bima = await addAbleUser(rumah, { role: 'manager', created_at: day(2) })
  })
  const adminsOf = async (of: string) =>
    (
      await db.selectFrom('users').select('id').where('household_id', '=', of).where('role', '=', 'admin').execute()
    ).map(({ id }) => id)
  const set = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
  const madeAdmin = (subject: string, of = rumah) => ({
    kind: 'role_set',
    actor: null,
    subject,
    detail: { household: of, role: 'admin', longest: true },
  })
  const moved = (user: string, at: Date) =>
    db.insertInto('access_events').values({ kind: 'user_moved', subject_user_id: user, at }).execute()

  test('gets the one who has been in it longest, once, and no other household changes', async () => {
    await fillAdmins()
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([ani])
    expect(await roleOf(siti)).toBe('reader')
    expect(await events()).toEqual([madeAdmin(ani)])
  })

  test('counts from the last move into it, and of equal times takes the older user, then the lower id', async () => {
    await moved(ani, day(1))
    await moved(ani, day(9))
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([bima])

    await set(bima, { role })
    await moved(bima, day(9))
    await moved(citra, day(9))
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([ani])

    await set(ani, { role })
    await db
      .updateTable('users')
      .set({ created_at: day(1) })
      .where('household_id', '=', rumah)
      .execute()
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([[ani, bima, citra].sort()[0]])
  })

  test('passes over who is switched off and who has no password, and without an able user stays as it is', async () => {
    await set(ani, { switched_off_at: new Date() })
    await set(bima, { password_hash: null })
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([citra])

    await set(citra, { role, switched_off_at: new Date() })
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([])
    expect(await events()).toEqual([madeAdmin(citra)])
  })

  describe('when the role was taken away from the one longest in it', () => {
    const roleTaken = (subject: string, more: object = {}) =>
      db
        .insertInto('access_requests')
        .values({
          kind: 'role_take',
          outcome: 'done',
          closed_at: day(20),
          subject_user_id: subject,
          household_id: rumah,
          ...more,
        })
        .execute()
    const roleSet = (subject: string, at: Date, detail: object) =>
      db
        .insertInto('access_events')
        .values({ kind: 'role_set', subject_user_id: subject, at, detail: JSON.stringify(detail) })
        .execute()

    test('the next one gets it, unless nobody else is able, and that does not put them first again', async () => {
      await roleSet(ani, day(19), { household: rumah, role: 'admin' })
      await roleTaken(ani)
      await roleSet(ani, day(21), { household: rumah, role })
      await roleSet(ani, day(21), { household, role: 'admin' })
      await roleSet(citra, day(21), { household: rumah, role: 'admin' })
      await fillAdmins()
      expect(await adminsOf(rumah)).toEqual([bima])

      for (const id of [bima, citra]) await set(id, { role, switched_off_at: new Date() })
      await fillAdmins()
      expect(await adminsOf(rumah)).toEqual([ani])

      await set(ani, { role })
      for (const id of [bima, citra]) await set(id, { switched_off_at: null })
      await fillAdmins()
      expect(await adminsOf(rumah)).toEqual([bima])
    })

    test('they get it when an admin has made them one again since', async () => {
      await roleTaken(ani)
      await roleSet(ani, day(21), { household: rumah, role: 'admin' })
      await fillAdmins()
      expect(await adminsOf(rumah)).toEqual([ani])
    })

    test('they get it when it was taken away in another household, or a request had another end or aim', async () => {
      await roleTaken(ani, { household_id: household })
      await roleTaken(ani, { outcome: 'refused' })
      await roleTaken(ani, { kind: 'user_on' })
      await fillAdmins()
      expect(await adminsOf(rumah)).toEqual([ani])
    })
  })

  test('is none while an admin is there who cannot sign in, or who has never set up and has a valid code', async () => {
    const away = await addAdminWhoIsAway(rumah)
    await fillAdmins()
    // Added by somebody, so they have never set up. The code of the admin above was never asked about.
    const code = { setup_code_hash: Buffer.from('code'), setup_code_expires_at: new Date(Date.now() + 60_000) }
    await set(away, { added_by: ani, ...code })
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([away])
    expect(await events()).toEqual([])
  })

  test.each([
    ['is switched off', { switched_off_at: new Date() }],
    ['has never set up and has a code that ran out', { setup_code_expires_at: new Date(Date.now() - 1000) }],
    ['has never set up and whose code was taken away', { setup_code_expires_at: null }],
  ])('is one whose only admin %s', async (_, values) => {
    await addUser(rumah, { added_by: ani, setup_code_expires_at: new Date(Date.now() + 60_000), ...values })
    await fillAdmins()
    expect(await roleOf(ani)).toBe('admin')
    expect(await events()).toEqual([madeAdmin(ani)])
  })

  test('two readings at the same moment make one admin and one event', async () => {
    // The events are held, so the first has not committed when the second starts.
    const calls = await db.transaction().execute(async (trx) => {
      await sql`lock table access_events in share mode`.execute(trx)
      const first = fillAdmins()
      await connectionsWait(1)
      const both = Promise.all([first, fillAdmins()])
      await connectionsWait(2)
      return { both }
    })
    await calls.both
    expect(await adminsOf(rumah)).toEqual([ani])
    expect(await events()).toEqual([madeAdmin(ani)])
  })

  test.each([
    ['is switched off', async () => ({ switched_off_at: new Date() })],
    ['moves away', async () => ({ household_id: household })],
  ])('when the one it would get %s at that moment, the next reading takes the next one', async (_, values) => {
    let filling
    await db.transaction().execute(async (trx) => {
      await trx
        .updateTable('users')
        .set(await values())
        .where('id', '=', ani)
        .execute()
      filling = fillAdmins()
      await connectionsWait(1)
    })
    await filling
    expect(await events()).toEqual([])
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([bima])
    expect(await roleOf(ani)).toBe('reader')
  })

  test('gets nobody else when somebody is made its admin at that moment', async () => {
    let filling
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('households').select('id').where('id', '=', rumah).forNoKeyUpdate().execute()
      await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', bima).execute()
      filling = fillAdmins()
      await connectionsWait(1)
    })
    await filling
    expect(await adminsOf(rumah)).toEqual([bima])
    expect(await events()).toEqual([])
  })

  test('is not one while its admin is only just leaving it', async () => {
    const leaving = await addAbleUser(rumah)
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ household_id: household }).where('id', '=', leaving).execute()
      await fillAdmins()
    })
    expect(await adminsOf(rumah)).toEqual([])
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([ani])
  })

  test('a failure is logged and stops neither another household nor the signed-in user', async () => {
    const other = await addHousehold()
    const dewi = await addAbleUser(other, { role })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const block = sql.raw(`alter table users add constraint test_fails check (id <> '${ani}' or role <> 'admin')`)
    await block.execute(db)
    try {
      expect(await currentUser()).toMatchObject({ id: budi })
      expect([await adminsOf(rumah), await adminsOf(other)]).toEqual([[], [dewi]])
      expect(log.mock.calls.flat().join(' ')).toContain(rumah)
      await sql`alter table access_events rename to test_events`.execute(db)
      try {
        expect(await currentUser()).toMatchObject({ id: budi })
      } finally {
        await sql`alter table test_events rename to access_events`.execute(db)
      }
      expect(log.mock.calls.flat().join(' ')).toContain('looking for households without an admin')
    } finally {
      await sql`alter table users drop constraint test_fails`.execute(db)
      log.mockRestore()
    }
    await fillAdmins()
    expect(await adminsOf(rumah)).toEqual([ani])
  })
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

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, expect, test } from 'vitest'
import { addAbleUser, addHousehold } from './test-support'

let household: string

beforeEach(async () => {
  await resetDatabase()
  household = await addHousehold()
})

const roleOf = async (id: string) =>
  (await db.selectFrom('users').select('role').where('id', '=', id).executeTakeFirstOrThrow()).role
const change = (id: string, values: { role?: string; switched_off_at?: Date }) =>
  db.updateTable('users').set(values).where('id', '=', id).execute()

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

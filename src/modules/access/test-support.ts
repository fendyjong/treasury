// Only for tests. A test file stands this module in for Next.js:
//   vi.mock('next/headers', () => import('@/modules/access/test-support'))
//   vi.mock('next/navigation', () => import('@/modules/access/test-support'))
// and empties the browser with `newBrowser()` before each test. It must import nothing that imports next/headers.
import { db } from '@/db/client'
import type { AccessGrants, Users } from '@/db/types'
import { sql, type Insertable } from 'kysely'
import { createHash, randomBytes } from 'node:crypto'
import { expect, vi } from 'vitest'

type Cookie = { name: string; value: string; options?: object }

const jar = new Map<string, Cookie>()
let sent = new Headers()

/** What the browser holds. */
export const cookieOf = (name: string) => jar.get(name)
export const setCookie = (name: string, value: string) => jar.set(name, { name, value })
/** What the next requests send. */
export const setHeaders = (headers: Record<string, string>) => (sent = new Headers(headers))

export function newBrowser() {
  jar.clear()
  sent = new Headers()
}

export const headers = async () => sent
export const cookies = async () => ({
  get: cookieOf,
  set: (name: string, value: string, options: object) => jar.set(name, { name, value, options }),
  delete: (name: string) => jar.delete(name),
})

export function redirect(to: string): never {
  throw new Error(`redirect to ${to}`)
}

/** For a component that moves to another page. Nothing here calls it: a click is tested in a browser. */
export const useRouter = () => ({ push() {} })

export async function addHousehold(parent_id: string | null = null) {
  const household = { name: 'Rumah Contoh', country: 'ID', parent_id }
  return (await db.insertInto('households').values(household).returning('id').executeTakeFirstOrThrow()).id
}

/** An admin, unless `more` has another role. */
export async function addUser(household_id: string, more: Partial<Insertable<Users>> = {}) {
  const username = `user-${randomBytes(4).toString('hex')}`
  const user = { username, display_name: username, household_id, role: 'admin', ...more }
  return (await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()).id
}

/** A user who has finished the setup, so they count as able to approve. */
export const addAbleUser = (household_id: string, more: Partial<Insertable<Users>> = {}) =>
  addUser(household_id, { password_hash: 'set', ...more })

/**
 * An admin who cannot sign in at the moment. While one is there, nobody becomes admin of the household by themselves, and
 * without another every step in it goes by approval. They are never asked.
 */
export const addAdminWhoIsAway = (household_id: string) => addUser(household_id)

/** From now on every step in the households that exist goes by approval. */
export async function withoutAbleAdmin() {
  await db.updateTable('users').set({ role: 'manager' }).execute()
  for (const { id } of await db.selectFrom('households').select('id').execute()) await addAdminWhoIsAway(id)
}

/** Makes every open request so many days older. */
export const passDays = (days: number) =>
  db
    .updateTable('access_requests')
    .set({ created_at: sql`created_at - ${days} * interval '1 day'` })
    .where('closed_at', 'is', null)
    .execute()

/** As if so many days had passed for every reset: unlike `passDays` it also moves closed requests, answers and resets. */
export async function ageResets(days: number) {
  const back = (column: string) => sql`${sql.ref(column)} - ${days} * interval '1 day'`
  await sql`update access_requests set created_at = ${back('created_at')}, closed_at = ${back('closed_at')}`.execute(db)
  await sql`update access_request_people set answered_at = ${back('answered_at')}`.execute(db)
  await sql`update access_resets set usable_from = ${back('usable_from')}, ended_at = ${back('ended_at')}`.execute(db)
}

/** Waits until that many other connections wait for a lock. */
export const connectionsWait = (count: number) =>
  vi.waitFor(async () => {
    const { rows } = await sql`select from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`.execute(db)
    expect(rows).toHaveLength(count)
  })

export async function addTaxpayerOf(keeper_user_id: string, household_id: string, name = 'Contoh') {
  const taxpayer = { keeper_user_id, household_id, name, kind: 'person' }
  return (await db.insertInto('taxpayers').values(taxpayer).returning('id').executeTakeFirstOrThrow()).id
}

type NewGrant = Omit<Insertable<AccessGrants>, 'record_label'>

/** Stores a grant as it is, without asking who may give it. */
export async function addGrant(grant: NewGrant, actions: string[]) {
  const record_label = grant.record_id && 'Kas Contoh'
  const { id: grant_id } = await db
    .insertInto('access_grants')
    .values({ ...grant, record_label })
    .returning('id')
    .executeTakeFirstOrThrow()
  await db
    .insertInto('access_grant_actions')
    .values(actions.map((action) => ({ grant_id, action })))
    .execute()
  return grant_id
}

/** Puts a session of the user into the browser. */
export async function signInAs(user_id: string) {
  const token = randomBytes(32).toString('base64url')
  const token_hash = createHash('sha256').update(token).digest()
  await db.insertInto('sessions').values({ user_id, token_hash }).execute()
  setCookie('session', token)
}

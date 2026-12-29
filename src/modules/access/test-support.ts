// Only for tests. A test file stands this module in for Next.js:
//   vi.mock('next/headers', () => import('@/modules/access/test-support'))
//   vi.mock('next/navigation', () => import('@/modules/access/test-support'))
// and empties the browser with `newBrowser()` before each test. It must import nothing that imports next/headers.
import { db } from '@/db/client'
import type { AccessGrants, Users } from '@/db/types'
import type { Insertable } from 'kysely'
import { createHash, randomBytes } from 'node:crypto'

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

export async function addHousehold(parent_id: string | null = null) {
  const household = { name: 'Rumah Contoh', country: 'ID', parent_id }
  return (await db.insertInto('households').values(household).returning('id').executeTakeFirstOrThrow()).id
}

export async function addUser(household_id: string, more: Partial<Insertable<Users>> = {}) {
  const username = `user-${randomBytes(4).toString('hex')}`
  const user = { username, display_name: username, household_id, ...more }
  return (await db.insertInto('users').values(user).returning('id').executeTakeFirstOrThrow()).id
}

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

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { beforeEach, expect, test, vi } from 'vitest'
import { createSession, currentUser, endSession, setSignedInCookies } from './session'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'

vi.mock('next/headers', () => import('./test-support'))

let household: string
let user: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  user = await addUser(household, { username: 'budi', display_name: 'Budi Contoh', role: 'manager', locale: 'en' })
})

const sessions = () => db.selectFrom('sessions').selectAll().execute()
const lastUsed = (ago: string) =>
  db
    .updateTable('sessions')
    .set({ last_used_at: sql`now() - ${ago}::interval` })
    .execute()

test('finds the user by the cookie, whose token is stored only as its hash', async () => {
  const token = await createSession(db, user)
  await setSignedInCookies(token, 'en')

  expect(await currentUser()).toEqual({
    id: user,
    username: 'budi',
    displayName: 'Budi Contoh',
    householdId: household,
    role: 'manager',
    serverAdmin: false,
    locale: 'en',
  })
  const [session] = await sessions()
  expect(session.token_hash).toHaveLength(32)
  expect(JSON.stringify(session)).not.toContain(token)
  expect(cookieOf('locale')?.value).toBe('en')
})

test.each([
  ['https', true],
  ['http', false],
])('over %s the cookie is Secure: %s', async (protocol, secure) => {
  setHeaders({ 'x-forwarded-proto': protocol })
  await setSignedInCookies('token', 'id')
  expect(cookieOf('session')?.options).toEqual({
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 34_560_000,
    secure,
  })
})

test('no cookie and an unknown token give nobody', async () => {
  expect(await currentUser()).toBeNull()
  setCookie('session', 'unknown')
  expect(await currentUser()).toBeNull()
})

test('a session unused for more than 30 days is refused and deleted', async () => {
  await signInAs(user)
  await lastUsed('29 days 23 hours')
  expect(await currentUser()).not.toBeNull()
  await lastUsed('30 days 1 minute')
  expect(await currentUser()).toBeNull()
  expect(await sessions()).toEqual([])
})

test('a session used more than an hour ago counts from now, and one used since is left alone', async () => {
  await signInAs(user)
  const age = async () => Date.now() - (await sessions())[0].last_used_at.getTime()
  await lastUsed('50 minutes')
  await currentUser()
  expect(await age()).toBeGreaterThan(49 * 60_000)
  await lastUsed('61 minutes')
  await currentUser()
  expect(await age()).toBeLessThan(5 * 60_000)
})

test("a switched-off user's session is refused and deleted", async () => {
  await signInAs(user)
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  expect(await currentUser()).toBeNull()
  expect(await sessions()).toEqual([])
})

test('ending a session deletes it and its cookie, and leaves the other devices', async () => {
  await signInAs(user)
  const [other] = await sessions()
  await signInAs(user)
  await endSession()
  expect(cookieOf('session')).toBeUndefined()
  expect((await sessions()).map(({ id }) => id)).toEqual([other.id])
})

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { changeAuthenticator, changePassword } from './account'
import { hashPassword, isPassword } from './password'
import { seal, unseal } from './secret-box'
import { currentUser } from './session'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

const password = 'one long example'
const chosen = 'another long example'
const key = newKey()
// Cheap, because these tests check the password many times.
const password_hash = await hashPassword(password, { log: 10, r: 8, p: 1 })

let budi: string
let siti: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  const household = await addHousehold()
  budi = await addUser(household, { username: 'budi', password_hash, totp_secret: seal(key) })
  siti = await addUser(household, { username: 'siti', password_hash, totp_secret: seal(key) })
  await signInAs(siti)
  await signInAs(budi)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const refused = (error: string) => ({ ok: false, error })
const present = () => ({ currentPassword: password, currentCode: codeAt(key, stepAt()) })
const toPassword = (more: Record<string, string> = {}) =>
  changePassword(null, formOf({ ...present(), password: chosen, repeatPassword: chosen, ...more }))
const own = newKey()
const toAuthenticator = (more: Record<string, string> = {}) =>
  changeAuthenticator(null, formOf({ ...present(), key: toBase32(own), code: codeAt(own, stepAt()), ...more }))

const row = () => db.selectFrom('users').selectAll().where('id', '=', budi).executeTakeFirstOrThrow()
const attempts = () => db.selectFrom('sign_in_attempts').select(['user_id', 'address', 'attempts']).execute()
const events = async () =>
  (await db.selectFrom('access_events').selectAll().orderBy('id').execute()).map((event) => [
    event.kind,
    event.actor_user_id,
    event.subject_user_id,
    event.detail,
  ])

/** Another device of the same user, and what the present one holds. */
async function secondDevice() {
  const mine = cookieOf('session')!.value
  await signInAs(budi)
  const other = cookieOf('session')!.value
  setCookie('session', mine)
  return other
}

test('a new password is stored, this device stays signed in and the others do not', async () => {
  const other = await secondDevice()
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: '10.0.0.2', attempts: 2 }).execute()
  const before = await row()
  expect(await toPassword()).toEqual({ ok: true })
  const after = await row()
  expect(await isPassword(chosen, after.password_hash!)).toBe(true)
  expect(after.totp_secret).toEqual(before.totp_secret)

  expect(await currentUser()).toMatchObject({ id: budi })
  const sessions = await db.selectFrom('sessions').select('user_id').execute()
  expect(sessions.map(({ user_id }) => user_id).sort()).toEqual([budi, siti].sort())
  setCookie('session', other)
  expect(await currentUser()).toBeNull()
  // Only the attempts at this address are forgotten.
  expect(await attempts()).toEqual([{ user_id: budi, address: '10.0.0.2', attempts: 2 }])
  expect(await events()).toEqual([['password_changed', budi, budi, null]])
})

test('a new authenticator is stored with the step of its code, and the password stays', async () => {
  const other = await secondDevice()
  const step = stepAt()
  expect(await toAuthenticator({ code: codeAt(own, step) })).toEqual({ ok: true })
  const after = await row()
  expect(unseal(after.totp_secret!)).toEqual(own)
  expect(after).toMatchObject({ totp_last_step: String(step), password_hash })
  expect(await currentUser()).toMatchObject({ id: budi })
  setCookie('session', other)
  expect(await currentUser()).toBeNull()
  expect(await events()).toEqual([['authenticator_changed', budi, budi, null]])
})

test('the key that is stored already is refused, and nothing changes', async () => {
  expect(await toAuthenticator()).toEqual({ ok: true })
  const other = await secondDevice()
  const before = await row()
  // The code of the next step: that of the present one is used up.
  const code = codeAt(own, stepAt() + 1)
  expect(await toAuthenticator({ currentCode: code, code })).toEqual(refused('codeWrong'))
  expect(await row()).toEqual(before)
  expect(await attempts()).toEqual([{ user_id: budi, address: '10.0.0.1', attempts: 1 }])
  setCookie('session', other)
  expect(await currentUser()).toMatchObject({ id: budi })
  expect(await events()).toEqual([['authenticator_changed', budi, budi, null]])
})

test('the stored key as the fifth attempt starts the lock, and that is logged', async () => {
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: '10.0.0.1', attempts: 4 }).execute()
  expect(await toAuthenticator({ key: toBase32(key), code: codeAt(key, stepAt()) })).toEqual(refused('codeWrong'))
  expect(await events()).toEqual([['sign_in_locked', budi, budi, null]])
})

test.each([
  ['password', toPassword],
  ['authenticator', toAuthenticator],
])('a wrong password, a wrong code and a used code do not change the %s', async (_, change) => {
  const before = await row()
  expect(await change({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await change({ currentCode: 'abcdef' })).toEqual(refused('wrong'))
  expect(await row()).toEqual(before)
  expect(await attempts()).toEqual([{ user_id: budi, address: '10.0.0.1', attempts: 2 }])
  await db
    .updateTable('users')
    .set({ totp_last_step: stepAt() + 1 })
    .where('id', '=', budi)
    .execute()
  expect(await change()).toEqual(refused('wrong'))
  expect(await events()).toEqual(Array(3).fill(['sign_in_failed', budi, budi, null]))
})

test('a mistake in the new values counts as no attempt and leaves the code usable', async () => {
  for (const [more, error] of [
    [{ password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
    [{ repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ] as const)
    expect(await toPassword(more)).toEqual(refused(error))
  expect(await toAuthenticator({ code: 'abcdef' })).toEqual(refused('codeWrong'))
  expect(await toAuthenticator({ key: 'A' })).toEqual(refused('codeWrong'))
  expect(await attempts()).toEqual([])
  expect(await events()).toEqual([])
  expect(await toPassword()).toEqual({ ok: true })
})

test('the fifth wrong attempt locks both forms, and is logged', async () => {
  for (let i = 0; i < 4; i++) expect(await toPassword({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await toAuthenticator({ currentPassword: 'wrong' })).toEqual(refused('wrong'))
  expect(await toPassword()).toEqual(refused('locked'))
  expect(await toAuthenticator()).toEqual(refused('locked'))
  expect((await events()).map(([kind]) => kind)).toEqual([...Array(4).fill('sign_in_failed'), 'sign_in_locked'])
  expect((await row()).password_hash).toBe(password_hash)
})

test('one code changes one thing, also when both forms are sent at once', async () => {
  const both = await Promise.all([toPassword(), toAuthenticator()])
  expect(both.filter((answer) => answer?.ok)).toHaveLength(1)
})

test('nobody signed in is sent to the sign-in page', async () => {
  newBrowser()
  for (const change of [toPassword, toAuthenticator]) await expect(change()).rejects.toThrow('redirect to /sign-in')
})

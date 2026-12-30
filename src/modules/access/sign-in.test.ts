import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { hashPassword, isPassword } from './password'
import { seal } from './secret-box'
import { currentUser } from './session'
import { hashSetupCode, newSetupCode } from './setup-code'
import { finishSetup, signIn, signOut, startSetup } from './sign-in'
import { addHousehold, addUser, cookieOf, newBrowser, setCookie, setHeaders, signInAs } from './test-support'
import { codeAt, fromBase32, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('./password', { spy: true })

const password = 'one long example'
const key = newKey()
// Cheap, because these tests check the password many times.
const password_hash = await hashPassword(password, { log: 10, r: 8, p: 1 })

let user: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  setHeaders({ 'x-forwarded-for': '10.0.0.9, 10.0.0.1' })
  const totp_secret = seal(key)
  user = await addUser(await addHousehold(), { username: 'budi', password_hash, totp_secret, locale: 'en' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const formOf = (fields: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return form
}
const code = () => codeAt(key, stepAt())
/** No code that is accepted now, whatever the time is. */
const wrongCode = () => {
  const near = [-2, -1, 0, 1, 2].map((away) => codeAt(key, stepAt() + away))
  return ['000000', '000001', '000002', '000003', '000004', '000005'].find((other) => !near.includes(other))!
}
const attempt = (more: Record<string, string> = {}) =>
  signIn(null, formOf({ username: 'budi', password, code: code(), ...more }))
const answer = (error: string, username = 'budi') => ({ ok: false, error, username })

const events = async () => {
  const rows = await db.selectFrom('access_events').selectAll().orderBy('id').execute()
  return rows.map(({ kind, actor_user_id, subject_user_id, detail }) => [kind, actor_user_id, subject_user_id, detail])
}
const row = () => db.selectFrom('users').selectAll().where('id', '=', user).executeTakeFirstOrThrow()

test('signs in, remembers the language and writes the event', async () => {
  await expect(attempt({ username: ' Budi ' })).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ id: user })
  expect(cookieOf('locale')?.value).toBe('en')
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([['sign_in', user, null, null]])
})

test('every refusal gives the same answer', async () => {
  const known = answer('failed')
  expect(await attempt({ password: 'another example' })).toEqual(known)
  expect(await attempt({ code: wrongCode() })).toEqual(known)
  expect(await attempt({ username: 'nobody' })).toEqual(answer('failed', 'nobody'))
  expect(await attempt({ username: 'no user\0' })).toEqual(answer('failed', 'no user\0'))
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  expect(await attempt()).toEqual(known)
  await db.updateTable('users').set({ switched_off_at: null, password_hash: null }).execute()
  expect(await attempt()).toEqual(known)

  expect(cookieOf('session')).toBeUndefined()
  // Nothing is written for a name that no user has.
  expect(await events()).toEqual(Array(4).fill(['sign_in_failed', null, user, null]))
})

test.each([
  ['switched off', { switched_off_at: new Date() }],
  ['not set up', { password_hash: null, totp_secret: null }],
])('a user who is %s is refused as slowly as any other', async (_, more) => {
  await db.updateTable('users').set(more).execute()
  vi.mocked(hashPassword).mockClear()
  vi.mocked(isPassword).mockClear()
  expect(await attempt()).toEqual(answer('failed'))
  expect(vi.mocked(hashPassword).mock.calls).toEqual([[password]])
  expect(isPassword).not.toHaveBeenCalled()
})

test('a reset while the password is checked leaves no session', async () => {
  vi.mocked(isPassword).mockImplementationOnce(async () => {
    await db.updateTable('users').set({ password_hash: null, totp_secret: null }).execute()
    return true
  })
  expect(await attempt()).toEqual(answer('failed'))
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
})

test.each([
  ['password', () => ({ password_hash: 'another' })],
  ['authenticator', () => ({ totp_secret: seal(newKey()) })],
])('a new %s while the password is checked leaves no session', async (_, changes) => {
  vi.mocked(isPassword).mockImplementationOnce(async () => {
    await db.updateTable('users').set(changes()).execute()
    return true
  })
  expect(await attempt()).toEqual(answer('failed'))
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
})

test('being switched off while the password is checked leaves no session', async () => {
  vi.mocked(isPassword).mockImplementationOnce(async () => {
    await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
    return true
  })
  expect(await attempt()).toEqual(answer('failed'))
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
})

test('a code works once, also when it is sent twice at the same time', async () => {
  const same = code()
  const both = await Promise.allSettled([attempt({ code: same }), attempt({ code: same })])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(await attempt({ code: same })).toEqual(answer('failed'))
  expect(await db.selectFrom('sessions').selectAll().execute()).toHaveLength(1)
})

test('the fifth failure locks the user at that address for 15 minutes, and nowhere else', async () => {
  for (let i = 0; i < 5; i++) expect(await attempt({ password: 'wrong' })).toEqual(answer('failed'))
  expect(await attempt()).toEqual(answer('locked'))
  expect((await events()).map(([kind]) => kind)).toEqual([...Array(4).fill('sign_in_failed'), 'sign_in_locked'])

  setHeaders({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2' })
  await expect(attempt()).rejects.toThrow('redirect to /')

  setHeaders({ 'x-forwarded-for': '10.0.0.1' })
  await db.updateTable('users').set({ totp_last_step: null }).execute()
  const passed = (minutes: number) =>
    sql`update sign_in_attempts set locked_until = locked_until - ${minutes} * interval '1 minute'`.execute(db)
  await passed(14)
  expect(await attempt()).toEqual(answer('locked'))
  await passed(1)
  expect(await attempt({ password: 'wrong' })).toEqual(answer('failed'))
  await expect(attempt()).rejects.toThrow('redirect to /')
})

test('the fifth attempt may itself succeed', async () => {
  for (let i = 0; i < 4; i++) await attempt({ password: 'wrong' })
  await expect(attempt()).rejects.toThrow('redirect to /')
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
})

test('of ten attempts at once from one address five are checked', async () => {
  const answers = await Promise.all(Array.from({ length: 10 }, () => attempt({ password: 'wrong' })))
  expect(answers.map((given) => given?.error).sort()).toEqual([...Array(5).fill('failed'), ...Array(5).fill('locked')])
})

test('without the address header the address is `unknown`', async () => {
  setHeaders({})
  await attempt({ password: 'wrong' })
  const [{ address }] = await db.selectFrom('sign_in_attempts').selectAll().execute()
  expect(address).toBe('unknown')
})

test('signing out ends the session and writes the event', async () => {
  await signInAs(user)
  await expect(signOut()).rejects.toThrow('redirect to /sign-in')
  expect(cookieOf('session')).toBeUndefined()
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([['sign_out', user, null, null]])
  await expect(signOut()).rejects.toThrow('redirect to /sign-in')
})

async function giveSetupCode(expires = new Date(Date.now() + 60_000)) {
  const setupCode = newSetupCode()
  const setup = { setup_code_hash: hashSetupCode(setupCode), setup_code_expires_at: expires }
  await db
    .updateTable('users')
    .set({ ...setup, password_hash: null, totp_secret: null })
    .execute()
  return setupCode
}

const start = (setupCode: string, username = 'budi') => startSetup(null, formOf({ username, setupCode }))
const chosen = 'another long example'
const finish = (setupCode: string, more: Record<string, string> = {}) => {
  const own = newKey()
  const fields = { password: chosen, repeatPassword: chosen, key: toBase32(own), code: codeAt(own, stepAt()) }
  return finishSetup(null, formOf({ username: 'budi', setupCode, ...fields, ...more }))
}

test('the setup shows a new key, stores nothing before the last step, and signs in', async () => {
  const setupCode = await giveSetupCode()
  const before = await row()
  const other = await addUser(await addHousehold())
  await signInAs(other)
  await signInAs(user)
  setCookie('locale', 'zh')

  const started = await start(` ${setupCode.toLowerCase()} `, ' BUDI ')
  if (!started?.ok) throw new Error('the setup did not start')
  expect(started.username).toBe('budi')
  expect(started.qr).toMatch(/^data:image\/png;base64,/)
  const own = fromBase32(started.key)!
  expect(own).toHaveLength(20)
  expect(await row()).toEqual(before)

  const step = stepAt()
  await expect(finish(setupCode, { key: started.key, code: codeAt(own, step) })).rejects.toThrow('redirect to /')
  const after = await row()
  expect(after).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, locale: 'zh' })
  expect(after.password_hash).toMatch(/^scrypt\$17\$8\$1\$/)
  expect(after.totp_secret!.includes(own)).toBe(false)
  expect(after.totp_last_step).toBe(String(step))

  expect(await currentUser()).toMatchObject({ id: user, locale: 'zh' })
  expect(cookieOf('locale')?.value).toBe('zh')
  const sessions = await db.selectFrom('sessions').select('user_id').execute()
  expect(sessions.map(({ user_id }) => user_id).sort()).toEqual([user, other].sort())
  expect(await events()).toEqual([['setup_done', user, null, null]])

  const again = { username: 'budi', password: chosen }
  expect(await signIn(null, formOf({ ...again, code: codeAt(own, step) }))).toEqual(answer('failed'))
  await expect(signIn(null, formOf({ ...again, code: codeAt(own, step + 1) }))).rejects.toThrow('redirect to /')
})

test('without a chosen language the setup keeps the one of the user', async () => {
  setCookie('locale', 'fr')
  await expect(finish(await giveSetupCode())).rejects.toThrow('redirect to /')
  expect((await row()).locale).toBe('en')
})

test('a wrong, expired or used code and a switched-off user are refused at both steps', async () => {
  const refused = async (setupCode: string) => {
    expect(await start(setupCode)).toEqual({ ok: false, error: 'invalid', username: 'budi' })
    expect(await finish(setupCode)).toEqual({ ok: false, error: 'invalid' })
  }
  await refused(newSetupCode())
  await refused(await giveSetupCode(new Date(Date.now() - 1000)))

  const setupCode = await giveSetupCode()
  expect(await start(setupCode, 'nobody')).toMatchObject({ error: 'invalid' })
  await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
  await refused(setupCode)
  await db.updateTable('users').set({ switched_off_at: null }).execute()
  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
  await refused(setupCode)
})

test('a setup code sent twice at once finishes one setup', async () => {
  const setupCode = await giveSetupCode()
  const both = await Promise.allSettled([finish(setupCode), finish(setupCode)])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'fulfilled')).toMatchObject({ value: { ok: false, error: 'invalid' } })
  expect(await events()).toEqual([['setup_done', user, null, null]])
})

test('being switched off while the password is hashed leaves no session and no password', async () => {
  const setupCode = await giveSetupCode()
  vi.mocked(hashPassword).mockImplementationOnce(async () => {
    await db.updateTable('users').set({ switched_off_at: new Date() }).execute()
    return password_hash
  })
  expect(await finish(setupCode)).toEqual({ ok: false, error: 'invalid' })
  expect((await row()).password_hash).toBeNull()
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
})

test('two entries that are one password in another spelling finish the setup', async () => {
  const setupCode = await giveSetupCode()
  const typed = { password: 'caf\u00e9 long example', repeatPassword: 'cafe\u0301 long example' }
  await expect(finish(setupCode, typed)).rejects.toThrow('redirect to /')
})

test('from the first setup on, nobody is named as the one who added the user', async () => {
  const setupCode = await giveSetupCode()
  await db
    .updateTable('users')
    .set({ added_by: await addUser(await addHousehold()) })
    .where('id', '=', user)
    .execute()
  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
  expect((await row()).added_by).toBeNull()
})

test("the setup forgets old attempts at every address and ends every reset of the user, and nobody else's", async () => {
  const setupCode = await giveSetupCode()
  const other = await addUser(await addHousehold())
  const resetOf = async (subject_user_id: string, outcome: string | null) => {
    const closed_at = outcome && new Date()
    const { id } = await db
      .insertInto('access_requests')
      .values({ kind: 'sign_in_reset', subject_user_id, outcome, closed_at })
      .returning('id')
      .executeTakeFirstOrThrow()
    const hashes = { token_hash: randomBytes(32), code_hash: randomBytes(32) }
    await db
      .insertInto('access_resets')
      .values({ request_id: id, ...hashes })
      .execute()
    return id
  }
  const open = await resetOf(user, null)
  const approved = await resetOf(user, 'done')
  const theirs = await resetOf(other, null)
  for (const address of ['10.0.0.1', '10.0.0.2'])
    await db.insertInto('sign_in_attempts').values({ user_id: user, address, attempts: 3 }).execute()

  await expect(finish(setupCode)).rejects.toThrow('redirect to /')
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  const ended = await db.selectFrom('access_resets').select('request_id').where('ended_at', 'is not', null).execute()
  expect(ended.map(({ request_id }) => request_id).sort()).toEqual([open, approved].sort())
  const stillOpen = await db.selectFrom('access_requests').select('id').where('closed_at', 'is', null).execute()
  expect(stillOpen).toEqual([{ id: theirs }])
})

test.each([
  ['a short password', { password: 'elevenchars', repeatPassword: 'elevenchars' }, 'passwordLength'],
  ['two different passwords', { repeatPassword: 'yet another example' }, 'passwordMismatch'],
  ['a wrong code', { code: 'abcdef' }, 'codeWrong'],
  ['a malformed key', { key: 'A' }, 'codeWrong'],
])('the setup refuses %s and stores nothing', async (_, more, error) => {
  const setupCode = await giveSetupCode()
  const before = await row()
  expect(await finish(setupCode, more)).toEqual({ ok: false, error })
  expect(await row()).toEqual(before)
  expect(await events()).toEqual([])
})

test('the code that `init` of the command on the server prints finishes the setup', async () => {
  await resetDatabase()
  const args = ['--household', 'Rumah Contoh', '--country', 'AU', '--username', 'siti', '--display-name', 'Siti Contoh']
  const { stdout } = spawnSync('node', ['scripts/admin.ts', 'init', ...args], { encoding: 'utf8' })
  const [setupCode] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  await expect(finish(setupCode, { username: 'siti' })).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ username: 'siti', displayName: 'Siti Contoh' })
})

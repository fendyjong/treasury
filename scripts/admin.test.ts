import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { removeAdmin, switchOnAgain } from '@/modules/access/server'
import { hashSetupCode } from '@/modules/access/setup-code'
import { addAbleUser, addHousehold, addTaxpayerOf, addUser, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { text } from 'node:stream/consumers'
import { beforeEach, expect, test, vi } from 'vitest'

vi.mock('next/headers', () => import('@/modules/access/test-support'))

beforeEach(resetDatabase)

async function admin(...args: string[]) {
  const child = spawn('node', ['scripts/admin.ts', ...args])
  const status = new Promise((resolve) => child.on('close', resolve))
  const [stdout, stderr] = await Promise.all([text(child.stdout), text(child.stderr)])
  return { status: await status, stdout, stderr }
}

const options = { household: 'Rumah Contoh', country: 'ID', username: 'Budi', 'display-name': ' Budi Contoh ' }
const init = (more: Partial<typeof options> = {}) =>
  admin('init', ...Object.entries({ ...options, ...more }).flatMap(([name, value]) => [`--${name}`, value]))

const users = () => db.selectFrom('users').selectAll().execute()
const events = () =>
  db.selectFrom('access_events').select(['kind', 'actor_user_id', 'subject_user_id', 'detail']).execute()

test('init creates the first household and its user, prints a setup code, and works once', async () => {
  const { status, stdout } = await init()
  expect(status).toBe(0)

  const [household] = await db.selectFrom('households').selectAll().execute()
  expect(household).toMatchObject({ name: 'Rumah Contoh', country: 'ID', parent_id: null })
  const [user] = await users()
  expect(user).toMatchObject({
    username: 'budi',
    display_name: 'Budi Contoh',
    household_id: household.id,
    role: 'admin',
    server_admin: true,
  })
  expect(user.password_hash).toBeNull()

  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  expect(user.setup_code_hash).toEqual(hashSetupCode(code))
  expect((user.setup_code_expires_at!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 1)
  expect(await events()).toEqual([
    { kind: 'admin_init', actor_user_id: null, subject_user_id: user.id, detail: { household: household.id } },
  ])

  const second = await init({ username: 'siti' })
  expect(second).toMatchObject({ status: 1, stdout: '' })
  expect(second.stderr).toContain('there is a user already')
  expect(await users()).toHaveLength(1)
})

test('two runs of init at once create one user', async () => {
  const runs = await Promise.all([init(), init({ username: 'siti' })])
  expect(runs.map(({ status }) => status).sort()).toEqual([0, 1])
  expect(await users()).toHaveLength(1)
  expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(1)
})

test('init waits for whoever is writing users', async () => {
  const run = await db.transaction().execute(async (trx) => {
    await sql`lock table users in row share mode`.execute(trx)
    const waiting = init()
    const isWaiting = async () => {
      const { rows } = await sql`select from pg_locks where relation = 'users'::regclass and not granted
        and database = (select oid from pg_database where datname = current_database())`.execute(db)
      expect(rows).toHaveLength(1)
    }
    await vi.waitFor(isWaiting, { timeout: 30_000, interval: 50 })
    expect(await users()).toEqual([])
    return { waiting }
  })
  expect((await run.waiting).status).toBe(0)
  expect(await users()).toHaveLength(1)
})

test.each([
  ['an empty name', { household: '' }, 'missing or empty'],
  ['a name of spaces', { household: '  ' }, '1 to 100 characters'],
  ['a long display name', { 'display-name': 'x'.repeat(101) }, '1 to 100 characters'],
  ['another country', { country: 'XX' }, 'one of ID, AU'],
  ['a broken user name', { username: 'a b c' }, '3 to 32'],
])('init refuses %s', async (_, more, reason) => {
  const { status, stderr } = await init(more)
  expect(status).toBe(1)
  expect(stderr).toContain(reason)
  expect(await db.selectFrom('households').selectAll().execute()).toEqual([])
})

test.each([
  ['a missing option', ['init', '--household', 'Contoh'], 'missing'],
  ['an unknown command', ['delete', '--username', 'budi'], 'usage:'],
  ['no command', [], 'usage:'],
  ['server-admin without a user', ['server-admin', '--off'], 'missing'],
  ['an unknown option', ['reset', '--user', 'budi'], '--user'],
  ['--off for init', ['init', '--off'], '--off belongs to server-admin'],
  ['--off for reset', ['reset', '--username', 'budi', '--off'], '--off belongs to server-admin'],
])('refuses %s', async (_, args, reason) => {
  const { status, stderr } = await admin(...args)
  expect(status).toBe(1)
  expect(stderr).toContain(reason)
})

test('reset gives a user a new setup code at once and ends every session, whoever could approve a reset', async () => {
  const household = await addHousehold()
  const id = await addUser(household, {
    username: 'budi',
    password_hash: 'set',
    totp_secret: Buffer.from('x'),
    totp_last_step: 1,
  })
  await addAbleUser(household)
  await addAbleUser(await addHousehold(household))
  await signInAs(id)
  await db.insertInto('sign_in_attempts').values({ user_id: id, address: 'unknown', attempts: 5 }).execute()

  const { status, stdout } = await admin('reset', '--username', 'budi')
  expect(status).toBe(0)
  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  const user = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  expect(user).toMatchObject({ password_hash: null, totp_secret: null, totp_last_step: null })
  expect(user.setup_code_hash).toEqual(hashSetupCode(code))
  expect((user.setup_code_expires_at!.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 1)
  expect(await db.selectFrom('sessions').selectAll().execute()).toEqual([])
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await events()).toEqual([{ kind: 'admin_reset', actor_user_id: null, subject_user_id: id, detail: null }])
})

test('reset refuses an unknown user and one who is switched off', async () => {
  await addUser(await addHousehold(), { username: 'siti', password_hash: 'set', switched_off_at: new Date() })
  const before = await users()
  for (const [username, reason] of [
    ['nobody', 'no such user'],
    ['siti', 'switched off'],
  ]) {
    const { status, stdout, stderr } = await admin('reset', '--username', username)
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' })
    expect(stderr).toContain(reason)
  }
  expect(await users()).toEqual(before)
  expect(await events()).toEqual([])
})

test('reset gives a code to somebody without a password whom a server admin switched off and on again', async () => {
  const household = await addHousehold()
  const id = await addUser(household, { username: 'budi' })
  await addTaxpayerOf(id, household)
  await signInAs(await addAbleUser(await addHousehold(), { server_admin: true }))
  await removeAdmin(id, 'off')
  expect(await admin('reset', '--username', 'budi')).toMatchObject({ status: 1 })
  await switchOnAgain(id)
  const { status, stdout } = await admin('reset', '--username', 'budi')
  expect(status).toBe(0)
  const [code] = stdout.match(/\w{4}-\w{4}-\w{4}/)!
  const { setup_code_hash } = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  expect(setup_code_hash).toEqual(hashSetupCode(code))
})

test("reset ends every reset of the user that waits, open or approved, and nobody else's", async () => {
  const household = await addHousehold()
  const budi = await addAbleUser(household, { username: 'budi' })
  const siti = await addAbleUser(household)
  const add = async (subject_user_id: string, more: object, usable_from: Date | null) => {
    const request = { kind: 'sign_in_reset', subject_user_id, ...more }
    const { id } = await db.insertInto('access_requests').values(request).returning('id').executeTakeFirstOrThrow()
    const reset = { request_id: id, token_hash: randomBytes(32), code_hash: randomBytes(32), usable_from }
    await db.insertInto('access_resets').values(reset).execute()
    return id
  }
  const open = await add(budi, {}, null)
  const approved = await add(budi, { outcome: 'done', closed_at: new Date() }, new Date())
  const theirs = await add(siti, {}, null)
  const other = { kind: 'user_off', subject_user_id: budi }
  const { id: off } = await db.insertInto('access_requests').values(other).returning('id').executeTakeFirstOrThrow()

  expect((await admin('reset', '--username', 'budi')).status).toBe(0)
  const requests = await db.selectFrom('access_requests').select(['id', 'outcome']).execute()
  expect(new Map(requests.map(({ id, outcome }) => [id, outcome]))).toEqual(
    new Map([
      [open, 'lapsed'],
      [approved, 'done'],
      [theirs, null],
      [off, null],
    ])
  )
  const resets = await db.selectFrom('access_resets').select(['request_id', 'ended_at']).execute()
  expect(new Map(resets.map(({ request_id, ended_at }) => [request_id, ended_at !== null]))).toEqual(
    new Map([
      [open, true],
      [approved, true],
      [theirs, false],
    ])
  )
  expect((await events()).map(({ kind }) => kind)).toEqual(['admin_reset'])
})

test('server-admin sets the mark and takes it, also from a user who is switched off, each with its event', async () => {
  const household = await addHousehold()
  const budi = await addAbleUser(household, { username: 'budi' })
  const siti = await addAbleUser(household, { username: 'siti' })
  const marked = async () =>
    (await db.selectFrom('users').select('id').where('server_admin', '=', true).execute()).map(({ id }) => id)

  expect(await admin('server-admin', '--username', ' Budi ')).toMatchObject({ status: 0 })
  expect(await marked()).toEqual([budi])
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', budi).execute()
  expect(await admin('server-admin', '--username', 'budi', '--off')).toMatchObject({ status: 0 })
  expect(await marked()).toEqual([])
  const of = { kind: 'server_admin_set', actor_user_id: null, subject_user_id: budi }
  expect(await events()).toEqual([
    { ...of, detail: { on: true } },
    { ...of, detail: { on: false } },
  ])
  expect((await users()).find(({ id }) => id === siti)).toMatchObject({ role: 'admin', password_hash: 'set' })
})

test('server-admin refuses an unknown user, and gives the mark to nobody who is switched off', async () => {
  await addUser(await addHousehold(), { username: 'siti', switched_off_at: new Date() })
  const before = await users()
  for (const [username, reason] of [
    ['nobody', 'no such user'],
    ['siti', 'switched off'],
  ]) {
    const { status, stdout, stderr } = await admin('server-admin', '--username', username)
    expect({ status, stdout }).toEqual({ status: 1, stdout: '' })
    expect(stderr).toContain(reason)
  }
  expect(await users()).toEqual(before)
  expect(await events()).toEqual([])
})

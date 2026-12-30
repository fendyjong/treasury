import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { hashSetupCode } from '@/modules/access/setup-code'
import { addAbleUser, addHousehold, addUser, signInAs } from '@/modules/access/test-support'
import { sql } from 'kysely'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { text } from 'node:stream/consumers'
import { beforeEach, expect, test, vi } from 'vitest'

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
  ['an unknown option', ['reset', '--user', 'budi'], '--user'],
])('refuses %s', async (_, args, reason) => {
  const { status, stderr } = await admin(...args)
  expect(status).toBe(1)
  expect(stderr).toContain(reason)
})

test('reset gives a user alone in the related households a new setup code and ends every session', async () => {
  const household = await addHousehold()
  const id = await addUser(household, {
    username: 'budi',
    password_hash: 'set',
    totp_secret: Buffer.from('x'),
    totp_last_step: 1,
  })
  // Neither can sign in, so neither could approve.
  await addUser(household, { setup_code_hash: Buffer.from('x') })
  await addUser(household, { password_hash: 'set', switched_off_at: new Date() })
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

test('reset refuses when another user could approve it, for an unknown user and for a switched-off one', async () => {
  const household = await addHousehold()
  await addUser(household, { username: 'budi', password_hash: 'set' })
  await addUser(await addHousehold(household), { password_hash: 'set' })
  await addUser(await addHousehold(), { username: 'siti', password_hash: 'set', switched_off_at: new Date() })
  const before = await users()

  for (const [username, reason] of [
    ['budi', '1 other user(s) could approve'],
    ['budi', 'was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'],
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

let budi: string
let siti: string
let joko: string

/** Three users of one household. The requests about Budi are stored as the app leaves them. */
async function threeUsers() {
  const household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi' })
  siti = await addAbleUser(household)
  joko = await addAbleUser(household)
}

type Stored = { kind?: string; outcome?: string; ended?: boolean; approved?: string; daysAgo: number }

async function addRequest({ kind = 'sign_in_reset', outcome, ended, approved, daysAgo }: Stored) {
  const made = new Date(Date.now() - daysAgo * 86_400_000)
  const { id } = await db
    .insertInto('access_requests')
    .values({ kind, subject_user_id: budi, created_at: made, outcome, closed_at: outcome && made })
    .returning('id')
    .executeTakeFirstOrThrow()
  const answers = [siti, joko].map((user_id) =>
    user_id === approved
      ? { request_id: id, user_id, answer: 'approve', answered_at: made }
      : { request_id: id, user_id, answer: null, answered_at: null }
  )
  await db.insertInto('access_request_people').values(answers).execute()
  if (kind !== 'sign_in_reset') return
  const hashes = { token_hash: randomBytes(32), code_hash: randomBytes(32) }
  const usable_from = outcome === 'done' ? made : null
  await db
    .insertInto('access_resets')
    .values({ request_id: id, ...hashes, usable_from, ended_at: ended ? made : null })
    .execute()
}

const resetBudi = async () => (await admin('reset', '--username', 'budi')).status

test.each<[string, Stored[]]>([
  ['one that nobody answered, not settled yet, on day 14', [{ daysAgo: 14.01 }]],
  ['one that nobody answered, not settled yet, on day 44', [{ daysAgo: 43.99 }]],
  ['one that lapsed, on day 15', [{ outcome: 'lapsed', daysAgo: 15 }]],
  ['one that was refused, on day 14', [{ outcome: 'refused', daysAgo: 14.01 }]],
  ['one that was approved by one and then refused', [{ outcome: 'refused', approved: 'siti', daysAgo: 20 }]],
  ['one beside a newer one that is open', [{ outcome: 'lapsed', daysAgo: 20 }, { daysAgo: 1 }]],
  ['one beside another that was refused', [{ daysAgo: 20 }, { outcome: 'refused', daysAgo: 5 }]],
])('reset works for %s', async (_, requests) => {
  await threeUsers()
  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
  expect(await resetBudi()).toBe(0)
  expect(await db.selectFrom('users').select('password_hash').where('id', '=', budi).execute()).toEqual([
    { password_hash: null },
  ])
})

test.each<[string, Stored[]]>([
  ['one that nobody answered, before day 14', [{ daysAgo: 13.99 }]],
  ['one that nobody answered, after day 44', [{ daysAgo: 44.01 }]],
  ['one that lapsed, after day 44', [{ outcome: 'lapsed', daysAgo: 44.01 }]],
  ['one that was refused, before day 14', [{ outcome: 'refused', daysAgo: 13.99 }]],
  ['one that ended as approved', [{ outcome: 'done', daysAgo: 20 }]],
  ['one with an approval, not settled yet', [{ approved: 'siti', daysAgo: 20 }]],
  ['one that the user stopped while it was open', [{ outcome: 'objected', ended: true, daysAgo: 20 }]],
  ['one that was refused and that the user then stopped', [{ outcome: 'refused', ended: true, daysAgo: 20 }]],
  [
    'one that was approved by one and then withdrawn',
    [{ outcome: 'withdrawn', ended: true, approved: 'siti', daysAgo: 20 }],
  ],
  ['a request to switch the user off', [{ kind: 'user_off', daysAgo: 20 }]],
])('reset refuses for %s', async (_, requests) => {
  await threeUsers()
  for (const one of requests) await addRequest({ ...one, approved: one.approved && siti })
  expect(await resetBudi()).toBe(1)
  expect(await events()).toEqual([])
})

test.each([
  ['was switched off since', { switched_off_at: new Date() }],
  ['has no password any more', { password_hash: null }],
])('an approval by somebody who %s does not stand in the way of a reset', async (_, changes) => {
  await threeUsers()
  await addRequest({ approved: siti, daysAgo: 15 })
  expect(await resetBudi()).toBe(1)
  await db.updateTable('users').set(changes).where('id', '=', siti).execute()
  expect(await resetBudi()).toBe(0)
})

test('a request about somebody else does not count', async () => {
  await threeUsers()
  await addRequest({ daysAgo: 20 })
  await db.updateTable('access_requests').set({ subject_user_id: siti }).execute()
  expect(await resetBudi()).toBe(1)
})

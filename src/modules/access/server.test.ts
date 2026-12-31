import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied } from './check'
import { byServer } from './people-data'
import { proposeRoleTake, proposeSwitch } from './request-kinds'
import { object } from './requests'
import { everyone, overrule, resetNow, startFor } from './server'
import * as actions from './server-actions'
import { finishSetup } from './sign-in'
import {
  addAbleUser,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  signInAs,
} from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

let household: string
let elsewhere: string
let ani: string
let budi: string
let siti: string
let joko: string

// Ani is the server admin, of a household of her own. Budi and Siti are admins of another, and Joko is a member of it.
beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Ani' }).where('id', '=', elsewhere).execute()
  ani = await addAbleUser(elsewhere, { username: 'ani', display_name: 'Ani Contoh', server_admin: true })
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh' })
  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
  await signInAs(ani)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const key = (name: string) => ({ key: name })
const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
const change = (id: string, to: object) => db.updateTable('users').set(to).where('id', '=', id).execute()
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
const events = async (...kinds: string[]) =>
  (
    await db
      .selectFrom('access_events')
      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
      .where('kind', 'in', kinds)
      .orderBy('id')
      .execute()
  ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
const finish = (username: string, setupCode: string) => {
  const own = newKey()
  const password = 'one long example'
  const code = codeAt(own, stepAt())
  const form = new FormData()
  const fields = { username, setupCode, password, repeatPassword: password, key: toBase32(own), code }
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return finishSetup(null, form)
}

/**
 * A step against a user which the proposer asked for and the user stopped so many days ago. `gone`: the proposer was
 * switched off in between. Ani is signed in after it.
 */
async function objected(subject: string, what: 'off' | 'take', { proposer = joko, days = 0, gone = false } = {}) {
  const { username } = (await user(subject))!
  await signInAs(proposer)
  await (what === 'off' ? proposeSwitch(username, 'off') : proposeRoleTake(username))
  if (gone) await change(proposer, { switched_off_at: new Date() })
  await signInAs(subject)
  const { id } = (await requests()).find(({ closed_at }) => !closed_at)!
  await object(id)
  await db
    .updateTable('access_requests')
    .set({ closed_at: sql`closed_at - ${days} * interval '1 day'` })
    .where('id', '=', id)
    .execute()
  await signInAs(ani)
}

const newHousehold = { household: ' Rumah Baru ', country: 'ID', username: ' TUTI ', displayName: ' Tuti Contoh ' }

test('without the mark nothing works, whoever asks, and nothing changes', async () => {
  await objected(budi, 'off')
  await objected(budi, 'take')
  await change(ani, { server_admin: false })
  const off = await addAbleUser(household, { server_admin: true, switched_off_at: new Date() })
  const state = async () => [
    await db.selectFrom('users').selectAll().orderBy('id').execute(),
    await db.selectFrom('households').selectAll().orderBy('id').execute(),
    await requests(),
  ]
  const before = await state()
  const calls = () => [
    () => everyone(),
    () => startFor(newHousehold),
    () => resetNow(budi),
    () => overrule(budi, 'off'),
    () => overrule(budi, 'take'),
  ]
  // The former server admin, an admin of a household, a member of it.
  for (const who of [ani, siti, joko]) {
    await signInAs(who)
    for (const call of calls()) await expect(call()).rejects.toThrow(AccessDenied)
  }
  // One who is switched off, with the mark, and nobody.
  await signInAs(off)
  for (const call of calls()) await expect(call()).rejects.toThrow('redirect to /sign-in')
  newBrowser()
  for (const call of calls()) await expect(call()).rejects.toThrow('redirect to /sign-in')
  expect(await state()).toEqual(before)
})

describe('the actions', () => {
  const formOf = (fields: Record<string, string>) => {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.set(name, value)
    return form
  }
  const refused = (error: string) => ({ ok: false, error })
  const code = expect.stringMatching(/^\w{4}-\w{4}-\w{4}$/)

  test('each does its step, and gives a refusal as its key', async () => {
    await objected(budi, 'take')
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual({ ok: true, code })
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('users.usernameTaken'))
    expect(await actions.overrule(null, formOf({ user: budi, what: 'on' }))).toEqual(refused('denied'))
    expect(await actions.overrule(null, formOf({ user: budi, what: 'take' }))).toEqual({ ok: true, done: true })
    expect(await actions.resetNow(null, formOf({ user: budi }))).toEqual({ ok: true, code })
    const empty = new FormData()
    for (const action of [actions.startHouseholdFor, actions.resetNow, actions.overrule])
      expect(await action(null, empty)).toEqual(refused('denied'))
  })

  test('each is denied to an admin without the mark', async () => {
    await objected(budi, 'off')
    await signInAs(siti)
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('denied'))
    expect(await actions.resetNow(null, formOf({ user: budi }))).toEqual(refused('denied'))
    expect(await actions.overrule(null, formOf({ user: budi, what: 'off' }))).toEqual(refused('denied'))
  })
})

test('everyone gives each household by name with its users, their role and state', async () => {
  const child = await addHousehold(household)
  await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', child).execute()
  await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', role: 'reader' })
  await addUser(household, { username: 'pergi', display_name: 'Wati Contoh', switched_off_at: new Date() })
  const plain = { role: 'admin', state: 'on', serverAdmin: false, objected: [] }
  expect(
    (await everyone()).map(({ users, ...one }) => ({ ...one, users: users.map(({ username }) => username) }))
  ).toEqual([
    { id: elsewhere, name: 'Rumah Ani', from: null, noAdmin: false, users: ['ani'] },
    {
      id: household,
      name: 'Rumah Contoh',
      from: null,
      noAdmin: false,
      users: ['budi', 'joko', 'siti', 'baru', 'pergi'],
    },
    { id: child, name: 'Rumah Kosong', from: 'Rumah Contoh', noAdmin: false, users: [] },
  ])
  const [own, theirs] = await everyone()
  expect(own.users).toEqual([{ id: ani, name: 'Ani Contoh', username: 'ani', ...plain, serverAdmin: true }])
  expect(theirs.users[0]).toEqual({ id: budi, name: 'Budi Contoh', username: 'budi', ...plain })
  expect(theirs.users.map(({ role, state }) => [role, state])).toEqual([
    ['admin', 'on'],
    ['manager', 'on'],
    ['admin', 'on'],
    ['reader', 'new'],
    ['admin', 'off'],
  ])

  // An admin who is switched off is none, and one who has not set up is one.
  // Nobody can sign in there, or one of them would become admin by themselves.
  await db
    .updateTable('users')
    .set({ role: 'manager', password_hash: null })
    .where('household_id', '=', household)
    .execute()
  const noAdmin = async () => (await everyone())[1].noAdmin
  expect(await noAdmin()).toBe(true)
  await db.updateTable('users').set({ role: 'admin' }).where('username', '=', 'baru').execute()
  expect(await noAdmin()).toBe(false)
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('household_id', '=', household).execute()
  expect(await noAdmin()).toBe(false)
})

test('everyone names the steps a user objected to, until 60 days have passed or the step is done', async () => {
  const of = async (id: string) =>
    (await everyone()).flatMap(({ users }) => users).find((one) => one.id === id)!.objected
  await objected(budi, 'off')
  expect(await of(budi)).toEqual(['user_off'])
  await objected(budi, 'take', { days: 59 })
  expect((await of(budi)).sort()).toEqual(['role_take', 'user_off'])
  expect(await of(siti)).toEqual([])
  await db
    .updateTable('access_requests')
    .set({ closed_at: sql`now() - interval '61 days'` })
    .where('kind', '=', 'role_take')
    .execute()
  expect(await of(budi)).toEqual(['user_off'])

  await addTaxpayerOf(budi, household)
  await overrule(budi, 'off')
  expect(await of(budi)).toEqual([])
})

test('a household for a newcomer comes from none, and its first user is its admin and sets up with the code', async () => {
  const code = await startFor(newHousehold)
  const tuti = await db.selectFrom('users').selectAll().where('username', '=', 'tuti').executeTakeFirstOrThrow()
  expect(tuti).toMatchObject({
    display_name: 'Tuti Contoh',
    role: 'admin',
    server_admin: false,
    password_hash: null,
    added_by: ani,
  })
  const there = await db.selectFrom('households').selectAll().where('id', '=', tuti.household_id).executeTakeFirst()
  expect(there).toMatchObject({ name: 'Rumah Baru', country: 'ID', parent_id: null })
  expect(await events('household_started', 'user_added')).toEqual([
    ['household_started', ani, tuti.id, { household: tuti.household_id, from: null }],
    ['user_added', ani, tuti.id, { household: tuti.household_id }],
  ])
  expect(JSON.stringify(await db.selectFrom('access_events').selectAll().execute())).not.toContain(code)
  await expect(finish('tuti', code)).rejects.toThrow('redirect to /')
  expect((await user(tuti.id))!.added_by).toBeNull()
})

test('no household is started with a bad name, a taken user name or another country', async () => {
  const before = await db.selectFrom('households').select('id').execute()
  for (const [more, error] of [
    [{ household: '  ' }, 'taxpayers.nameLength'],
    [{ displayName: 'x'.repeat(101) }, 'taxpayers.nameLength'],
    [{ username: 'a b' }, 'users.usernameInvalid'],
    [{ username: 'Budi' }, 'users.usernameTaken'],
  ] as const)
    await expect(startFor({ ...newHousehold, ...more })).rejects.toMatchObject(key(error))
  await expect(startFor({ ...newHousehold, country: 'XX' })).rejects.toThrow(AccessDenied)
  expect(await db.selectFrom('households').select('id').execute()).toEqual(before)

  // Of two at the same moment one finds the name taken by the other.
  const both = await Promise.allSettled([startFor(newHousehold), startFor(newHousehold)])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'rejected')).toMatchObject({ reason: key('users.usernameTaken') })
  expect(await db.selectFrom('households').select('id').execute()).toHaveLength(before.length + 1)
})

test('a reset clears the sign-in, ends the sessions and the resets, and gives a code that sets the user up', async () => {
  await change(budi, { totp_secret: Buffer.from('x'), totp_last_step: 1 })
  await signInAs(budi)
  await db.insertInto('sign_in_attempts').values({ user_id: budi, address: 'unknown', attempts: 5 }).execute()
  const { id: request_id } = await db
    .insertInto('access_requests')
    .values({ kind: 'sign_in_reset', subject_user_id: budi })
    .returning('id')
    .executeTakeFirstOrThrow()
  await db
    .insertInto('access_resets')
    .values({ request_id, token_hash: randomBytes(32), code_hash: randomBytes(32) })
    .execute()

  await signInAs(ani)
  const code = await resetNow(budi)
  expect(await user(budi)).toMatchObject({
    password_hash: null,
    totp_secret: null,
    totp_last_step: null,
    household_id: household,
    role: 'admin',
  })
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).toEqual([])
  expect(await db.selectFrom('sign_in_attempts').selectAll().execute()).toEqual([])
  expect(await requests()).toMatchObject([{ id: request_id, outcome: 'lapsed' }])
  expect((await db.selectFrom('access_resets').select('ended_at').executeTakeFirstOrThrow()).ended_at).not.toBeNull()
  expect(await events('admin_reset')).toEqual([
    ['admin_reset', ani, budi, { household, person: 'Budi Contoh', by: 'Ani Contoh' }],
  ])
  expect(JSON.stringify(await db.selectFrom('access_events').selectAll().execute())).not.toContain(code)
  await expect(finish('budi', code)).rejects.toThrow('redirect to /')
})

test('a new code for a user who never set up is a reset like any other', async () => {
  const baru = await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', added_by: budi })
  const code = await resetNow(baru)
  expect(await events('admin_reset')).toEqual([
    ['admin_reset', ani, baru, { household, person: 'Tuti Contoh', by: 'Ani Contoh' }],
  ])
  await signInAs(budi)
  expect(await byServer()).toHaveLength(1)
  await expect(finish('baru', code)).rejects.toThrow('redirect to /')
})

test('a reset in the own household works too, also by one who may only read there, and is told to the others', async () => {
  await change(ani, { role: 'reader' })
  const mira = await addAbleUser(elsewhere, { username: 'mira', display_name: 'Mira Contoh' })
  const wati = await addAbleUser(elsewhere)
  const code = await resetNow(mira)
  expect(await events('admin_reset')).toEqual([
    ['admin_reset', ani, mira, { household: elsewhere, person: 'Mira Contoh', by: 'Ani Contoh' }],
  ])
  await signInAs(wati)
  expect(await byServer()).toMatchObject([{ kind: 'admin_reset', name: 'Mira Contoh', by: 'Ani Contoh', own: false }])
  await expect(finish('mira', code)).rejects.toThrow('redirect to /')
})

test('nobody resets themself, another server admin, or one who is switched off', async () => {
  const other = await addAbleUser(household, { server_admin: true })
  await change(siti, { switched_off_at: new Date() })
  const before = await db.selectFrom('users').selectAll().orderBy('id').execute()
  for (const id of [ani, ani.toUpperCase(), other, siti, randomUUID(), 'x'])
    await expect(resetNow(id)).rejects.toThrow(AccessDenied)
  expect(await db.selectFrom('users').selectAll().orderBy('id').execute()).toEqual(before)
  expect(await events('admin_reset')).toEqual([])
})

test('an overruling takes the admin role at once, by a request that is made and closed', async () => {
  await objected(budi, 'take')
  await overrule(budi, 'take')
  expect(await user(budi)).toMatchObject({ role: 'manager', switched_off_at: null })
  const [first, second, ...more] = await requests()
  expect(more).toEqual([])
  expect(first.outcome).toBe('objected')
  expect(second).toMatchObject({
    kind: 'role_take',
    proposer_user_id: ani,
    subject_user_id: budi,
    household_id: household,
    detail: { person: 'Budi Contoh', username: 'budi', household: 'Rumah Contoh' },
    once: budi,
    admin_decides: true,
    outcome: 'done',
  })
  expect(
    await db.selectFrom('access_request_people').where('request_id', '=', second.id).selectAll().execute()
  ).toEqual([])
  const detail = { household, kind: 'role_take', request: second.id }
  expect(await events('overruled')).toEqual([['overruled', ani, budi, detail]])
  // Once: the objection is used up, also when the role comes back.
  await change(budi, { role: 'admin' })
  await expect(overrule(budi, 'take')).rejects.toThrow(AccessDenied)
})

test('an objection counts also when its proposer was switched off before it, and the request lapsed', async () => {
  await objected(budi, 'take', { gone: true })
  expect(await requests()).toMatchObject([{ outcome: 'lapsed' }])
  const users = (await everyone()).flatMap(({ users }) => users)
  expect(users.find(({ id }) => id === budi)!.objected).toEqual(['role_take'])
  await overrule(budi, 'take')
  expect((await user(budi))!.role).toBe('manager')
})

test('a server admin who is switched off while an overruling waits changes nothing', async () => {
  await objected(budi, 'take')
  const { waiting } = await db.transaction().execute(async (trx) => {
    await trx.selectFrom('users').select('id').where('id', '=', budi).forUpdate().execute()
    const waiting = overrule(budi, 'take').catch((error: unknown) => error)
    await connectionsWait(1)
    await change(ani, { switched_off_at: new Date() })
    return { waiting }
  })
  expect(await waiting).toMatchObject(key('requests.failed'))
  expect((await user(budi))!.role).toBe('admin')
  expect(await requests()).toHaveLength(1)
  expect(await events('overruled')).toEqual([])
})

test('an overruling switches an admin off at once, and the heir follows the only one', async () => {
  await change(siti, { role: 'manager' })
  await change(budi, { successor_user_id: joko })
  await addTaxpayerOf(budi, household)
  await objected(budi, 'off')
  await signInAs(budi)
  await signInAs(ani)
  await overrule(budi, 'off')
  expect((await user(budi))!.switched_off_at).not.toBeNull()
  expect((await user(joko))!.role).toBe('admin')
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).toEqual([])
  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
    ['user_off', 'objected'],
    ['user_off', 'done'],
  ])
})

describe('an objection is not overruled', () => {
  const denied = async (id: string, what: 'off' | 'take') => {
    const before = [await user(id), await requests()]
    await expect(overrule(id, what)).rejects.toThrow(AccessDenied)
    expect([await user(id), await requests()]).toEqual(before)
    expect(await events('overruled')).toEqual([])
  }

  test('when there is none, or it was to the other step', async () => {
    for (const what of ['off', 'take'] as const) await denied(budi, what)
    await objected(budi, 'off')
    await denied(budi, 'take')
    await objected(siti, 'take')
    await denied(siti, 'off')
    for (const id of [randomUUID(), 'x']) await expect(overrule(id, 'off')).rejects.toThrow(AccessDenied)
  })

  test('when it is 61 days old', async () => {
    await objected(budi, 'off', { days: 61 })
    await denied(budi, 'off')
  })

  test.each(['off', 'take'] as const)(
    'to %s, which the server admin or somebody of their household proposed',
    async (what) => {
      await db.updateTable('households').set({ parent_id: elsewhere }).where('id', '=', household).execute()
      const mate = await addAbleUser(elsewhere, { role: 'reader' })
      await objected(budi, what, { proposer: ani })
      await denied(budi, what)
      await objected(siti, what, { proposer: mate })
      await denied(siti, what)
      // Whoever proposed it has moved into the server admin's household since.
      const third = await addAbleUser(household)
      await objected(third, what)
      await change(joko, { household_id: elsewhere })
      await denied(third, what)
    }
  )

  test("of the server admin's own household", async () => {
    await objected(budi, 'off')
    await change(ani, { household_id: household })
    // Proposed by somebody who is of another household now, so only the subject stands in the way.
    await change(joko, { household_id: elsewhere })
    await denied(budi, 'off')
  })

  test.each(['off', 'take'] as const)('to %s in a household that the user has left since', async (what) => {
    await objected(budi, what)
    const there = await addHousehold()
    await addAbleUser(there)
    await change(budi, { household_id: there })
    expect((await everyone()).flatMap(({ users }) => users).filter(({ objected }) => objected.length > 0)).toEqual([])
    await denied(budi, what)
    await change(budi, { household_id: household })
    await overrule(budi, what)
  })

  test('of somebody who cannot sign in, is switched off, or is no longer an admin', async () => {
    await objected(budi, 'off')
    for (const [to, back] of [
      [{ password_hash: null }, { password_hash: 'set' }],
      [{ switched_off_at: new Date() }, { switched_off_at: null }],
      [{ role: 'manager' }, { role: 'admin' }],
    ]) {
      await change(budi, to)
      await denied(budi, 'off')
      await change(budi, back)
    }
    await overrule(budi, 'off')
  })
})

test('the role of the only able admin is not taken', async () => {
  await objected(budi, 'take')
  await change(siti, { password_hash: null })
  await expect(overrule(budi, 'take')).rejects.toMatchObject(key('role.lastAdmin'))
  expect((await user(budi))!.role).toBe('admin')
  expect(await requests()).toHaveLength(1)
})

test('a step that is already open again is not made twice', async () => {
  await objected(budi, 'take')
  await db.insertInto('access_requests').values({ kind: 'role_take', subject_user_id: budi, once: budi }).execute()
  await expect(overrule(budi, 'take')).rejects.toMatchObject(key('users.alreadyOpen'))
  expect(await events('overruled')).toEqual([])
})

describe('what a server admin did is told', () => {
  const today = new Date().toISOString().slice(0, 10)
  const told = async (id: string) => {
    await signInAs(id)
    return byServer()
  }

  test('to the person and to every user of the household for 30 days, and to nobody else', async () => {
    const jauh = await addAbleUser(await addHousehold(household))
    await objected(budi, 'take')
    await overrule(budi, 'take')
    await resetNow(joko)
    await change(joko, { password_hash: 'set' })
    const reset = { kind: 'admin_reset', name: 'Joko Contoh', by: 'Ani Contoh', at: today, own: false }
    const overruled = { kind: 'overruled', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false }
    expect(await told(siti)).toEqual([reset, overruled])
    expect(await told(joko)).toEqual([{ ...reset, own: true }, overruled])
    expect(await told(budi)).toEqual([reset, { ...overruled, own: true }])
    for (const id of [jauh, ani]) expect(await told(id)).toEqual([])

    // The person takes the notice along, and the household keeps it.
    await change(joko, { household_id: elsewhere })
    expect(await told(joko)).toEqual([{ ...reset, own: true }])
    expect(await told(siti)).toEqual([reset, overruled])

    const age = (days: number) =>
      db
        .updateTable('access_events')
        .set({ at: sql`now() - ${days} * interval '1 day'` })
        .execute()
    await age(29)
    expect(await told(siti)).toHaveLength(2)
    await age(31)
    expect(await told(siti)).toEqual([])
  })

  test.each([
    ['deleted', false],
    ['kept', true],
  ])('to the household also when the user who was switched off is %s', async (_, isKept) => {
    if (isKept) await addTaxpayerOf(budi, household)
    await objected(budi, 'off')
    await overrule(budi, 'off')
    expect((await user(budi)) !== undefined).toBe(isKept)
    expect(await told(siti)).toEqual([
      { kind: 'overruled', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false },
    ])
  })

  test.each([
    ['person who was reset', () => joko],
    ['server admin', () => ani],
  ])('to the household with both names, also when the %s is deleted', async (_, gone) => {
    await resetNow(joko)
    await db.deleteFrom('users').where('id', '=', gone()).execute()
    expect(await told(siti)).toEqual([
      { kind: 'admin_reset', name: 'Joko Contoh', by: 'Ani Contoh', at: today, own: false },
    ])
  })

  test('but not the reset by the command on the server', async () => {
    await db.insertInto('access_events').values({ kind: 'admin_reset', subject_user_id: budi }).execute()
    for (const id of [budi, siti]) expect(await told(id)).toEqual([])
  })
})

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied } from './check'
import { byServer } from './people-data'
import { makeSetupCode, proposeJoin, proposeSwitch, proposeUser } from './request-kinds'
import { answer, Refusal, settle } from './requests'
import { everyone, removeAdmin, startFor, switchOnAgain } from './server'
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

/** Somebody whom Ani switched off and may switch on again: nobody else is in their household. */
async function goneFromAnEmptyHousehold(more = {}) {
  const there = await addHousehold()
  const id = await addAbleUser(there, { username: 'pergi', display_name: 'Tidak Aktif', ...more })
  await addTaxpayerOf(id, there)
  await removeAdmin(id, 'off')
  return id
}

const newHousehold = { household: ' Rumah Baru ', country: 'ID', username: ' TUTI ', displayName: ' Tuti Contoh ' }

test('without the mark nothing works, whoever asks, and nothing changes', async () => {
  const off = await addAbleUser(household, { server_admin: true, switched_off_at: new Date() })
  const pergi = await goneFromAnEmptyHousehold()
  await change(ani, { server_admin: false })
  const state = async () => [
    await db.selectFrom('users').selectAll().orderBy('id').execute(),
    await db.selectFrom('households').selectAll().orderBy('id').execute(),
    await requests(),
  ]
  const before = await state()
  const calls = () => [
    () => everyone(),
    () => startFor(newHousehold),
    () => removeAdmin(budi, 'off'),
    () => removeAdmin(budi, 'take'),
    () => switchOnAgain(pergi),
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
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual({ ok: true, code })
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('users.usernameTaken'))
    expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'on' }))).toEqual(refused('denied'))
    expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'take' }))).toEqual({ ok: true, done: true })
    expect((await user(budi))!.role).toBe('manager')
    const pergi = await goneFromAnEmptyHousehold()
    expect(await actions.switchOnAgain(null, formOf({ user: pergi }))).toEqual({ ok: true, done: true })
    expect((await user(pergi))!.switched_off_at).toBeNull()
    const empty = new FormData()
    for (const action of [actions.startHouseholdFor, actions.removeAdmin, actions.switchOnAgain])
      expect(await action(null, empty)).toEqual(refused('denied'))
  })

  test('each is denied to an admin without the mark', async () => {
    const pergi = await goneFromAnEmptyHousehold()
    await signInAs(siti)
    expect(await actions.startHouseholdFor(null, formOf({ ...newHousehold }))).toEqual(refused('denied'))
    expect(await actions.removeAdmin(null, formOf({ user: budi, what: 'off' }))).toEqual(refused('denied'))
    expect(await actions.switchOnAgain(null, formOf({ user: pergi }))).toEqual(refused('denied'))
  })
})

test('everyone gives each household by name with its users, their role and state', async () => {
  const child = await addHousehold(household)
  await db.updateTable('households').set({ name: 'Rumah Kosong' }).where('id', '=', child).execute()
  await addUser(household, { username: 'baru', display_name: 'Tuti Contoh', role: 'reader' })
  await addUser(household, { username: 'pergi', display_name: 'Wati Contoh', switched_off_at: new Date() })
  const plain = { role: 'admin', state: 'on', serverAdmin: false, mayReturn: false }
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

test("the admin role is taken at once, by a request that is made and closed, also in the server admin's own household", async () => {
  // Without a role of admin herself: the mark is enough.
  await change(ani, { role: 'reader' })
  const mira = await addAbleUser(elsewhere, { username: 'mira', display_name: 'Mira Contoh' })
  for (const [id, where] of [
    [budi, household],
    [mira, elsewhere],
  ]) {
    await removeAdmin(id, 'take')
    expect(await user(id)).toMatchObject({ role: 'manager', switched_off_at: null, household_id: where })
  }
  const [first, second, ...more] = await requests()
  expect(more).toEqual([])
  expect(first).toMatchObject({
    kind: 'role_take',
    proposer_user_id: ani,
    subject_user_id: budi,
    household_id: household,
    detail: { person: 'Budi Contoh', username: 'budi', household: 'Rumah Contoh' },
    once: budi,
    admin_decides: true,
    outcome: 'done',
  })
  expect(await db.selectFrom('access_request_people').selectAll().execute()).toEqual([])
  expect(await events('admin_removed')).toEqual([
    ['admin_removed', ani, budi, { household, kind: 'role_take', request: first.id }],
    ['admin_removed', ani, mira, { household: elsewhere, kind: 'role_take', request: second.id }],
  ])
})

test("an admin is switched off at once, also in the server admin's own household, and the heir follows the only one", async () => {
  await change(siti, { role: 'manager' })
  await change(budi, { successor_user_id: joko })
  await addTaxpayerOf(budi, household)
  const mira = await addAbleUser(elsewhere)
  await addTaxpayerOf(mira, elsewhere)
  await signInAs(budi)
  await signInAs(ani)
  for (const id of [budi, mira]) {
    await removeAdmin(id, 'off')
    expect((await user(id))!.switched_off_at).not.toBeNull()
  }
  expect((await user(joko))!.role).toBe('admin')
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', budi).execute()).toEqual([])
  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
    ['user_off', 'done'],
    ['user_off', 'done'],
  ])
})

test.each(['off', 'take'] as const)('an admin who cannot sign in is removed too: %s', async (what) => {
  await change(budi, { password_hash: null })
  await addTaxpayerOf(budi, household)
  await removeAdmin(budi, what)
  const { role, switched_off_at } = (await user(budi))!
  expect(what === 'off' ? switched_off_at !== null : role === 'manager').toBe(true)
})

describe('nobody is removed', () => {
  const denied = async (id: string, what: 'off' | 'take') => {
    const state = async () => [await db.selectFrom('users').selectAll().orderBy('id').execute(), await requests()]
    const before = await state()
    await expect(removeAdmin(id, what)).rejects.toThrow(AccessDenied)
    expect(await state()).toEqual(before)
    expect(await events('admin_removed')).toEqual([])
  }

  test.each(['off', 'take'] as const)(
    'who is the server admin, no admin, switched off or not there: %s',
    async (what) => {
      await addAbleUser(elsewhere)
      await change(siti, { switched_off_at: new Date() })
      for (const id of [ani, ani.toUpperCase(), joko, siti, randomUUID(), 'x']) await denied(id, what)
    }
  )

  test('by switching off another server admin, whose role as admin is taken like any other', async () => {
    await change(budi, { server_admin: true })
    await denied(budi, 'off')
    await removeAdmin(budi, 'take')
    expect(await user(budi)).toMatchObject({ role: 'manager', server_admin: true, switched_off_at: null })
  })

  test('by a server admin who is switched off while the step waits', async () => {
    const { waiting } = await db.transaction().execute(async (trx) => {
      await trx.selectFrom('users').select('id').where('id', '=', budi).forUpdate().execute()
      const waiting = removeAdmin(budi, 'take').catch((error: unknown) => error)
      await connectionsWait(1)
      await change(ani, { switched_off_at: new Date() })
      return { waiting }
    })
    expect(await waiting).toMatchObject(key('requests.failed'))
    expect((await user(budi))!.role).toBe('admin')
    expect(await requests()).toEqual([])
    expect(await events('admin_removed')).toEqual([])
  })
})

test("the only admin's role is taken when somebody can follow, and the next longest is admin at the next reading", async () => {
  await change(siti, { role: 'manager' })
  for (const [id, days] of [
    [budi, 30],
    [siti, 20],
    [joko, 10],
  ] as const)
    await change(id, { created_at: sql`now() - ${days} * interval '1 day'` })
  await removeAdmin(budi, 'take')
  const roles = async () => [(await user(budi))!.role, (await user(siti))!.role, (await user(joko))!.role]
  expect(await roles()).toEqual(['manager', 'manager', 'manager'])
  await settle()
  expect(await roles()).toEqual(['manager', 'admin', 'manager'])
  await settle()
  expect(await roles()).toEqual(['manager', 'admin', 'manager'])
})

test('the role of an admin is not taken when nobody else there can sign in', async () => {
  for (const id of [siti, joko]) await change(id, { password_hash: null })
  await expect(removeAdmin(budi, 'take')).rejects.toMatchObject(key('role.lastAdmin'))
  expect((await user(budi))!.role).toBe('admin')
  expect(await requests()).toEqual([])
  expect(await events('admin_removed')).toEqual([])
})

test('nor when the only one who could follow stops being able to sign in at that moment', async () => {
  await change(siti, { password_hash: null })
  let taking
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
    await trx.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', joko).execute()
    taking = expect(removeAdmin(budi, 'take')).rejects.toThrow(Refusal)
    // Without the lock it would end here, with Joko still counted.
    await Promise.race([taking, connectionsWait(1)])
  })
  await taking
  expect((await user(budi))!.role).toBe('admin')
  expect(await requests()).toEqual([])
})

test('the mark alone gives no step of a household: nobody is added, switched, given a code or let in by it', async () => {
  const baru = await addUser(household, { username: 'baru', role: 'reader', added_by: budi })
  await expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('users.notFound'))
  await expect(makeSetupCode(baru)).rejects.toThrow(AccessDenied)
  const tono = await addAbleUser(await addHousehold(), { username: 'tono' })
  await signInAs(tono)
  await proposeJoin('budi')
  const [{ id }] = await requests()
  await signInAs(ani)
  await expect(answer(id, 'approve')).rejects.toThrow(AccessDenied)
  // Nor in the server admin's own household, as a member of it.
  await change(ani, { household_id: household, role: 'manager' })
  await expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('users.adminOnly'))
  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
  await expect(makeSetupCode(baru)).rejects.toThrow(AccessDenied)
})

test('a household whose only admin is gone: a server admin removes them, and the next one adds somebody', async () => {
  // Siti is a member and longest there; Budi can sign in no more.
  await change(siti, { role: 'manager', created_at: sql`now() - interval '1 day'` })
  await change(budi, { password_hash: null })
  await signInAs(siti)
  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
  await signInAs(ani)
  await removeAdmin(budi, 'off')
  await settle()
  await signInAs(siti)
  expect((await user(siti))!.role).toBe('admin')
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: true })
})

describe('switching somebody on again', () => {
  const mayReturn = async () =>
    (await everyone())
      .flatMap(({ users }) => users)
      .filter((one) => one.mayReturn)
      .map(({ id }) => id)
  const denied = async (id: string) => {
    expect(await mayReturn()).toEqual([])
    const before = [await user(id), await requests()]
    await expect(switchOnAgain(id)).rejects.toThrow(AccessDenied)
    expect([await user(id), await requests()]).toEqual(before)
  }

  test('they come back with their own sign-in as a member, and are admin at the next reading', async () => {
    const pergi = await goneFromAnEmptyHousehold()
    const { household_id } = (await user(pergi))!
    expect(await mayReturn()).toEqual([pergi])
    await switchOnAgain(pergi)
    expect(await user(pergi)).toMatchObject({ switched_off_at: null, role: 'manager', password_hash: 'set' })
    expect((await requests()).at(-1)).toMatchObject({
      kind: 'user_on',
      proposer_user_id: ani,
      subject_user_id: pergi,
      household_id,
      detail: { person: 'Tidak Aktif', username: 'pergi', household: 'Rumah Contoh' },
      admin_decides: true,
      outcome: 'done',
    })
    expect(await db.selectFrom('access_request_people').selectAll().execute()).toEqual([])
    expect(await events('user_switched_on')).toEqual([['user_switched_on', ani, pergi, { household: household_id }]])
    await settle()
    expect((await user(pergi))!.role).toBe('admin')
    // They are on now, so there is nothing left to switch.
    await denied(pergi)
  })

  test('somebody without a password who is on again is not offered once more', async () => {
    const pergi = await goneFromAnEmptyHousehold({ password_hash: null })
    await switchOnAgain(pergi)
    expect(await user(pergi)).toMatchObject({ switched_off_at: null, password_hash: null })
    await denied(pergi)
  })

  test('what a successor took over stays with the successor', async () => {
    const pergi = await goneFromAnEmptyHousehold({ successor_user_id: joko })
    await switchOnAgain(pergi)
    expect(await db.selectFrom('taxpayers').select('keeper_user_id').execute()).toEqual([{ keeper_user_id: joko }])
  })

  test('is denied while somebody of the household can sign in, and not for one who cannot', async () => {
    const pergi = await goneFromAnEmptyHousehold()
    const there = (await user(pergi))!.household_id
    const mate = await addAbleUser(there, { role: 'reader' })
    await denied(pergi)
    await change(mate, { password_hash: null })
    expect(await mayReturn()).toEqual([pergi])
    await switchOnAgain(pergi)
    expect((await user(pergi))!.switched_off_at).toBeNull()
  })

  test("is denied when the household's admin switched them off, also after a server admin once did", async () => {
    const pergi = await goneFromAnEmptyHousehold()
    await switchOnAgain(pergi)
    const { household_id } = (await user(pergi))!
    const mate = await addAbleUser(household_id)
    await signInAs(mate)
    expect(await proposeSwitch('pergi', 'off')).toEqual({ ok: true, done: true })
    await change(mate, { password_hash: null })
    await signInAs(ani)
    await denied(pergi)
  })

  test('is denied for somebody whom no server admin switched off, and for no user at all', async () => {
    const gone = await addAbleUser(await addHousehold(), { switched_off_at: new Date() })
    for (const id of [gone, joko, ani]) await denied(id)
    for (const none of [randomUUID(), 'x']) await expect(switchOnAgain(none)).rejects.toThrow(AccessDenied)
  })

  test('is denied when somebody of the household can sign in at that moment', async () => {
    const pergi = await goneFromAnEmptyHousehold()
    const there = (await user(pergi))!.household_id
    let switching
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('households').select('id').where('id', '=', there).forNoKeyUpdate().execute()
      await trx.updateTable('users').set({ household_id: there }).where('id', '=', joko).execute()
      switching = expect(switchOnAgain(pergi)).rejects.toThrow(AccessDenied)
      // Without the lock it would end here, having found nobody there.
      await Promise.race([switching, connectionsWait(1)])
    })
    await switching
    expect((await user(pergi))!.switched_off_at).not.toBeNull()
  })
})

describe('what a server admin did is told', () => {
  const today = new Date().toISOString().slice(0, 10)
  const told = async (id: string) => {
    await signInAs(id)
    return byServer()
  }

  test('to the person and to every user of the household for 30 days, and to nobody else', async () => {
    const jauh = await addAbleUser(await addHousehold(household))
    await addTaxpayerOf(siti, household)
    await removeAdmin(budi, 'take')
    await removeAdmin(siti, 'off')
    const taken = { kind: 'role_take', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false }
    const off = { kind: 'user_off', name: 'Siti Contoh', by: 'Ani Contoh', at: today, own: false }
    expect(await told(joko)).toEqual([off, taken])
    expect(await told(budi)).toEqual([off, { ...taken, own: true }])
    for (const id of [jauh, ani]) expect(await told(id)).toEqual([])

    // The person takes the notice along, and the household keeps it.
    await change(budi, { household_id: elsewhere })
    expect(await told(budi)).toEqual([{ ...taken, own: true }])
    expect(await told(joko)).toEqual([off, taken])

    const age = (days: number) =>
      db
        .updateTable('access_events')
        .set({ at: sql`now() - ${days} * interval '1 day'` })
        .execute()
    await age(29)
    expect(await told(joko)).toHaveLength(2)
    await age(31)
    expect(await told(joko)).toEqual([])
  })

  test('to the household also when the user was deleted by the step', async () => {
    await removeAdmin(budi, 'off')
    expect(await user(budi)).toBeUndefined()
    expect(await told(siti)).toEqual([
      { kind: 'user_off', name: 'Budi Contoh', by: 'Ani Contoh', at: today, own: false },
    ])
  })
})

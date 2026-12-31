import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied, currentUser } from './check'
import {
  makeSetupCode,
  newUsers,
  proposeDeletion,
  proposeJoin,
  proposeRoleTake,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, object, openRequests, settle, type Proposed } from './requests'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
import { finishSetup } from './sign-in'
import { nameSuccessor } from './succession'
import {
  addAbleUser,
  addAdminWhoIsAway,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  passDays,
  signInAs,
  withoutAbleAdmin,
} from './test-support'
import { codeAt, newKey, stepAt, toBase32 } from './totp'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let budi: string

beforeAll(async () => {
  await sql`create table test_notes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references users,
    household_id uuid references households
  )`.execute(db)
})
afterAll(async () => {
  await sql`drop table test_notes`.execute(db)
})
beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  await signInAs(budi)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const atOnce: Proposed = { ok: true, done: true }
const waits: Proposed = { ok: true, done: false }
const key = (name: string) => ({ key: name })

const user = (id: string) => db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirst()
const named = (username: string) =>
  db.selectFrom('users').selectAll().where('username', '=', username).executeTakeFirstOrThrow()
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').execute()
const asked = async () =>
  (await db.selectFrom('access_request_people').select('user_id').execute()).map(({ user_id }) => user_id).sort()
const events = async () =>
  (
    await db
      .selectFrom('access_events')
      .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
      .where('kind', 'not like', 'request_%')
      .orderBy('id')
      .execute()
  ).map(({ kind, actor, subject, detail }) => [kind, actor, subject, detail])
const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
const switchedOff = async (id: string) => (await user(id))!.switched_off_at !== null
/** Every person asked approves the only open request, and its 14 days pass. */
async function everybodyApproves() {
  const [{ id }] = (await requests()).filter(({ closed_at }) => !closed_at)
  for (const person of await asked()) {
    await signInAs(person)
    await answer(id, 'approve')
  }
  await passDays(14)
  await settle()
}
const finish = (username: string, setupCode: string) => {
  const own = newKey()
  const form = new FormData()
  const password = 'one long example'
  const fields = {
    username,
    setupCode,
    password,
    repeatPassword: password,
    key: toBase32(own),
    code: codeAt(own, stepAt()),
  }
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  return finishSetup(null, form)
}

test('without an admin who can act a user alone adds another at once, and with a second one it waits', async () => {
  await withoutAbleAdmin()
  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
  const siti = await named('siti')
  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
  expect(await events()).toEqual([['user_added', budi, siti.id, { household }]])

  // Siti has not set up, so she cannot be asked yet.
  expect(await proposeUser('Joko Contoh', 'joko')).toEqual(atOnce)
  await db.updateTable('users').set({ password_hash: 'set' }).where('added_by', 'is not', null).execute()
  expect(await proposeUser('Wati Contoh', 'wati')).toEqual(waits)
  expect(await asked()).toEqual([siti.id, (await named('joko')).id].sort())
  await everybodyApproves()
  expect((await named('wati')).added_by).toBe(budi)
})

test('a user is not added with a bad or a taken name, and nothing is stored', async () => {
  await expect(proposeUser('  ', 'siti')).rejects.toMatchObject(key('taxpayers.nameLength'))
  await expect(proposeUser('Siti Contoh', 'si ti')).rejects.toMatchObject(key('users.usernameInvalid'))
  await expect(proposeUser('Siti Contoh', 'Budi')).rejects.toMatchObject(key('users.usernameTaken'))
  expect(await requests()).toEqual([])
})

test('adding a user lapses when the proposer has moved away', async () => {
  const siti = await addAbleUser(household)
  await withoutAbleAdmin()
  await proposeUser('Joko Contoh', 'joko')
  await db
    .updateTable('users')
    .set({ household_id: await addHousehold() })
    .where('id', '=', budi)
    .execute()
  await signInAs(siti)
  await answer((await requests())[0].id, 'approve')
  expect((await requests())[0].outcome).toBe('lapsed')
})

test('the code of the one who added a user finishes the setup, a second one replaces it, and nobody else makes one', async () => {
  await proposeUser('Siti Contoh', 'siti')
  const { id } = await named('siti')
  expect(await newUsers()).toEqual([{ id, username: 'siti', name: 'Siti Contoh' }])
  const first = await makeSetupCode(id)
  const second = await makeSetupCode(id)
  expect(JSON.stringify(await events())).not.toContain(second)
  expect((await events()).slice(1)).toEqual(Array(2).fill(['setup_code_made', budi, id, null]))

  const others = [await addAbleUser(household, { role: 'manager' }), await addAbleUser(await addHousehold(household))]
  for (const other of others) {
    await signInAs(other)
    expect(await newUsers()).toEqual([])
    await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
  }
  for (const none of [id, 'x', randomUUID()]) await expect(makeSetupCode(none)).rejects.toThrow(AccessDenied)

  expect(await finish('siti', first)).toEqual({ ok: false, error: 'invalid' })
  await expect(finish('siti', second)).rejects.toThrow('redirect to /')
  await signInAs(budi)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
})

test('a newcomer who sets up in a household without an admin becomes its admin', async () => {
  const empty = await addHousehold()
  await addAbleUser(empty, { switched_off_at: new Date() })
  const code = newSetupCode()
  const setup = { setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() }
  const ari = await addUser(empty, { username: 'ari', role: 'reader', ...setup })
  await currentUser()
  expect((await user(ari))!.role).toBe('reader')
  await expect(finish('ari', code)).rejects.toThrow('redirect to /')
  expect(await currentUser()).toMatchObject({ id: ari, role: 'admin' })
})

test('who may propose to switch a user off: a related person or the successor they named', async () => {
  const child = await addHousehold(household)
  await addAbleUser(child, { username: 'siti' })
  await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
  await addAbleUser(await addHousehold(), { username: 'asing' })

  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
  for (const name of ['asing', 'nobody', 'x!'])
    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeSwitch(' BUDI ', 'off')).rejects.toMatchObject(key('users.self'))
  await expect(proposeSwitch('siti', 'on')).rejects.toMatchObject(key('users.alreadySo'))
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.alreadyOpen'))
  expect(await asked()).toEqual([])
})

test('switching off asks everybody related to the person, without the proposer and the person', async () => {
  const parent = await addHousehold()
  const beside = await addHousehold(parent)
  await db.updateTable('households').set({ parent_id: parent }).where('id', '=', household).execute()
  const [ayu, dewi] = [await addAbleUser(parent), await addAbleUser(beside)]
  const siti = await addAbleUser(household, { username: 'siti' })
  await addUser(household)
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect(await asked()).toEqual([ayu, dewi].sort())
  const [request] = await requests()
  expect(request).toMatchObject({ subject_user_id: siti, household_id: household, once: siti })
  await everybodyApproves()
  expect(await user(siti)).toBeUndefined()
})

test('a person nobody is related to is switched off by their successor after 60 days, who does not bring them back', async () => {
  const jauh = await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
  await addTaxpayerOf(jauh, (await user(jauh))!.household_id)
  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
  await passDays(59)
  await settle()
  expect((await user(jauh))!.switched_off_at).toBeNull()
  await passDays(1)
  await settle()
  expect((await user(jauh))!.switched_off_at).not.toBeNull()

  // Nobody of that household can agree, and nobody else is asked.
  await expect(proposeSwitch('jauh', 'on')).rejects.toThrow(AccessDenied)
  const rini = await addAbleUser((await user(jauh))!.household_id, { role: 'manager' })
  expect(await proposeSwitch('jauh', 'on')).toEqual(waits)
  expect(await asked()).toEqual([rini])
  await everybodyApproves()
  // They had been in, so nobody becomes the one who makes their code.
  expect(await user(jauh)).toMatchObject({ switched_off_at: null, password_hash: 'set', added_by: null })
  await expect(makeSetupCode(jauh)).rejects.toThrow(AccessDenied)
})

test('switching on again asks the users of the household and nobody related to it', async () => {
  const child = await addHousehold(household)
  const ayu = await addAbleUser(child)
  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
  const joko = await addAbleUser(household)
  // Siti's stored role is admin, so Budi, who is one too, does not do it alone.
  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
  expect(await asked()).toEqual([joko])
  await everybodyApproves()
  expect((await user(siti))!.switched_off_at).toBeNull()
  expect(await events()).toEqual([['user_switched_on', null, siti, { household }]])

  // Somebody related proposes it, and only the household's own users are asked.
  await db.deleteFrom('access_request_people').execute()
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
  await signInAs(ayu)
  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
  expect(await asked()).toEqual([budi, joko].sort())
})

test('the only able user left in a household switches a former admin on alone', async () => {
  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
  await addAbleUser(await addHousehold(household))
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await switchedOff(siti)).toBe(false)
})

test('without an admin who can act adding a user asks the users of the household and nobody related to it', async () => {
  const joko = await addAbleUser(household)
  await addAbleUser(await addHousehold(household))
  await withoutAbleAdmin()
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
  expect(await asked()).toEqual([joko])
})

test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
  const joko = await addAbleUser(household)
  await withoutAbleAdmin()
  await proposeUser('Siti Contoh', 'siti')
  await everybodyApproves()
  const { id } = await named('siti')
  await sql`insert into test_notes (user_id) values (${id})`.execute(db)

  await signInAs(joko)
  for (const to of ['off', 'on'] as const) {
    await signInAs(joko)
    await db.deleteFrom('access_request_people').execute()
    await proposeSwitch('siti', to)
    await everybodyApproves()
  }
  expect(await user(id)).toMatchObject({ added_by: joko, switched_off_at: null })
  await signInAs(joko)
  await expect(finish('siti', await makeSetupCode(id))).rejects.toThrow('redirect to /')
  expect((await user(id))!.added_by).toBeNull()
})

test('a user whose sign-in the command on the server cleared stays without somebody who can make their code', async () => {
  const siti = await addUser(household, { username: 'siti' })
  await addTaxpayerOf(siti, household)
  await proposeSwitch('siti', 'off')
  await passDays(60)
  await settle()
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
})

test('an admin adds a member at once, whoever else is there, with the request made and closed', async () => {
  await addAbleUser(household)
  await addAbleUser(household, { role: 'manager' })
  expect(await proposeUser('Siti Contoh', 'siti')).toEqual(atOnce)
  const siti = await named('siti')
  expect(siti).toMatchObject({ household_id: household, added_by: budi, role: 'reader' })
  const [request] = await requests()
  expect(request).toMatchObject({ kind: 'user_add', proposer_user_id: budi, admin_decides: true, outcome: 'done' })
  expect(await asked()).toEqual([])
  const { rows } = await sql<{ kind: string; actor: string }>`
    select kind, actor_user_id as actor from access_events order by id`.execute(db)
  expect(rows).toEqual(['request_made', 'user_added', 'request_closed'].map((kind) => ({ kind, actor: budi })))
})

test('an admin switches a member off and on at once, which ends their sessions', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  await addAbleUser(household)
  await addTaxpayerOf(siti, household)
  await signInAs(siti)
  await signInAs(budi)
  expect(await proposeSwitch('siti', 'off')).toEqual(atOnce)
  expect(await user(siti)).toMatchObject({ switched_off_at: expect.any(Date), role: 'manager' })
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.alreadySo'))
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await switchedOff(siti)).toBe(false)
  expect(await asked()).toEqual([])
  expect(await events()).toEqual([
    ['user_switched_off', budi, siti, { household }],
    ['user_switched_on', budi, siti, { household }],
  ])
})

test('an admin alone closes an older request that waits for approvals, whoever made it', async () => {
  const siti = await addAbleUser(household, { username: 'siti' })
  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
  await addTaxpayerOf(siti, household)
  // Siti is an admin, so it waits, and then is none any more; nobody can act alone when Joko adds Ari.
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  await withoutAbleAdmin()
  await signInAs(joko)
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
  await setRoleOf(budi, 'admin')

  await signInAs(budi)
  expect(await proposeSwitch('siti', 'off')).toEqual(atOnce)
  expect(await proposeUser('Ari Lain', 'ari')).toEqual(atOnce)
  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
    ['user_off', 'lapsed'],
    ['user_add', 'lapsed'],
    ['user_off', 'done'],
    ['user_add', 'done'],
  ])
  expect(await switchedOff(siti)).toBe(true)
  expect(await named('ari')).toMatchObject({ display_name: 'Ari Lain' })
})

test('an objection holds for 60 days against an admin alone too, when the person is a member by now', async () => {
  const siti = await addAbleUser(household, { username: 'siti' })
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  await signInAs(siti)
  await object((await requests())[0].id)
  await setRoleOf(siti, 'manager')
  await signInAs(budi)
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
  expect(await switchedOff(siti)).toBe(false)
  expect(await requests()).toHaveLength(1)
})

test('an objection holds although the proposer was switched off before it', async () => {
  const siti = await addAbleUser(household, { username: 'siti' })
  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
  await addTaxpayerOf(joko, household)
  await signInAs(joko)
  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')]) await propose()
  await signInAs(budi)
  expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
  await signInAs(siti)
  for (const { id } of (await requests()).filter(({ subject_user_id }) => subject_user_id === siti)) await object(id)

  await signInAs(budi)
  for (const propose of [() => proposeSwitch('siti', 'off'), () => proposeRoleTake('siti')])
    await expect(propose()).rejects.toMatchObject(key('users.objectedLately'))
})

test('an older request that was objected to and is still open holds an admin alone up too', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  // As the rules before this one left it.
  await db
    .insertInto('access_requests')
    .values({
      kind: 'user_off',
      once: siti,
      subject_user_id: siti,
      household_id: household,
      proposer_user_id: budi,
      objected_at: new Date(),
    })
    .execute()
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.objectedLately'))
  expect(await switchedOff(siti)).toBe(false)
  expect((await requests()).map(({ closed_at }) => closed_at)).toEqual([null])
})

test('where an admin can act nobody else adds a user or switches a member off or on', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  const off = await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
  const child = await addHousehold(household)
  const others = [
    await addAbleUser(household, { role: 'manager' }),
    await addAbleUser(household, { role: 'reader' }),
    // An admin, but of a related household; and somebody named as the successor.
    await addAbleUser(child),
    await addAbleUser(await addHousehold()),
  ]
  await db.updateTable('users').set({ successor_user_id: others[3] }).where('id', 'in', [siti, off]).execute()
  for (const other of others) {
    await signInAs(other)
    await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
    await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.adminOnly'))
  }
  for (const other of others.slice(0, 2)) {
    await signInAs(other)
    await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
  }
  // An admin of a household that is not related learns nothing.
  await signInAs(await addAbleUser(await addHousehold()))
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.notFound'))
  expect(await requests()).toEqual([])
  expect([await switchedOff(siti), await switchedOff(off)]).toEqual([false, true])
})

test.each([
  ['has no password', { password_hash: null }],
  ['is switched off while the other cannot sign in', { switched_off_at: new Date() }],
])('an admin who %s leaves the household to approvals', async (_, changes) => {
  await addAdminWhoIsAway(household)
  const joko = await addAbleUser(household, { role: 'manager' })
  await addAbleUser(household, { username: 'siti', role: 'manager' })
  await db.updateTable('users').set(changes).where('id', '=', budi).execute()
  await signInAs(joko)
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual(waits)
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect((await requests()).map(({ admin_decides }) => admin_decides)).toEqual([false, false])
})

test('an admin switches another admin off by approval only, on day 14 at the earliest', async () => {
  const siti = await addAbleUser(household, { username: 'siti' })
  await addTaxpayerOf(siti, household)
  const joko = await addAbleUser(household, { role: 'reader' })
  expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  expect(await asked()).toEqual([joko])
  await signInAs(joko)
  await answer((await requests())[0].id, 'approve')
  await passDays(13)
  await settle()
  expect(await switchedOff(siti)).toBe(false)
  await passDays(1)
  await settle()
  expect(await switchedOff(siti)).toBe(true)
  // Switching the former admin on again is no step for an admin alone either.
  await signInAs(budi)
  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
})

test('somebody who was switched off or lost the role and still has a session open does nothing alone', async () => {
  await addAbleUser(household, { username: 'siti', role: 'manager' })
  await addAbleUser(household)
  await setRoleOf(budi, 'manager')
  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toMatchObject(key('users.adminOnly'))
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
  await db.updateTable('users').set({ switched_off_at: new Date(), role: 'admin' }).where('id', '=', budi).execute()
  await expect(proposeUser('Ari Contoh', 'ari')).rejects.toThrow('redirect to /sign-in')
  expect(await requests()).toEqual([])
})

test.each([
  ['adds a user', () => proposeUser('Ari Contoh', 'ari')],
  ['switches a member off', () => proposeSwitch('siti', 'off')],
])('an admin who loses the role at the moment they %s is refused', async (_, act) => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  await addAbleUser(household)
  let acting
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
    await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
    acting = expect(act()).rejects.toMatchObject(key('users.adminOnly'))
    // Without the lock it would end here, having counted Budi.
    await Promise.race([acting, connectionsWait(1)])
  })
  await acting
  expect(await requests()).toEqual([])
  expect(await switchedOff(siti)).toBe(false)
})

test('a member who becomes an admin at that moment is not switched off by another admin alone', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  let switching
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', siti).execute()
    switching = proposeSwitch('siti', 'off')
    await connectionsWait(1)
  })
  expect(await switching).toEqual(waits)
  expect(await user(siti)).toMatchObject({ switched_off_at: null, role: 'admin' })
})

test('a second admin sees the new user and makes a code, and nobody makes one for a user who has set up', async () => {
  const joko = await addAbleUser(household)
  await addUser(household, { username: 'cleared', role: 'reader' })
  await addUser(await addHousehold(household), { username: 'lain', added_by: joko })
  await addUser(household, { username: 'pergi', added_by: joko, switched_off_at: new Date() })
  await proposeUser('Siti Contoh', 'siti')
  const { id } = await named('siti')

  await signInAs(joko)
  // Lain is of another household, so not even Joko, who added them, makes their code.
  expect((await newUsers()).map(({ username }) => username)).toEqual(['siti'])
  await expect(makeSetupCode((await named('lain')).id)).rejects.toThrow(AccessDenied)
  await signInAs(budi)
  expect((await newUsers()).map(({ username }) => username)).toEqual(['siti'])
  await signInAs(joko)
  const code = await makeSetupCode(id)
  await signInAs(budi)
  // Whose code the command on the server cleared, a user of another household, one who is switched off: none is a new user here.
  for (const name of ['cleared', 'lain', 'pergi'])
    await expect(makeSetupCode((await named(name)).id)).rejects.toThrow(AccessDenied)
  await expect(finish('siti', code)).rejects.toThrow('redirect to /')
  for (const admin of [budi, joko]) {
    await signInAs(admin)
    await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
  }
})

describe('whoever added a user and then leaves the household', () => {
  let siti: string
  let second: string
  beforeEach(async () => {
    second = await addAbleUser(household, { username: 'joko' })
    await proposeUser('Siti Contoh', 'siti')
    siti = (await named('siti')).id
  })
  const noCode = async (code: string) => {
    expect(await user(siti)).toMatchObject({ setup_code_hash: null, setup_code_expires_at: null, added_by: budi })
    expect(await finish('siti', code)).toEqual({ ok: false, error: 'invalid' })
    await signInAs(budi)
    expect(await newUsers()).toEqual([])
    await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
  }

  const joinAnother = async () => {
    const tuti = await addAbleUser(await addHousehold(), { username: 'tuti' })
    await proposeJoin('tuti')
    const joining = (await requests()).find(({ kind }) => kind === 'household_join')!
    await signInAs(tuti)
    await answer(joining.id, 'approve')
    expect((await user(joining.proposer_user_id!))!.household_id).not.toBe(household)
  }
  const ways = [
    ['start one of their own', () => startHousehold('Rumah Baru', 'ID')],
    ['join another', joinAnother],
  ] as const
  // An admin alone switches off no other admin, so the one who made the code has lost the role since.
  const switchOffTheMaker = async () => {
    await db.updateTable('users').set({ role: 'manager' }).where('id', '=', second).execute()
    await signInAs(budi)
    expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
  }

  test.each(ways)('takes the code along when they %s', async (_, leave) => {
    const code = await makeSetupCode(siti)
    await leave()
    await noCode(code)
  })

  test.each([...ways, ['are switched off', switchOffTheMaker] as const])(
    'takes along a code they made for a user another admin added, when they %s',
    async (_, leave) => {
      const there = await addHousehold(household)
      const theirs = { setup_code_hash: Buffer.from('kept'), setup_code_expires_at: new Date(Date.now() + 60_000) }
      const lain = await addUser(there, { username: 'lain', added_by: await addAbleUser(there), ...theirs })
      await signInAs(second)
      const code = await makeSetupCode(siti)
      await leave()
      expect(await finish('siti', code)).toEqual({ ok: false, error: 'invalid' })
      expect(await user(lain)).toMatchObject(theirs)
      await signInAs(budi)
      await expect(finish('siti', await makeSetupCode(siti))).rejects.toThrow('redirect to /')
    }
  )

  test('makes no code at that moment', async () => {
    let making
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
      const away = { household_id: await addHousehold() }
      await trx.updateTable('users').set(away).where('id', '=', budi).execute()
      making = expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
      // Without the lock it would end here, having found Budi in the household.
      await Promise.race([making, connectionsWait(1)])
    })
    await making
    expect((await user(siti))!.setup_code_hash).toBeNull()
  })
})

describe('joining a household that has admins', () => {
  let there: string
  let tuti: string
  let wati: string
  beforeEach(async () => {
    there = await addHousehold(household)
    tuti = await addAbleUser(there, { username: 'tuti' })
    wati = await addAbleUser(there)
    await addAbleUser(there, { role: 'manager' })
    expect(await proposeJoin('tuti')).toEqual(waits)
  })
  const joining = async () => (await requests())[0]

  test('asks them only, and one of them lets the user in at once, who only reads there', async () => {
    expect(await asked()).toEqual([tuti, wati].sort())
    await signInAs(wati)
    await answer((await joining()).id, 'approve')
    expect(await joining()).toMatchObject({ admin_decides: true, outcome: 'done' })
    expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
  })

  test('one refusal ends it', async () => {
    await signInAs(tuti)
    await answer((await joining()).id, 'refuse')
    await signInAs(wati)
    await expect(answer((await joining()).id, 'approve')).rejects.toMatchObject(key('requests.closed'))
    expect((await joining()).outcome).toBe('refused')
    expect((await user(budi))!.household_id).toBe(household)
  })

  test('the answer of somebody who is no admin of it any more does not count', async () => {
    await setRoleOf(tuti, 'manager')
    await signInAs(tuti)
    await answer((await joining()).id, 'approve')
    expect((await joining()).outcome).toBeNull()
    expect((await user(budi))!.household_id).toBe(household)
    // The admin of another household by now, so not an admin of this one. Nobody here becomes one instead.
    await addAdminWhoIsAway(there)
    await db.updateTable('users').set({ household_id: household }).where('id', '=', wati).execute()
    await signInAs(wati)
    await answer((await joining()).id, 'approve')
    expect((await joining()).outcome).toBe('lapsed')
    expect((await user(budi))!.household_id).toBe(household)
  })

  test('of an approval and a refusal at the same moment the first one holds', async () => {
    const { id } = await joining()
    const calls = await db.transaction().execute(async (trx) => {
      await trx.selectFrom('access_requests').select('id').where('id', '=', id).forUpdate().execute()
      await signInAs(tuti)
      const first = answer(id, 'refuse')
      await connectionsWait(1)
      await signInAs(wati)
      const both = Promise.allSettled([first, answer(id, 'approve')])
      await connectionsWait(2)
      return { both }
    })
    expect(await calls.both).toMatchObject([
      { status: 'fulfilled' },
      { status: 'rejected', reason: key('requests.closed') },
    ])
    expect((await user(budi))!.household_id).toBe(household)
  })

  test('unanswered for 14 days it lapses', async () => {
    await passDays(14)
    await settle()
    expect((await joining()).outcome).toBe('lapsed')
  })
})

describe('taking the admin role away', () => {
  let siti: string
  let joko: string
  beforeEach(async () => {
    siti = await addAbleUser(household, { username: 'siti' })
    joko = await addAbleUser(household, { username: 'joko', role: 'reader' })
  })

  test('goes by the approval of related people, and leaves a member who manages', async () => {
    await signInAs(joko)
    expect(await proposeRoleTake('siti')).toEqual(waits)
    const [request] = await requests()
    expect(request).toMatchObject({ kind: 'role_take', admin_decides: false, once: siti, household_id: household })
    expect(await asked()).toEqual([budi])
    await signInAs(budi)
    await answer(request.id, 'approve')
    await passDays(13)
    await settle()
    expect((await user(siti))!.role).toBe('admin')
    await passDays(1)
    await settle()
    expect((await user(siti))!.role).toBe('manager')
    expect(await events()).toEqual([['role_set', null, siti, { household, role: 'manager' }]])
  })

  test('an admin alone does not take it from another admin', async () => {
    expect(await proposeRoleTake('siti')).toEqual(waits)
    expect(await asked()).toEqual([joko])
    expect((await user(siti))!.role).toBe('admin')
  })

  test('is refused for a member, for a user who is switched off, for the only admin and by a stranger', async () => {
    await expect(proposeRoleTake('joko')).rejects.toMatchObject(key('users.notAdmin'))
    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('users.self'))
    await signInAs(await addAbleUser(await addHousehold()))
    for (const name of ['siti', 'nobody'])
      await expect(proposeRoleTake(name)).rejects.toMatchObject(key('users.notFound'))
    await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', siti).execute()
    await signInAs(joko)
    await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.notAdmin'))
    await expect(proposeRoleTake('budi')).rejects.toMatchObject(key('role.lastAdmin'))
    expect(await requests()).toEqual([])
  })

  test('the successor the person named may propose it', async () => {
    const heir = await addAbleUser(await addHousehold())
    await db.updateTable('users').set({ successor_user_id: heir }).where('id', '=', siti).execute()
    await signInAs(heir)
    expect(await proposeRoleTake('siti')).toEqual(waits)
  })

  test('the person sees it, their objection ends it at once, and it is not proposed again for 60 days', async () => {
    await signInAs(joko)
    await proposeRoleTake('siti')
    const [{ id }] = await requests()
    await signInAs(budi)
    await answer(id, 'approve')
    await signInAs(siti)
    expect(await openRequests()).toMatchObject([{ kind: 'role_take', role: 'subject', approvals: { approved: 1 } }])
    await object(id)
    expect((await requests())[0].outcome).toBe('objected')
    for (const proposer of [joko, budi]) {
      await signInAs(proposer)
      await expect(proposeRoleTake('siti')).rejects.toMatchObject(key('users.objectedLately'))
    }
    // The other step against the same person is another one.
    expect(await proposeSwitch('siti', 'off')).toEqual(waits)
  })

  test('unanswered it takes effect after 60 days, and the page tells that day', async () => {
    await signInAs(joko)
    await proposeRoleTake('siti')
    await passDays(59)
    await settle()
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    expect(await openRequests()).toMatchObject([{ kind: 'role_take', approvals: null, until: tomorrow }])
    expect((await user(siti))!.role).toBe('admin')
    await passDays(1)
    await settle()
    expect((await user(siti))!.role).toBe('manager')
  })

  test('lapses when the person has become the only admin, so of two against each other one stays', async () => {
    expect(await proposeRoleTake('siti')).toEqual(waits)
    await signInAs(siti)
    expect(await proposeRoleTake('budi')).toEqual(waits)
    await passDays(60)
    await settle()
    expect((await requests()).map(({ outcome }) => outcome)).toEqual(['done', 'lapsed'])
    expect([(await user(budi))!.role, (await user(siti))!.role]).toEqual(['admin', 'manager'])
  })

  test('does not count an admin who gives up the role at that moment', async () => {
    await signInAs(joko)
    await proposeRoleTake('siti')
    await passDays(60)
    let settling
    await db.transaction().execute(async (trx) => {
      await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
      await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', budi).execute()
      settling = settle()
      // Without the lock it would end here, having counted Budi.
      await Promise.race([settling, connectionsWait(1)])
    })
    await settling
    expect((await user(siti))!.role).toBe('admin')
    expect((await requests())[0].outcome).toBe('lapsed')
  })
})

test('starting a household moves the user and their own record, and nothing else', async () => {
  await addAbleUser(household)
  const self = await addTaxpayerOf(budi, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const shop = await addTaxpayerOf(budi, household, 'Toko Contoh')

  await startHousehold(' Rumah Baru ', 'AU')
  const started = await db
    .selectFrom('households')
    .selectAll()
    .where('name', '=', 'Rumah Baru')
    .executeTakeFirstOrThrow()
  expect(started).toMatchObject({ country: 'AU', parent_id: household })
  expect(await user(budi)).toMatchObject({ household_id: started.id, role: 'admin' })
  const taxpayers = await db.selectFrom('taxpayers').select(['id', 'household_id']).execute()
  expect(new Map(taxpayers.map(({ id, household_id }) => [id, household_id]))).toEqual(
    new Map([
      [self, started.id],
      [shop, household],
    ])
  )
  const detail = { household: started.id, from: household }
  expect(await events()).toEqual([
    ['household_started', budi, budi, detail],
    ['user_moved', budi, budi, detail],
  ])
  // Now alone in a household of their own.
  await expect(startHousehold('Rumah Lain', 'ID')).rejects.toMatchObject(key('move.alone'))
})

test('nobody starts a household alone, without a name or in a country that is not offered', async () => {
  await addUser(household)
  await expect(startHousehold('Rumah Baru', 'ID')).rejects.toMatchObject(key('move.alone'))
  await expect(startHousehold(' ', 'ID')).rejects.toMatchObject(key('taxpayers.nameLength'))
  await expect(startHousehold('Rumah Baru', 'XX')).rejects.toThrow(AccessDenied)
  expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(1)
})

test('of two who leave their household at once, one stays', async () => {
  const siti = await addAbleUser(household)
  // The events are held, so neither call commits before the other has looked at who else is left.
  const calls = await db.transaction().execute(async (trx) => {
    await sql`lock table access_events in share mode`.execute(trx)
    const first = startHousehold('Rumah Satu', 'ID')
    await connectionsWait(1)
    await signInAs(siti)
    const both = Promise.allSettled([first, startHousehold('Rumah Dua', 'ID')])
    await connectionsWait(2)
    return { both }
  })
  expect((await calls.both).map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
})

test('of two calls by one user at once, one starts a household', async () => {
  await addAbleUser(household)
  // The events are held, so the second call starts before the first has committed the move.
  const calls = await db.transaction().execute(async (trx) => {
    await sql`lock table access_events in share mode`.execute(trx)
    const first = startHousehold('Rumah Satu', 'ID')
    await connectionsWait(1)
    const both = Promise.allSettled([first, startHousehold('Rumah Dua', 'ID')])
    await connectionsWait(2)
    return { both }
  })
  expect(await calls.both).toMatchObject([{ status: 'fulfilled' }, { status: 'rejected', reason: key('move.alone') }])
  expect(await db.selectFrom('households').selectAll().execute()).toHaveLength(2)
})

test('joining a household without an admin who can act asks its own users and nobody related to it, and they let the user move', async () => {
  const parent = await addHousehold()
  const there = await addHousehold(parent)
  for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
  const self = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const tuti = await addAbleUser(there, { username: 'tuti', role: 'manager' })
  const tono = await addAbleUser(there, { role: 'reader' })
  await addUser(there, { username: 'baru' })
  await addUser(household, { username: 'siti' })

  await expect(proposeJoin('baru')).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeJoin('budi')).rejects.toMatchObject(key('users.self'))
  await db.updateTable('users').set({ password_hash: 'set' }).where('username', '=', 'siti').execute()
  await expect(proposeJoin('siti')).rejects.toMatchObject(key('move.sameHousehold'))
  expect(await proposeJoin('Tuti')).toEqual(waits)
  expect(await asked()).toEqual([tuti, tono].sort())

  await everybodyApproves()
  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
  const { household_id } = await db
    .selectFrom('taxpayers')
    .select('household_id')
    .where('id', '=', self)
    .executeTakeFirstOrThrow()
  expect(household_id).toBe(there)
})

test('the only admin moves away only when nobody who can sign in is left behind', async () => {
  const there = await addHousehold()
  const tuti = await addAbleUser(there, { username: 'tuti' })
  const siti = await addAbleUser(household, { role: 'manager' })
  const lastAdmin = key('role.lastAdmin')
  await expect(proposeJoin('tuti')).rejects.toMatchObject(lastAdmin)
  await expect(startHousehold('Rumah Baru', 'ID')).rejects.toMatchObject(lastAdmin)
  expect(await requests()).toEqual([])

  // A second admin was there when it was proposed, and is none when it is carried out.
  await setRoleOf(siti, 'admin')
  expect(await proposeJoin('tuti')).toEqual(waits)
  await setRoleOf(siti, 'manager')
  await everybodyApproves()
  expect((await requests())[0].outcome).toBe('lapsed')
  expect(await user(budi)).toMatchObject({ household_id: household, role: 'admin' })

  // A member who is no admin goes, and so does the admin who is then alone.
  await signInAs(siti)
  await startHousehold('Rumah Siti', 'ID')
  expect((await user(siti))!.role).toBe('admin')
  await signInAs(budi)
  expect(await proposeJoin('tuti')).toEqual(waits)
  await signInAs(tuti)
  await answer((await requests())[1].id, 'approve')
  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
})

test('an admin stays when the other one gives up the role at the moment of the move', async () => {
  await addAbleUser(await addHousehold(), { username: 'tuti' })
  const siti = await addAbleUser(household)
  expect(await proposeJoin('tuti')).toEqual(waits)
  let moving
  await db.transaction().execute(async (trx) => {
    await trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()
    await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', siti).execute()
    moving = everybodyApproves()
    // Without the lock it would end here, having counted Siti.
    await Promise.race([moving, connectionsWait(1)])
  })
  await moving
  expect((await requests())[0].outcome).toBe('lapsed')
  expect(await user(budi)).toMatchObject({ household_id: household, role: 'admin' })
})

test('whoever moved away from the household joined no longer lets somebody in', async () => {
  const there = await addHousehold()
  const tuti = await addAbleUser(there, { username: 'tuti' })
  const tono = await addAbleUser(there)
  await proposeJoin('tuti')
  await db
    .updateTable('users')
    .set({ household_id: await addHousehold() })
    .where('id', '=', tono)
    .execute()
  const [{ id }] = await requests()
  await signInAs(tono)
  await answer(id, 'approve')
  await signInAs(tuti)
  expect((await openRequests())[0].approvals).toEqual({ approved: 0, needed: 1 })

  // Nobody of the household has answered in time, so the approval of somebody who left it lets nobody in.
  await passDays(14)
  await settle()
  expect((await requests())[0].outcome).toBe('lapsed')
  expect((await user(budi))!.household_id).toBe(household)

  await signInAs(budi)
  await proposeJoin('tuti')
  await signInAs(tuti)
  await answer((await requests())[1].id, 'approve')
  await passDays(14)
  await settle()
  expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
})

test('joining a household that is gone lapses', async () => {
  const there = await addHousehold()
  const tuti = await addAbleUser(there, { username: 'tuti' })
  await proposeJoin('tuti')
  await db.updateTable('users').set({ household_id: household }).where('id', '=', tuti).execute()
  await db.deleteFrom('households').where('id', '=', there).execute()
  await everybodyApproves()
  expect((await requests())[0].outcome).toBe('lapsed')
  expect((await user(budi))!.household_id).toBe(household)
})

test('an empty household is deleted when the others related to it approve', async () => {
  const empty = await addHousehold(household)
  await expect(proposeDeletion(empty)).rejects.toMatchObject(key('requests.nobody'))
  expect(await requests()).toEqual([])

  const siti = await addAbleUser(household)
  expect(await proposeDeletion(empty)).toEqual(waits)
  expect(await asked()).toEqual([siti])
  await everybodyApproves()
  expect((await db.selectFrom('households').select('id').execute()).map(({ id }) => id)).toEqual([household])
  expect(await events()).toEqual([['household_deleted', siti, null, { household: empty }]])
})

test('a household is not deleted while anything refers to it, nor by somebody unrelated', async () => {
  await addAbleUser(household)
  const inUse = [await addHousehold(household), await addHousehold(household), await addHousehold(household), household]
  await addUser(inUse[0], { switched_off_at: new Date() })
  await addTaxpayerOf(budi, inUse[1])
  await sql`insert into test_notes (household_id) values (${inUse[2]})`.execute(db)
  for (const id of inUse) await expect(proposeDeletion(id)).rejects.toMatchObject(key('households.inUse'))
  for (const id of [await addHousehold(), randomUUID(), 'x'])
    await expect(proposeDeletion(id)).rejects.toThrow(AccessDenied)
  expect(await requests()).toEqual([])
})

test('a deletion lapses when something came to refer to the household meanwhile', async () => {
  await addAbleUser(household)
  const empty = await addHousehold(household)
  await proposeDeletion(empty)
  await addTaxpayerOf(budi, empty)
  await everybodyApproves()
  expect((await requests())[0].outcome).toBe('lapsed')
})

test('nobody signed in proposes anything', async () => {
  newBrowser()
  for (const act of [
    () => proposeUser('Siti Contoh', 'siti'),
    () => proposeSwitch('budi', 'off'),
    () => proposeRoleTake('budi'),
    () => proposeJoin('budi'),
    () => proposeDeletion(household),
    () => startHousehold('Rumah Baru', 'ID'),
    () => makeSetupCode(budi),
    () => nameSuccessor('budi'),
    newUsers,
  ])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

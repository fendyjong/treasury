import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomBytes, randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { AccessDenied } from './check'
import {
  makeSetupCode,
  newUsers,
  proposeDeletion,
  proposeJoin,
  proposeSwitch,
  proposeUser,
  startHousehold,
} from './request-kinds'
import { answer, openRequests, settle, type Proposed } from './requests'
import { finishSetup } from './sign-in'
import { nameSuccessor } from './succession'
import {
  addAbleUser,
  addHousehold,
  addTaxpayerOf,
  addUser,
  connectionsWait,
  newBrowser,
  passDays,
  signInAs,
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

test('alone, a user adds another at once, and with a second one it waits', async () => {
  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
  const siti = await named('siti')
  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
  expect(await events()).toEqual([['user_added', budi, siti.id, { household }]])

  // Siti has not set up, so she cannot be asked yet.
  expect(await proposeUser('Joko Contoh', 'joko')).toEqual(atOnce)
  await db.updateTable('users').set({ password_hash: 'set' }).execute()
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

  const other = await addAbleUser(household)
  await signInAs(other)
  expect(await newUsers()).toEqual([])
  for (const none of [id, 'x', randomUUID()]) await expect(makeSetupCode(none)).rejects.toThrow(AccessDenied)

  expect(await finish('siti', first)).toEqual({ ok: false, error: 'invalid' })
  await expect(finish('siti', second)).rejects.toThrow('redirect to /')
  await signInAs(budi)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(id)).rejects.toThrow(AccessDenied)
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

test('a person nobody is related to is switched off by their successor after 60 days, and on again at once', async () => {
  const jauh = await addAbleUser(await addHousehold(), { username: 'jauh', successor_user_id: budi })
  await addTaxpayerOf(jauh, (await user(jauh))!.household_id)
  expect(await proposeSwitch('jauh', 'off')).toEqual(waits)
  await passDays(59)
  await settle()
  expect((await user(jauh))!.switched_off_at).toBeNull()
  await passDays(1)
  await settle()
  expect((await user(jauh))!.switched_off_at).not.toBeNull()

  expect(await proposeSwitch('jauh', 'on')).toEqual(atOnce)
  // They had been in, so nobody becomes the one who makes their code.
  expect(await user(jauh)).toMatchObject({ switched_off_at: null, password_hash: 'set', added_by: null })
  await expect(makeSetupCode(jauh)).rejects.toThrow(AccessDenied)
})

test('switching on again asks as adding does', async () => {
  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
  const joko = await addAbleUser(household)
  expect(await proposeSwitch('siti', 'on')).toEqual(waits)
  expect(await asked()).toEqual([joko])
  await everybodyApproves()
  expect((await user(siti))!.switched_off_at).toBeNull()
  expect(await events()).toEqual([['user_switched_on', null, siti, { household }]])
})

test('a user who never set up and has a record goes off, on again, and gets the code of the new proposer', async () => {
  const joko = await addAbleUser(household)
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

test('a user whose sign-in the administrator cleared stays without somebody who can make their code', async () => {
  const siti = await addUser(household, { username: 'siti' })
  await addTaxpayerOf(siti, household)
  await proposeSwitch('siti', 'off')
  await passDays(60)
  await settle()
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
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

test('joining asks the users of the other household and nobody related to it, and they let the user move', async () => {
  const parent = await addHousehold()
  const there = await addHousehold(parent)
  for (const related of [parent, await addHousehold(parent), await addHousehold(there)]) await addAbleUser(related)
  const self = await addTaxpayerOf(budi, household)
  await db.updateTable('taxpayers').set({ is_self: true }).execute()
  const tuti = await addAbleUser(there, { username: 'tuti' })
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
  const setRoleOf = (id: string, role: string) => db.updateTable('users').set({ role }).where('id', '=', id).execute()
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
  await passDays(14)
  await settle()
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
    () => proposeJoin('budi'),
    () => proposeDeletion(household),
    () => startHousehold('Rumah Baru', 'ID'),
    () => makeSetupCode(budi),
    () => nameSuccessor('budi'),
    newUsers,
  ])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

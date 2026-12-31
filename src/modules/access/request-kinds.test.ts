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
  proposeServerAdmin,
  proposeSwitch,
  proposeUser,
  startHousehold,
  steps,
} from './request-kinds'
import { answer, CannotCarryOut, openRequests, settle, type Proposed } from './requests'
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

test('while no admin can sign in, nobody is added, switched off or on, or let in, and no member becomes admin', async () => {
  const joko = await addAbleUser(household, { username: 'joko', role: 'manager' })
  await addAbleUser(household, { username: 'siti', role: 'reader' })
  await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
  const jauh = await addAbleUser(await addHousehold())
  await db.updateTable('users').set({ password_hash: null }).where('id', '=', budi).execute()
  await signInAs(joko)
  for (const act of [
    () => proposeUser('Ari Contoh', 'ari'),
    () => proposeSwitch('siti', 'off'),
    () => proposeSwitch('pergi', 'on'),
  ])
    await expect(act()).rejects.toMatchObject(key('users.adminOnly'))
  await signInAs(jauh)
  await expect(proposeJoin('joko')).rejects.toMatchObject(key('requests.nobody'))
  expect(await requests()).toEqual([])
  expect((await user(joko))!.role).toBe('manager')
})

test('a user is not added with a bad or a taken name, and nothing is stored', async () => {
  await expect(proposeUser('  ', 'siti')).rejects.toMatchObject(key('taxpayers.nameLength'))
  await expect(proposeUser('Siti Contoh', 'si ti')).rejects.toMatchObject(key('users.usernameInvalid'))
  await expect(proposeUser('Siti Contoh', 'Budi')).rejects.toMatchObject(key('users.usernameTaken'))
  expect(await requests()).toEqual([])
})

test('a user name that another household takes at that moment is refused, and nothing is stored', async () => {
  const elsewhere = await addHousehold()
  let adding
  await db.transaction().execute(async (trx) => {
    const siti = { username: 'siti', display_name: 'Siti Lain', household_id: elsewhere, role: 'admin' }
    await trx.insertInto('users').values(siti).execute()
    adding = expect(proposeUser('Siti Contoh', 'siti')).rejects.toMatchObject(key('users.usernameTaken'))
    await connectionsWait(1)
  })
  await adding
  expect((await named('siti')).household_id).toBe(elsewhere)
  expect(await requests()).toEqual([])
  expect(await events()).toEqual([])
})

test('the code of an admin finishes the setup, a second one replaces it, and nobody else makes one', async () => {
  await proposeUser('Siti Contoh', 'siti')
  const { id } = await named('siti')
  expect(await newUsers()).toEqual([{ id, username: 'siti', name: 'Siti Contoh' }])
  const first = await makeSetupCode(id)
  const second = await makeSetupCode(id)
  expect(JSON.stringify(await events())).not.toContain(second)
  expect((await events()).slice(1)).toEqual(Array(2).fill(['setup_code_made', budi, id, null]))

  const others = [await addAbleUser(household, { role: 'manager' }), await addAbleUser(await addHousehold(household))]
  // Whoever added the user makes no code either, once they are no admin.
  await db.updateTable('users').set({ added_by: others[0] }).where('id', '=', id).execute()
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

test('somebody who was an admin comes back as a member who manages', async () => {
  const siti = await addAbleUser(household, { username: 'siti', switched_off_at: new Date() })
  await addAbleUser(household)
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await user(siti)).toMatchObject({ switched_off_at: null, role: 'manager', password_hash: 'set' })
  expect(await events()).toEqual([
    ['user_switched_on', budi, siti, { household }],
    ['role_set', budi, siti, { household, role: 'manager' }],
  ])
})

test('a user who never set up and has a record goes off, on again, and gets a code from any admin', async () => {
  const joko = await addAbleUser(household)
  await proposeUser('Siti Contoh', 'siti')
  const { id } = await named('siti')
  await sql`insert into test_notes (user_id) values (${id})`.execute(db)

  await signInAs(joko)
  for (const to of ['off', 'on'] as const) expect(await proposeSwitch('siti', to)).toEqual(atOnce)
  expect(await user(id)).toMatchObject({ switched_off_at: null, role: 'reader' })
  await expect(finish('siti', await makeSetupCode(id))).rejects.toThrow('redirect to /')
  expect((await user(id))!.added_by).toBeNull()
})

test('a user whose sign-in the command on the server cleared stays without somebody who can make their code', async () => {
  const siti = await addUser(household, { username: 'siti', role: 'reader' })
  await addTaxpayerOf(siti, household)
  await proposeSwitch('siti', 'off')
  expect(await proposeSwitch('siti', 'on')).toEqual(atOnce)
  expect(await newUsers()).toEqual([])
  await expect(makeSetupCode(siti)).rejects.toThrow(AccessDenied)
})

test('an admin adds a member at once, whoever else is there, with the request made and closed', async () => {
  await addAbleUser(household)
  await addAbleUser(household, { role: 'manager' })
  expect(await proposeUser(' Siti Contoh ', ' SITI ')).toEqual(atOnce)
  const siti = await named('siti')
  expect(siti).toMatchObject({ display_name: 'Siti Contoh', household_id: household, added_by: budi, role: 'reader' })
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

test('nobody but an admin of the household adds a user or switches a member off or on', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  const off = await addAbleUser(household, { username: 'pergi', role: 'reader', switched_off_at: new Date() })
  const successor = await addAbleUser(await addHousehold())
  await db.updateTable('users').set({ successor_user_id: successor }).where('id', 'in', [siti, off]).execute()
  for (const role of ['manager', 'reader']) {
    await signInAs(await addAbleUser(household, { role }))
    await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.adminOnly'))
    await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.adminOnly'))
    // Not even whether a user name is taken.
    for (const name of ['ari', 'budi'])
      await expect(proposeUser('Ari Contoh', name)).rejects.toMatchObject(key('users.adminOnly'))
  }
  // Admins too, but of a household that comes from this one, of one that is not related, and named as the successor.
  for (const other of [
    await addAbleUser(await addHousehold(household)),
    await addAbleUser(await addHousehold()),
    successor,
  ]) {
    await signInAs(other)
    await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.notFound'))
    await expect(proposeSwitch('pergi', 'on')).rejects.toMatchObject(key('users.notFound'))
  }
  expect(await requests()).toEqual([])
  expect([await switchedOff(siti), await switchedOff(off)]).toEqual([false, true])
})

test('an admin is told of a name that is unknown, their own, or switched that way already', async () => {
  await addAbleUser(household, { username: 'siti', role: 'manager' })
  for (const name of ['nobody', 'x!'])
    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeSwitch(' BUDI ', 'off')).rejects.toMatchObject(key('users.self'))
  await expect(proposeSwitch('siti', 'on')).rejects.toMatchObject(key('users.alreadySo'))
  expect(await requests()).toEqual([])
})

test('an admin does not switch another admin off, able to sign in or not', async () => {
  const siti = await addAbleUser(household, { username: 'siti' })
  const joko = await addUser(household, { username: 'joko' })
  for (const name of ['siti', 'joko'])
    await expect(proposeSwitch(name, 'off')).rejects.toMatchObject(key('users.byServerAdmin'))
  expect(await requests()).toEqual([])
  expect([await switchedOff(siti), await switchedOff(joko)]).toEqual([false, false])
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

test('a member who becomes an admin at that moment is not switched off', async () => {
  const siti = await addAbleUser(household, { username: 'siti', role: 'manager' })
  let switching
  await db.transaction().execute(async (trx) => {
    await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', siti).execute()
    switching = expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(key('users.byServerAdmin'))
    await connectionsWait(1)
  })
  await switching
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
  // An admin switches off no other admin, so the one who made the code has lost the role since.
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
    const self = await addTaxpayerOf(budi, household)
    await db.updateTable('taxpayers').set({ is_self: true }).execute()
    expect(await asked()).toEqual([tuti, wati].sort())
    await signInAs(wati)
    await answer((await joining()).id, 'approve')
    expect(await joining()).toMatchObject({ admin_decides: true, outcome: 'done' })
    expect(await user(budi)).toMatchObject({ household_id: there, role: 'reader' })
    const own = db.selectFrom('taxpayers').select('household_id').where('id', '=', self)
    expect(await own.executeTakeFirstOrThrow()).toEqual({ household_id: there })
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

test('nobody asks to join by a name that is unknown, cannot sign in, is their own or of their household', async () => {
  await addUser(await addHousehold(), { username: 'baru' })
  await addAbleUser(household, { username: 'siti' })
  for (const name of ['nobody', 'baru']) await expect(proposeJoin(name)).rejects.toMatchObject(key('users.notFound'))
  await expect(proposeJoin('budi')).rejects.toMatchObject(key('users.self'))
  await expect(proposeJoin('siti')).rejects.toMatchObject(key('move.sameHousehold'))
  expect(await requests()).toEqual([])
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

describe('a vote about a server admin', () => {
  let ani: string
  let joko: string
  let homes: string[]
  let tuti: string
  let wati: string
  let rina: string

  // Ani has the mark and is, like Joko, a member of Budi's household. The other three are admins of a household each.
  beforeEach(async () => {
    ani = await addAbleUser(household, { username: 'ani', role: 'reader', server_admin: true })
    joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role: 'manager' })
    homes = [await addHousehold(), await addHousehold(household), await addHousehold()]
    tuti = await addAbleUser(homes[0], { username: 'tuti' })
    wati = await addAbleUser(homes[1], { username: 'wati' })
    rina = await addAbleUser(homes[2], { username: 'rina' })
  })

  const set = (id: string, values: object) => db.updateTable('users').set(values).where('id', '=', id).execute()
  const marked = async () =>
    (await db.selectFrom('users').select('id').where('server_admin', '=', true).execute()).map(({ id }) => id).sort()
  const vote = async () => (await requests()).at(-1)!
  const approve = async (...people: string[]) => {
    const { id } = await vote()
    for (const person of people) {
      await signInAs(person)
      await answer(id, 'approve')
    }
  }
  const sevenDays = async () => {
    await passDays(7)
    await settle()
  }

  test('an admin or a server admin proposes one, and nobody else, signed out or switched off', async () => {
    for (const to of ['name', 'take'] as const) {
      await signInAs(joko)
      await expect(proposeServerAdmin(to === 'name' ? 'tuti' : 'ani', to)).rejects.toThrow(AccessDenied)
      // Not even whether a user name exists.
      await expect(proposeServerAdmin('nobody', to)).rejects.toThrow(AccessDenied)
    }
    await set(tuti, { switched_off_at: new Date() })
    await signInAs(tuti)
    await expect(proposeServerAdmin('joko', 'name')).rejects.toThrow('redirect to /sign-in')
    newBrowser()
    await expect(proposeServerAdmin('joko', 'name')).rejects.toThrow('redirect to /sign-in')
    expect(await requests()).toEqual([])

    // Ani only reads in her household, and has the mark.
    await signInAs(ani)
    expect(await proposeServerAdmin('joko', 'name')).toEqual(waits)
  })

  test('each refusal, with nothing stored', async () => {
    await addUser(household, { username: 'baru' })
    await addAbleUser(household, { username: 'pergi', switched_off_at: new Date() })
    for (const name of ['nobody', 'x!', 'baru', 'pergi'])
      await expect(proposeServerAdmin(name, 'name')).rejects.toMatchObject(key('users.notFound'))
    await expect(proposeServerAdmin('nobody', 'take')).rejects.toMatchObject(key('users.notFound'))
    for (const to of ['name', 'take'] as const)
      await expect(proposeServerAdmin(' BUDI ', to)).rejects.toMatchObject(key('users.self'))
    await expect(proposeServerAdmin('ani', 'name')).rejects.toMatchObject(key('server.already'))
    await expect(proposeServerAdmin('joko', 'take')).rejects.toMatchObject(key('server.notOne'))
    // Another one with the mark who cannot sign in does not help.
    await set(tuti, { server_admin: true, password_hash: null })
    await expect(proposeServerAdmin('ani', 'take')).rejects.toMatchObject(key('server.last'))
    expect(await requests()).toEqual([])
  })

  test('the same vote is open once, whoever proposes it', async () => {
    await set(tuti, { server_admin: true })
    expect(await proposeServerAdmin('ani', 'take')).toEqual(waits)
    await signInAs(tuti)
    await expect(proposeServerAdmin('ani', 'take')).rejects.toMatchObject(key('users.alreadyOpen'))
    expect(await requests()).toHaveLength(1)
  })

  test('without another admin to ask, nothing is stored', async () => {
    for (const id of [tuti, wati]) await set(id, { switched_off_at: new Date() })
    // Never set up.
    await set(rina, { password_hash: null, added_by: budi })
    await expect(proposeServerAdmin('joko', 'name')).rejects.toMatchObject(key('requests.nobody'))
    // The one concerned is not asked either.
    await set(rina, { password_hash: 'set', added_by: null })
    await expect(proposeServerAdmin('rina', 'name')).rejects.toMatchObject(key('requests.nobody'))
    expect(await requests()).toEqual([])
  })

  test('the admins of every household are asked, with one whose sign-in is being reset', async () => {
    const second = await addAbleUser(household)
    await set(wati, { password_hash: null })
    await addUser(homes[0], { added_by: tuti })
    await addAbleUser(homes[0], { switched_off_at: new Date() })
    await addAbleUser(homes[0], { role: 'manager' })
    expect(await proposeServerAdmin('joko', 'name')).toEqual(waits)
    expect(await asked()).toEqual([second, tuti, wati, rina].sort())
    expect(await vote()).toMatchObject({
      kind: 'server_admin_name',
      proposer_user_id: budi,
      subject_user_id: joko,
      household_id: null,
      once: joko,
      admin_decides: false,
      detail: {
        person: 'Joko Contoh',
        username: 'joko',
        household: 'Rumah Contoh',
        voters: { [second]: household, [tuti]: homes[0], [wati]: homes[1], [rina]: homes[2] },
      },
    })
    // Wati answers once she is back.
    await set(wati, { password_hash: 'set' })
    await approve(tuti, wati, rina)
    await sevenDays()
    expect(await marked()).toEqual([ani, joko].sort())
  })

  test.each([
    ['one household', 1],
    ['two households', 2],
  ])('with %s to ask, all of them are needed', async (_, count) => {
    const admins = [tuti, wati, rina]
    for (const other of admins.slice(count)) await set(other, { switched_off_at: new Date() })
    await proposeServerAdmin('joko', 'name')
    const { voters } = (await vote()).detail as { voters: Record<string, string> }
    expect(Object.values(voters).sort()).toEqual(homes.slice(0, count).sort())
    await approve(...admins.slice(0, count - 1))
    await sevenDays()
    expect((await vote()).outcome).toBe('lapsed')
    await signInAs(budi)
    await proposeServerAdmin('joko', 'name')
    await approve(...admins.slice(0, count))
    await sevenDays()
    expect((await vote()).outcome).toBe('done')
  })

  test('of four households three name one, and three people of two do not', async () => {
    const second = await addAbleUser(homes[0])
    await addAbleUser(await addHousehold())
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, second, wati)
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', [ani]])

    await signInAs(budi)
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    // Not before the day.
    expect(await marked()).toEqual([ani])
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['done', [ani, joko].sort()])
    expect((await events()).at(-1)).toEqual(['server_admin_set', null, joko, { on: true }])
  })

  test('whoever moved counts for the household they were asked for, and only as an admin who can sign in', async () => {
    await proposeServerAdmin('joko', 'name')
    // Not asked. Without this admin Rina would get her role back by herself.
    await addAbleUser(homes[2])
    await approve(tuti, wati, rina)
    // Now two of them are in one household, and still speak for two.
    await set(wati, { household_id: homes[0] })
    const { id } = await vote()
    const approvals = async () => {
      await signInAs(budi)
      return (await openRequests()).find((request) => request.id === id)!.approvals
    }
    expect(await approvals()).toEqual({ approved: 3, needed: 3 })
    await set(rina, { role: 'manager' })
    expect(await approvals()).toEqual({ approved: 2, needed: 3 })
    await set(rina, { role: 'admin', password_hash: null })
    expect(await approvals()).toEqual({ approved: 2, needed: 3 })
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', [ani]])
  })

  test('the vote goes on when its proposer is switched off', async () => {
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    await set(budi, { switched_off_at: new Date() })
    await sevenDays()
    expect((await vote()).outcome).toBe('done')
  })

  test.each([
    ['cannot sign in', { password_hash: null }],
    ['is switched off', { switched_off_at: new Date() }],
    ['has the mark already', { server_admin: true }],
  ])('on the last day somebody who %s is not named', async (_, values) => {
    await proposeServerAdmin('joko', 'name')
    await approve(tuti, wati, rina)
    await set(joko, values)
    await sevenDays()
    expect((await vote()).outcome).toBe('lapsed')
    expect(await events()).toEqual([])
  })

  test('the mark is taken, also from one who is switched off and against their will', async () => {
    await set(tuti, { server_admin: true, switched_off_at: new Date() })
    await proposeServerAdmin('tuti', 'take')
    await approve(wati, rina)
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['done', [ani]])
    expect(await events()).toEqual([['server_admin_set', null, tuti, { on: false }]])
  })

  // The other one with the mark, whom nobody asks, so all three approvals count.
  let lain: string
  test.each([
    ['lost the mark already', () => set(ani, { server_admin: false })],
    ['is the last one who can sign in', () => set(lain, { password_hash: null })],
  ])('on the last day nothing is taken from somebody who %s', async (_, change) => {
    lain = await addAbleUser(homes[0], { role: 'reader', server_admin: true })
    await proposeServerAdmin('ani', 'take')
    await approve(tuti, wati, rina)
    await change()
    const before = await marked()
    await sevenDays()
    expect([(await vote()).outcome, await marked()]).toEqual(['lapsed', before])
    expect(await events()).toEqual([])
  })

  /** What the step of a removal gets; it reads the subject only. */
  const removing = async (subject: string) => {
    await db.insertInto('access_requests').values({ kind: 'server_admin_take', subject_user_id: subject }).execute()
    return vote()
  }

  test('of two removals at one moment one server admin is left', async () => {
    await set(tuti, { server_admin: true })
    const [first, second] = [await removing(ani), await removing(tuti)]
    const calls = await db.transaction().execute(async (trx) => {
      await steps.server_admin_take(first, trx, null)
      const other = db.transaction().execute((on) => steps.server_admin_take(second, on, null))
      const refused = expect(other).rejects.toThrow(CannotCarryOut)
      // Without the lock it would end here, having counted Ani.
      await Promise.race([refused, connectionsWait(1)])
      return { refused }
    })
    await calls.refused
    expect(await marked()).toEqual([tuti])
  })

  test('a removal and a switching off at one moment leave one', async () => {
    await set(tuti, { server_admin: true })
    const request = await removing(tuti)
    const calls = await db.transaction().execute(async (trx) => {
      await steps.server_admin_take(request, trx, null)
      const refused = expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
      await Promise.race([refused, connectionsWait(1)])
      return { refused }
    })
    await calls.refused
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani], false])
  })

  test('a switching off and a removal at one moment leave one, with the switching off first', async () => {
    await set(tuti, { server_admin: true })
    // Ani keeps a taxpayer, so they are switched off and not deleted.
    await addTaxpayerOf(ani, household)
    const request = await removing(tuti)
    const calls = await db.transaction().execute(async (trx) => {
      // Holds the switching off at its first event, when it holds the rows of everybody with the mark.
      await sql`lock table access_events in share mode`.execute(trx)
      const switching = proposeSwitch('ani', 'off')
      await connectionsWait(1)
      const other = db.transaction().execute((on) => steps.server_admin_take(request, on, null))
      const refused = expect(other).rejects.toThrow(CannotCarryOut)
      await connectionsWait(2)
      return { switching, refused }
    })
    expect(await calls.switching).toEqual(atOnce)
    await calls.refused
    // Whoever is switched off keeps the mark, so only Tuti can sign in with it.
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani, tuti].sort(), true])
  })

  test('an admin switches off a member with the mark, but not the last who can sign in', async () => {
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
    await set(tuti, { server_admin: true, password_hash: null })
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('server.last'))
    expect([await requests(), await switchedOff(ani)]).toEqual([[], false])
    await set(tuti, { password_hash: 'set' })
    await addTaxpayerOf(ani, household)
    expect(await proposeSwitch('ani', 'off')).toEqual(atOnce)
    expect([await marked(), await switchedOff(ani)]).toEqual([[ani, tuti].sort(), true])
    // The mark comes back with them.
    expect(await proposeSwitch('ani', 'on')).toEqual(atOnce)
    expect(await user(ani)).toMatchObject({ server_admin: true, switched_off_at: null })
  })

  test('nobody learns of the mark who may not switch the user off', async () => {
    await signInAs(joko)
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('users.adminOnly'))
    await signInAs(tuti)
    await expect(proposeSwitch('ani', 'off')).rejects.toMatchObject(key('users.notFound'))
  })

  test('whoever is to be removed switches off no server admin until the vote is over, and other members still', async () => {
    await set(budi, { server_admin: true })
    await signInAs(tuti)
    await proposeServerAdmin('budi', 'take')
    await signInAs(budi)
    await expect(proposeSwitch('ani', 'off')).rejects.toThrow(AccessDenied)
    expect(await switchedOff(ani)).toBe(false)
    expect(await proposeSwitch('joko', 'off')).toEqual(atOnce)
    const { id } = (await requests()).find(({ kind }) => kind === 'server_admin_take')!
    await signInAs(wati)
    await answer(id, 'refuse')
    await signInAs(budi)
    expect(await proposeSwitch('ani', 'off')).toEqual(atOnce)
  })

  test('a member who gets the mark at that moment is not switched off', async () => {
    let switching
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ server_admin: true }).where('id', '=', joko).execute()
      switching = expect(proposeSwitch('joko', 'off')).rejects.toMatchObject(key('requests.failed'))
      await connectionsWait(1)
    })
    await switching
    expect(await switchedOff(joko)).toBe(false)
  })
})

test('nobody signed in proposes anything', async () => {
  newBrowser()
  for (const act of [
    () => proposeUser('Siti Contoh', 'siti'),
    () => proposeSwitch('budi', 'off'),
    () => proposeServerAdmin('budi', 'name'),
    () => proposeJoin('budi'),
    () => proposeDeletion(household),
    () => startHousehold('Rumah Baru', 'ID'),
    () => makeSetupCode(budi),
    () => nameSuccessor('budi'),
    newUsers,
  ])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied, currentUser } from './check'
import { proposeDeletion, proposeJoin, proposeSwitch, proposeUser, steps } from './request-kinds'
import { answer, makeWay, object, openRequests, settle, waitingFor, withdraw } from './requests'
import {
  addAbleUser,
  addAdminWhoIsAway,
  addHousehold,
  connectionsWait,
  newBrowser,
  passDays,
  signInAs,
} from './test-support'

vi.mock('next/headers', () => import('./test-support'))
vi.mock('next/navigation', () => import('./test-support'))

let household: string
let budi: string
let siti: string
let joko: string
let wati: string
let away: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  // Without an admin who can act every step goes by approval.
  away = await addAdminWhoIsAway(household)
  const role = 'manager'
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh', role })
  siti = await addAbleUser(household, { username: 'siti', display_name: 'Siti Contoh', role })
  joko = await addAbleUser(household, { username: 'joko', display_name: 'Joko Contoh', role })
  wati = await addAbleUser(household, { username: 'wati', display_name: 'Wati Contoh', role })
  await signInAs(budi)
})
afterEach(() => {
  vi.restoreAllMocks()
})

const as = async <T>(user: string, act: () => Promise<T>) => {
  await signInAs(user)
  return act()
}
const requests = () => db.selectFrom('access_requests').selectAll().orderBy('created_at').orderBy('kind').execute()
const outcomes = async () => (await requests()).map(({ outcome }) => outcome)
const events = async (...kinds: string[]) =>
  db
    .selectFrom('access_events')
    .select(['kind', 'actor_user_id as actor', 'subject_user_id as subject', 'detail'])
    .where('kind', 'in', kinds)
    .orderBy('id')
    .execute()
const usernames = async () =>
  (await db.selectFrom('users').select('username').orderBy('username').execute()).map(({ username }) => username)
const switchedOff = async (user: string) =>
  (await db.selectFrom('users').select('switched_off_at').where('id', '=', user).executeTakeFirstOrThrow())
    .switched_off_at !== null
const failing = () => vi.spyOn(console, 'error').mockImplementation(() => {})

/** A request that takes effect with the last approval: it does not wait for day 14. */
async function deletingAHousehold() {
  await as(budi, async () => proposeDeletion(await addHousehold(household)))
  return (await requests())[0].id
}

async function addingAri() {
  expect(await proposeUser('Ari Contoh', 'ari')).toEqual({ ok: true, done: false })
  return (await requests())[0].id
}

test('three approvals of three carry the step out on day 14, with nobody as the actor', async () => {
  const id = await addingAri()
  const asked = await db.selectFrom('access_request_people').select('user_id').execute()
  expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko, wati].sort())

  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'approve'))
  await as(wati, () => answer(id, 'approve'))
  await passDays(13)
  await settle()
  expect(await usernames()).not.toContain('ari')
  await passDays(1)
  await settle()
  expect(await usernames()).toContain('ari')
  expect(await outcomes()).toEqual(['done'])

  const about = { request: id, kind: 'user_add' }
  expect(await events('request_made', 'request_answered', 'request_closed')).toEqual([
    { kind: 'request_made', actor: budi, subject: null, detail: about },
    ...[siti, joko, wati].map((actor) => ({
      kind: 'request_answered',
      actor,
      subject: null,
      detail: { ...about, answer: 'approve' },
    })),
    { kind: 'request_closed', actor: null, subject: null, detail: { ...about, outcome: 'done' } },
  ])
  expect(await events('user_added')).toMatchObject([{ actor: null, detail: { household } }])
})

test('one refusal stops it, and nothing is changed', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'refuse'))
  expect(await outcomes()).toEqual(['refused'])
  expect(await usernames()).not.toContain('ari')
  await expect(as(wati, () => answer(id, 'approve'))).rejects.toThrow('requests.closed')
})

test('an answer is given once, by somebody who was asked', async () => {
  const id = await addingAri()
  await as(siti, () => answer(id, 'approve'))
  await expect(answer(id, 'refuse')).rejects.toThrow(AccessDenied)
  await expect(as(budi, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  const stranger = await addAbleUser(await addHousehold())
  await expect(as(stranger, () => answer(id, 'refuse'))).rejects.toThrow(AccessDenied)
  // Added after the request was made, so not asked.
  const late = await addAbleUser(household)
  await expect(as(late, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  expect(await outcomes()).toEqual([null])
  for (const none of ['x', randomUUID()]) await expect(answer(none, 'approve')).rejects.toThrow(AccessDenied)

  newBrowser()
  for (const act of [() => answer(id, 'approve'), () => object(id), () => withdraw(id), openRequests])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('only the proposer withdraws, and only the subject of a switch-off objects', async () => {
  const adding = await addingAri()
  await proposeSwitch('siti', 'off')
  const [, off] = await requests()
  for (const id of [adding, off.id]) await expect(as(joko, () => withdraw(id))).rejects.toThrow(AccessDenied)
  for (const user of [budi, joko]) await expect(as(user, () => object(off.id))).rejects.toThrow(AccessDenied)
  await expect(as(siti, () => object(adding))).rejects.toThrow(AccessDenied)

  await as(budi, () => withdraw(adding))
  expect(await outcomes()).toEqual(['withdrawn', null])
  for (const act of [() => withdraw(adding), () => object(adding), () => answer(adding, 'approve')])
    await expect(as(joko, act)).rejects.toThrow('requests.closed')
})

test('an objection ends the request at once, also after everybody has approved', async () => {
  await proposeSwitch('siti', 'off')
  const [{ id }] = await requests()
  for (const user of [joko, wati]) await as(user, () => answer(id, 'approve'))
  await passDays(13)
  await as(siti, () => object(id))
  expect(await outcomes()).toEqual(['objected'])
  const about = { request: id, kind: 'user_off' }
  expect(await events('request_objected', 'request_closed')).toEqual([
    { kind: 'request_objected', actor: siti, subject: siti, detail: about },
    { kind: 'request_closed', actor: siti, subject: siti, detail: { ...about, outcome: 'objected' } },
  ])
  await expect(object(id)).rejects.toThrow('requests.closed')
  expect(await as(joko, openRequests)).toEqual([])

  await passDays(60)
  await settle()
  expect(await switchedOff(siti)).toBe(false)
})

test.each([
  ['switching somebody on', () => proposeSwitch('ari', 'on')],
  ['adding somebody', () => proposeUser('Ari Lain', 'baru')],
])('whoever moved away does not let anybody in by %s, and their refusal still ends it', async (_, propose) => {
  await addAbleUser(household, { username: 'ari', switched_off_at: new Date() })
  const moveAway = async (id: string) => {
    const away = { household_id: await addHousehold(household) }
    await db.updateTable('users').set(away).where('id', '=', id).execute()
  }
  await as(budi, propose)
  const [{ id }] = await requests()
  await as(siti, () => answer(id, 'approve'))
  await moveAway(siti)
  await passDays(14)
  await settle()
  expect(await outcomes()).toEqual(['lapsed'])

  await as(budi, propose)
  await moveAway(joko)
  await as(joko, async () => answer((await requests())[1].id, 'refuse'))
  expect(await outcomes()).toEqual(['lapsed', 'refused'])
})

/** Moves the end of the closed requests back, as if so many days had passed since. */
const daysSinceClosed = (days: number) =>
  db
    .updateTable('access_requests')
    .set({ closed_at: sql`now() - ${days} * interval '1 day'` })
    .where('closed_at', 'is not', null)
    .execute()

test('after an objection nobody proposes the same step for 60 days', async () => {
  await proposeSwitch('siti', 'off')
  await as(siti, async () => object((await requests())[0].id))
  const again = { key: 'users.objectedLately' }
  for (const user of [budi, joko])
    await expect(as(user, () => proposeSwitch('siti', 'off'))).rejects.toMatchObject(again)
  // About somebody else it says nothing.
  expect(await proposeSwitch('wati', 'off')).toEqual({ ok: true, done: false })
  await withdraw((await requests())[1].id)

  await daysSinceClosed(59.9)
  await expect(proposeSwitch('siti', 'off')).rejects.toMatchObject(again)
  expect(await requests()).toHaveLength(2)
  await daysSinceClosed(61)
  expect(await proposeSwitch('siti', 'off')).toEqual({ ok: true, done: false })
})

test('a proposal made while the person objects to the one before does not slip past the objection', async () => {
  await proposeSwitch('siti', 'off')
  const [{ id }] = await requests()
  // The events are held, so the objection is written and not committed when the next proposal is made.
  const calls = await db.transaction().execute(async (trx) => {
    await sql`lock table access_events in share mode`.execute(trx)
    await signInAs(siti)
    const objecting = object(id)
    await connectionsWait(1)
    await signInAs(joko)
    const both = Promise.allSettled([objecting, proposeSwitch('siti', 'off')])
    await connectionsWait(2)
    return { both }
  })
  const [objected, proposed] = await calls.both
  expect(objected.status).toBe('fulfilled')
  expect(proposed).toMatchObject({ status: 'rejected', reason: { key: 'users.objectedLately' } })
  expect(await outcomes()).toEqual(['objected'])
})

test('nobody objects to a step that an admin decides', async () => {
  const { id } = await db
    .insertInto('access_requests')
    .values({ kind: 'user_off', subject_user_id: siti, proposer_user_id: budi, admin_decides: true })
    .returning('id')
    .executeTakeFirstOrThrow()
  await expect(as(siti, () => object(id))).rejects.toThrow(AccessDenied)
  expect(await outcomes()).toEqual([null])
})

test('two last answers at once carry the step out once', async () => {
  const id = await deletingAHousehold()
  await as(siti, () => answer(id, 'approve'))
  // The events are held, so neither call commits before the other has started: each writes one before it decides.
  const calls = await db.transaction().execute(async (trx) => {
    await sql`lock table access_events in share mode`.execute(trx)
    // Whoever is signed in is read at the start of each call.
    await signInAs(joko)
    const first = answer(id, 'approve')
    await connectionsWait(1)
    await signInAs(wati)
    const both = Promise.all([first, answer(id, 'approve')])
    await connectionsWait(2)
    return { both }
  })
  await calls.both
  expect(await outcomes()).toEqual(['done'])
  expect(await events('household_deleted')).toHaveLength(1)
})

test('of two answers at once, where the first closes the request, the second is told', async () => {
  const id = await addingAri()
  await signInAs(joko)
  const first = answer(id, 'refuse')
  await signInAs(wati)
  const second = answer(id, 'refuse')
  const both = await Promise.allSettled([first, second])
  expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(both.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { key: 'requests.closed' } })
  expect(await events('request_closed')).toHaveLength(1)
})

test('a step that fails takes the answer back with it, and the same person can answer again', async () => {
  const id = await deletingAHousehold()
  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'approve'))
  const log = failing()
  const step = vi.spyOn(steps, 'household_delete').mockRejectedValueOnce(new Error('made to fail'))
  await expect(as(wati, () => answer(id, 'approve'))).rejects.toMatchObject({ key: 'requests.failed' })
  expect(log.mock.calls.flat().join(' ')).toContain(id)
  expect(await outcomes()).toEqual([null])
  expect(await as(wati, openRequests)).toHaveLength(1)

  step.mockRestore()
  await answer(id, 'approve')
  expect(await outcomes()).toEqual(['done'])
})

test('a request that cannot be carried out any more lapses and changes nothing', async () => {
  const id = await addingAri()
  await addAbleUser(await addHousehold(), { username: 'ari' })
  for (const user of [siti, joko, wati]) await as(user, () => answer(id, 'approve'))
  await passDays(14)
  await settle()
  expect(await outcomes()).toEqual(['lapsed'])
  expect(await events('user_added')).toEqual([])
})

test('nothing is settled before day 14, and then what is due is, the oldest first', async () => {
  await proposeSwitch('siti', 'off')
  await as(siti, () => proposeSwitch('budi', 'off'))
  await db
    .updateTable('access_requests')
    .set({ created_at: new Date(Date.now() - 1000) })
    .where('proposer_user_id', '=', budi)
    .execute()
  // Joko and Wati say nothing, so both are due after 60 days.
  await passDays(13)
  await settle()
  expect(await outcomes()).toEqual([null, null])
  await passDays(47)
  await settle()
  expect((await requests()).map(({ proposer_user_id, outcome }) => [proposer_user_id, outcome])).toEqual([
    [budi, 'done'],
    [siti, 'lapsed'],
  ])
  // Budi and Siti have proposed something, so they are switched off and not deleted.
  expect([await switchedOff(siti), await switchedOff(budi)]).toEqual([true, false])
  expect(await events('user_switched_off')).toMatchObject([{ actor: null, subject: siti }])
})

test('a request whose step throws stays open, and the others are settled', async () => {
  await proposeSwitch('siti', 'off')
  await addingAri().catch(() => {})
  await passDays(60)
  const log = failing()
  vi.spyOn(steps, 'user_off').mockRejectedValue(new Error('made to fail'))
  expect(await currentUser()).toMatchObject({ id: budi })
  const [off] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_off').execute()
  expect(off.closed_at).toBeNull()
  expect(log.mock.calls.flat().join(' ')).toContain(off.id)
  const [add] = await db.selectFrom('access_requests').selectAll().where('kind', '=', 'user_add').execute()
  expect(add.outcome).toBe('lapsed')
})

test('whoever is due to be switched off is so before they are looked up', async () => {
  await proposeSwitch('siti', 'off')
  await passDays(61)
  await signInAs(siti)
  expect(await currentUser()).toBeNull()
  expect(await db.selectFrom('sessions').select('id').where('user_id', '=', siti).execute()).toEqual([])
})

describe('when the only admin is switched off by a request that is due', () => {
  beforeEach(async () => {
    await db.deleteFrom('users').where('id', '=', away).execute()
    await db.updateTable('users').set({ role: 'admin' }).where('id', '=', joko).execute()
    expect(await proposeSwitch('joko', 'off')).toEqual({ ok: true, done: false })
    await passDays(60)
  })
  const admins = async () =>
    (await db.selectFrom('users').select('id').where('role', '=', 'admin').execute()).map(({ id }) => id)

  test('the same reading of the signed-in user makes the one longest in the household admin', async () => {
    expect(await currentUser()).toMatchObject({ id: budi, role: 'admin' })
    expect(await admins()).toEqual([budi])
    const detail = { household, role: 'admin', longest: true }
    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: budi, detail }])
  })

  test('their heir in the household follows, and nobody else', async () => {
    await db.updateTable('users').set({ successor_user_id: wati }).where('id', '=', joko).execute()
    expect(await currentUser()).toMatchObject({ id: budi, role: 'manager' })
    expect(await admins()).toEqual([wati])
    const detail = { household, role: 'admin', after: joko }
    expect(await events('role_set')).toEqual([{ kind: 'role_set', actor: null, subject: wati, detail }])
  })
})

test('settles for somebody who is not signed in too', async () => {
  await addingAri()
  await passDays(14)
  newBrowser()
  expect(await currentUser()).toBeNull()
  expect(await outcomes()).toEqual(['lapsed'])
})

test('the same thing is asked once at a time, and two people may ask to join the same household', async () => {
  await addingAri()
  await expect(as(siti, () => proposeUser('Ari Lain', 'ari'))).rejects.toMatchObject({ key: 'users.alreadyOpen' })

  await addAbleUser(await addHousehold(), { username: 'tuti' })
  await as(budi, () => proposeJoin('tuti'))
  await expect(proposeJoin('tuti')).rejects.toMatchObject({ key: 'users.alreadyOpen' })
  await as(siti, () => proposeJoin('tuti'))
  expect(await outcomes()).toEqual([null, null, null])
})

test('makeWay closes what somebody else asked, and leaves what the user asked', async () => {
  const id = await addingAri()
  expect([await waitingFor('user_add', 'ari', budi), await waitingFor('user_add', 'ari', siti)]).toEqual([true, false])
  const way = (user: string, once = 'ari') => db.transaction().execute((trx) => makeWay('user_add', once, user, trx))
  expect(await way(siti, 'another')).toBe(true)
  expect(await way(budi)).toBe(false)
  expect(await outcomes()).toEqual([null])
  expect(await way(siti)).toBe(true)
  expect(await outcomes()).toEqual(['lapsed'])
  expect(await events('request_closed')).toEqual([
    {
      kind: 'request_closed',
      actor: siti,
      subject: null,
      detail: { request: id, kind: 'user_add', outcome: 'lapsed' },
    },
  ])
  expect(await waitingFor('user_add', 'ari', budi)).toBe(false)
})

test('lists what waits for the user, is about them or was made by them, newest first', async () => {
  const adding = await addingAri()
  await proposeSwitch('siti', 'off')
  const own = await openRequests()
  expect(own.map(({ kind, role }) => [kind, role])).toEqual([
    ['user_off', 'proposer'],
    ['user_add', 'proposer'],
  ])
  // The household is not named to who proposed to switch somebody off.
  expect(own.map(({ household }) => household)).toEqual([null, 'Rumah Contoh'])

  const until = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  expect(await as(siti, openRequests)).toMatchObject([
    { kind: 'user_off', role: 'subject', household: 'Rumah Contoh', approvals: { approved: 0, needed: 2 }, until },
    { kind: 'user_add', role: 'asked', proposer: 'Budi Contoh', person: 'Ari Contoh', username: 'ari' },
  ])
  await answer(adding, 'approve')
  expect((await openRequests()).map(({ kind }) => kind)).toEqual(['user_off'])
  expect(await as(await addAbleUser(household), openRequests)).toEqual([])
})

test('when nobody counts any more, it tells the day on which 60 days are over', async () => {
  await proposeSwitch('siti', 'off')
  await passDays(20)
  const until = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  expect(await as(joko, openRequests)).toMatchObject([{ approvals: null, anybodyAsked: true, until }])
})

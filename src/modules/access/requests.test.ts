import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { sql } from 'kysely'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessDenied, currentUser } from './check'
import { proposeDeletion, proposeJoin, proposeServerAdmin, steps } from './request-kinds'
import { answer, makeWay, openRequests, settle, waitingFor, withdraw } from './requests'
import { handOver } from './succession'
import {
  addAbleUser,
  addHousehold,
  addTaxpayerOf,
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

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  household = await addHousehold()
  const role = 'manager'
  budi = await addAbleUser(household, { username: 'budi', display_name: 'Budi Contoh' })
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
const households = async () => (await db.selectFrom('households').select('id').execute()).map(({ id }) => id)
const failing = () => vi.spyOn(console, 'error').mockImplementation(() => {})

let empty: string
/** Budi asks to delete an empty household, and Siti, Joko and Wati are asked. */
async function deletingAHousehold() {
  empty = await addHousehold(household)
  expect(await as(budi, () => proposeDeletion(empty))).toEqual({ ok: true, done: false })
  return (await requests()).at(-1)!.id
}

test('three approvals of three carry the step out at once, by whoever gave the last', async () => {
  const id = await deletingAHousehold()
  const asked = await db.selectFrom('access_request_people').select('user_id').execute()
  expect(asked.map(({ user_id }) => user_id).sort()).toEqual([siti, joko, wati].sort())

  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'approve'))
  expect(await outcomes()).toEqual([null])
  await as(wati, () => answer(id, 'approve'))
  expect(await households()).toEqual([household])
  expect(await outcomes()).toEqual(['done'])

  const about = { request: id, kind: 'household_delete' }
  expect(await events('request_made', 'request_answered', 'request_closed')).toEqual([
    { kind: 'request_made', actor: budi, subject: null, detail: about },
    ...[siti, joko, wati].map((actor) => ({
      kind: 'request_answered',
      actor,
      subject: null,
      detail: { ...about, answer: 'approve' },
    })),
    { kind: 'request_closed', actor: wati, subject: null, detail: { ...about, outcome: 'done' } },
  ])
  expect(await events('household_deleted')).toMatchObject([{ actor: wati, detail: { household: empty } }])
})

test('one refusal stops it, and nothing is changed', async () => {
  const id = await deletingAHousehold()
  await as(siti, () => answer(id, 'approve'))
  await as(joko, () => answer(id, 'refuse'))
  expect(await outcomes()).toEqual(['refused'])
  expect(await households()).toContain(empty)
  await expect(as(wati, () => answer(id, 'approve'))).rejects.toThrow('requests.closed')
})

test('an answer is given once, by somebody who was asked', async () => {
  const id = await deletingAHousehold()
  await as(siti, () => answer(id, 'approve'))
  await expect(answer(id, 'refuse')).rejects.toThrow(AccessDenied)
  await expect(as(budi, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  const stranger = await addAbleUser(await addHousehold())
  await expect(as(stranger, () => answer(id, 'refuse'))).rejects.toThrow(AccessDenied)
  // Added after the request was made, so not asked.
  const late = await addAbleUser(household)
  await expect(as(late, () => answer(id, 'approve'))).rejects.toThrow(AccessDenied)
  // Asked, and switched off since.
  await db.updateTable('users').set({ switched_off_at: new Date() }).where('id', '=', joko).execute()
  await expect(as(joko, () => answer(id, 'approve'))).rejects.toThrow('redirect to /sign-in')
  await signInAs(siti)
  for (const none of ['x', randomUUID()]) await expect(answer(none, 'approve')).rejects.toThrow(AccessDenied)
  expect(await outcomes()).toEqual([null])

  newBrowser()
  for (const act of [() => answer(id, 'approve'), () => withdraw(id), openRequests])
    await expect(act()).rejects.toThrow('redirect to /sign-in')
})

test('only the proposer withdraws, and only while it is open', async () => {
  const id = await deletingAHousehold()
  await expect(as(joko, () => withdraw(id))).rejects.toThrow(AccessDenied)
  await as(budi, () => withdraw(id))
  expect(await outcomes()).toEqual(['withdrawn'])
  for (const act of [() => withdraw(id), () => answer(id, 'approve')])
    await expect(as(joko, act)).rejects.toThrow('requests.closed')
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
  const id = await deletingAHousehold()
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
  const id = await deletingAHousehold()
  await addHousehold(empty)
  for (const user of [siti, joko, wati]) await as(user, () => answer(id, 'approve'))
  expect(await outcomes()).toEqual(['lapsed'])
  expect(await events('household_deleted')).toEqual([])
})

test('nothing is settled before day 14, and then what is due is, the oldest first and with nobody as the actor', async () => {
  const [first, second] = [await deletingAHousehold(), await deletingAHousehold()]
  await db
    .updateTable('access_requests')
    .set({ created_at: new Date(Date.now() - 1000) })
    .where('id', '=', second)
    .execute()
  // One of three has answered: enough only once the time of the others is over.
  for (const id of [first, second]) await as(siti, () => answer(id, 'approve'))
  await passDays(13)
  await settle()
  expect(await outcomes()).toEqual([null, null])
  await passDays(1)
  await settle()
  const closed = await events('request_closed')
  expect(closed).toMatchObject([
    { actor: null, detail: { request: second, outcome: 'done' } },
    { actor: null, detail: { request: first, outcome: 'done' } },
  ])
  expect(await households()).toEqual([household])
})

test('a request whose step throws stays open, and the others are settled', async () => {
  const id = await deletingAHousehold()
  await as(siti, () => answer(id, 'approve'))
  await addAbleUser(await addHousehold(), { username: 'tuti' })
  await as(joko, () => proposeJoin('tuti'))
  await passDays(14)
  const log = failing()
  vi.spyOn(steps, 'household_delete').mockRejectedValue(new Error('made to fail'))
  expect(await currentUser()).toMatchObject({ id: joko })
  expect((await requests()).map(({ kind, outcome }) => [kind, outcome])).toEqual([
    ['household_delete', null],
    ['household_join', 'lapsed'],
  ])
  expect(log.mock.calls.flat().join(' ')).toContain(id)
})

test('settles for somebody who is not signed in too', async () => {
  await deletingAHousehold()
  await passDays(14)
  newBrowser()
  expect(await currentUser()).toBeNull()
  expect(await outcomes()).toEqual(['lapsed'])
})

test('the same thing is asked once at a time, and two people may ask to join the same household', async () => {
  await deletingAHousehold()
  await expect(as(siti, () => proposeDeletion(empty))).rejects.toMatchObject({ key: 'users.alreadyOpen' })

  await addAbleUser(await addHousehold(), { username: 'tuti' })
  await as(joko, () => proposeJoin('tuti'))
  await expect(proposeJoin('tuti')).rejects.toMatchObject({ key: 'users.alreadyOpen' })
  await as(siti, () => proposeJoin('tuti'))
  expect(await outcomes()).toEqual([null, null, null])
})

test('makeWay closes what somebody else asked, and leaves what the user asked', async () => {
  const id = await deletingAHousehold()
  const kind = 'household_delete'
  expect([await waitingFor(kind, empty, budi), await waitingFor(kind, empty, siti)]).toEqual([true, false])
  const way = (user: string, once = empty) => db.transaction().execute((trx) => makeWay(kind, once, user, trx))
  expect(await way(siti, 'another')).toBe(true)
  expect(await way(budi)).toBe(false)
  expect(await outcomes()).toEqual([null])
  expect(await way(siti)).toBe(true)
  expect(await outcomes()).toEqual(['lapsed'])
  const detail = { request: id, kind, outcome: 'lapsed' }
  expect(await events('request_closed')).toEqual([{ kind: 'request_closed', actor: siti, subject: null, detail }])
  expect(await waitingFor(kind, empty, budi)).toBe(false)
})

test('lists what waits for the user, is about them or was made by them, newest first', async () => {
  const id = await deletingAHousehold()
  const elsewhere = await addHousehold()
  const jauh = await addAbleUser(elsewhere, { username: 'jauh', display_name: 'Orang Jauh' })
  await as(budi, async () => handOver(await addTaxpayerOf(budi, household), 'jauh', false))
  const own = await openRequests()
  expect(own.map(({ kind, role }) => [kind, role])).toEqual([
    ['taxpayer_hand_over', 'proposer'],
    ['household_delete', 'proposer'],
  ])
  // No household is named to who proposed it.
  expect(own.map(({ household }) => household)).toEqual([null, null])

  const until = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  const approvals = { approved: 0, needed: 3 }
  const handing = { kind: 'taxpayer_hand_over', proposer: 'Budi Contoh', person: 'Orang Jauh', username: 'jauh' }
  expect(await as(jauh, openRequests)).toMatchObject([
    { ...handing, role: 'subject', household: 'Rumah Contoh', approvals, until },
  ])
  expect(await as(siti, openRequests)).toMatchObject([
    { ...handing, role: 'asked', approvals, until },
    { kind: 'household_delete', role: 'asked', household: 'Rumah Contoh', approvals, until },
  ])
  await answer(id, 'approve')
  expect((await openRequests()).map(({ kind }) => kind)).toEqual(['taxpayer_hand_over'])
  expect(await as(await addAbleUser(household), openRequests)).toEqual([])
})

test('when nobody counts any more, it tells no day', async () => {
  await deletingAHousehold()
  await db.updateTable('users').set({ password_hash: null }).where('id', 'in', [siti, joko, wati]).execute()
  expect(await as(budi, openRequests)).toMatchObject([{ approvals: null, until: null }])
})

test('the migration ends the votes about people that are open, and leaves every other request open', async () => {
  const kinds = ['user_add', 'user_off', 'user_on', 'role_take', 'household_join']
  const rest = ['household_delete', 'taxpayer_hand_over', 'sign_in_reset']
  const add = (kind: string, more = {}) =>
    db
      .insertInto('access_requests')
      .values({ kind, once: randomUUID(), ...more })
      .execute()
  for (const kind of [...kinds, ...rest]) await add(kind)
  // A move that an admin decides goes on, and what is closed keeps how it ended.
  for (const kind of ['household_join', 'sign_in_reset']) await add(kind, { admin_decides: true })
  await add('user_off', { closed_at: new Date(), outcome: 'objected' })

  await sql.raw(await readFile('db/migrations/20261231140000_access_votes_end.sql', 'utf8')).execute(db)
  const ended = kinds.map((kind) => [kind, false, 'lapsed'])
  const open = rest.map((kind) => [kind, false, null])
  const stored = (await requests()).map(({ kind, admin_decides, outcome }) => [kind, admin_decides, outcome])
  expect(stored).toHaveLength(11)
  expect(stored).toEqual(
    expect.arrayContaining([
      ...ended,
      ...open,
      ['household_join', true, null],
      ['sign_in_reset', true, null],
      ['user_off', false, 'objected'],
    ])
  )
})

describe('a vote about a server admin', () => {
  let jauh: string
  /** Budi proposes Siti, and the admin of the only other household is asked. */
  async function naming() {
    jauh = await addAbleUser(await addHousehold(), { username: 'jauh', display_name: 'Orang Jauh' })
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
    return (await requests()).at(-1)!.id
  }
  const outcomeOf = async (id: string) => (await requests()).find((request) => request.id === id)!.outcome
  const hasMark = async (id: string) =>
    (await db.selectFrom('users').select('server_admin').where('id', '=', id).executeTakeFirstOrThrow()).server_admin

  test('is decided at 7 days and not before, and another request of 7 days is left alone', async () => {
    const deleting = await deletingAHousehold()
    await as(siti, () => answer(deleting, 'approve'))
    const id = await naming()
    await as(jauh, () => answer(id, 'approve'))
    expect(await outcomeOf(id)).toBeNull()
    await passDays(6)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual([null, false])
    await passDays(1)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual(['done', true])
    expect(await outcomeOf(deleting)).toBeNull()
    expect(await events('server_admin_set')).toEqual([
      { kind: 'server_admin_set', actor: null, subject: siti, detail: { on: true } },
    ])
  })

  test('without the approval it needs it lapses, and the same person can be proposed again', async () => {
    const id = await naming()
    await passDays(7)
    await settle()
    expect([await outcomeOf(id), await hasMark(siti)]).toEqual(['lapsed', false])
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
  })

  test('one refusal ends it at once, and the same person can be proposed again at once', async () => {
    const id = await naming()
    await as(jauh, () => answer(id, 'refuse'))
    expect(await outcomeOf(id)).toBe('refused')
    expect(await as(budi, () => proposeServerAdmin('siti', 'name'))).toEqual({ ok: true, done: false })
  })

  test('two pages that ask for the outcome at one moment settle it once', async () => {
    const id = await naming()
    await as(jauh, () => answer(id, 'approve'))
    await passDays(7)
    // The events are held, so the first is still at its step when the second comes.
    const calls = await db.transaction().execute(async (trx) => {
      await sql`lock table access_events in share mode`.execute(trx)
      const first = settle()
      await connectionsWait(1)
      const both = Promise.all([first, settle()])
      await connectionsWait(2)
      return { both }
    })
    await calls.both
    expect(await outcomeOf(id)).toBe('done')
    expect(await events('server_admin_set')).toHaveLength(1)
    expect(await events('request_closed')).toHaveLength(1)
  })

  test('only somebody asked answers it, so neither its proposer, the one concerned nor a member does', async () => {
    const id = await naming()
    for (const user of [budi, siti, joko])
      for (const given of ['approve', 'refuse'] as const)
        await expect(as(user, () => answer(id, given))).rejects.toThrow(AccessDenied)
    expect(await outcomeOf(id)).toBeNull()
    await as(budi, () => withdraw(id))
    expect(await outcomeOf(id)).toBe('withdrawn')
  })

  test('is listed with its households and its day, also while nobody asked can sign in', async () => {
    const deleting = await deletingAHousehold()
    await naming()
    const until = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const vote = { kind: 'server_admin_name', proposer: 'Budi Contoh', person: 'Siti Contoh', username: 'siti' }
    const counted = { approvals: { approved: 0, needed: 1 }, until, isVote: true }
    expect(await as(jauh, openRequests)).toEqual([
      { id: expect.any(String), ...vote, ...counted, role: 'asked', household: 'Rumah Contoh' },
    ])
    expect(await as(siti, openRequests)).toMatchObject([
      { ...vote, ...counted, role: 'subject', household: 'Rumah Contoh' },
      { id: deleting, isVote: false },
    ])
    await db.updateTable('users').set({ password_hash: null }).where('id', '=', jauh).execute()
    expect((await as(budi, openRequests))[0]).toMatchObject({
      ...vote,
      ...counted,
      role: 'proposer',
      household: null,
    })
  })
})

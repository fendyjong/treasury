import { db } from '@/db/client'
import type { AccessRequests, DB, JsonObject } from '@/db/types'
import { sql, type Kysely, type Selectable, type Transaction } from 'kysely'
import { DatabaseError } from 'pg'
import { cache } from 'react'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { steps } from './request-kinds'
import { ANSWER_TIME, canBeObjectedTo, outcome, SILENCE_TIME, tally, type Asked, type Outcome } from './request-outcome'
import { isAlive } from './reset'
import { fillAdmins } from './roles'

// This module and `check.ts`, `request-kinds.ts`, `succession.ts`, `roles.ts` and `reset.ts` import each other. None uses
// another while it loads.

export type Trx = Transaction<DB>
export type Request = Selectable<AccessRequests>

/** The names are as they were when the request was made. `taxpayer` and `own` belong to `taxpayer_hand_over`. */
export type RequestDetail = {
  person?: string
  username?: string
  household?: string
  taxpayer?: string
  own?: boolean
}

/** A refusal with its screen text: a key of `people`, `taxpayers.nameLength` of `access`, or a `reset.` key of `account`. */
export class Refusal extends Error {
  readonly key: string

  constructor(key: string) {
    super(key)
    this.key = key
  }
}

/** Thrown by a step that can no longer be carried out. The request then ends as `lapsed`. */
export class CannotCarryOut extends Error {}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export const isId = (text: string) => UUID.test(text)

/** For a query on `users` without an alias: switched on and with a password, as `access_approvers` tells it. */
export const isAble = sql<boolean>`(users.switched_off_at is null and users.password_hash is not null)`

/**
 * For a query on `users` and `access_requests`: whether the answer counts. Who comes into a household, or back into it, is
 * for its own users alone.
 */
const counts = sql<boolean>`(${isAble} and (access_requests.kind not in ('household_join', 'user_add', 'user_on')
  or users.household_id = access_requests.household_id))`

type PeopleEvent = {
  kind:
    | 'request_made'
    | 'request_answered'
    | 'request_objected'
    | 'request_closed'
    | 'user_added'
    | 'user_switched_off'
    | 'user_deleted'
    | 'user_switched_on'
    | 'user_moved'
    | 'household_started'
    | 'household_deleted'
    | 'successor_named'
    | 'taxpayer_handed_over'
    | 'taken_over'
    | 'setup_code_made'
    | 'role_set'
    | 'admin_reset'
    | 'overruled'
  /** Null when nobody did it: time, or a household without an admin. */
  actor: string | null
  subject?: string | null
  /** Ids only, never a name or a code; `admin_reset` alone holds the two display names, for its notice. */
  detail?: JsonObject
}

export async function writePeopleEvent(trx: Trx, { kind, actor, subject, detail }: PeopleEvent) {
  await trx
    .insertInto('access_events')
    .values({ kind, actor_user_id: actor, subject_user_id: subject, detail: detail && JSON.stringify(detail) })
    .execute()
}

/** The text of a database error names the constraint, but its detail holds the values, so only the text is written. */
export const logFailure = (what: string, error: unknown) =>
  console.error(`${what} failed and was rolled back:`, error instanceof Error ? error.message : error)

/** Runs a change that a person asked for, all of it or nothing. `what` names it in the server's log. */
export async function allOrNothing<T>(what: string, run: (trx: Trx) => Promise<T>): Promise<T> {
  try {
    return await db.transaction().execute(run)
  } catch (error) {
    if (error instanceof Refusal || error instanceof AccessDenied) throw error
    logFailure(what, error)
    throw new Refusal('requests.failed')
  }
}

/** Deletes a user or a household; false when something refers to it. As a trial it is put back at once. */
export async function tryDelete(trx: Trx, table: 'users' | 'households', id: string, trial = false) {
  await sql`savepoint deletion`.execute(trx)
  try {
    await sql`delete from ${sql.table(table)} where id = ${id}`.execute(trx)
  } catch (error) {
    await sql`rollback to savepoint deletion`.execute(trx)
    // foreign_key_violation, and restrict_violation for a reference with `on delete restrict`.
    if (error instanceof DatabaseError && ['23503', '23001'].includes(error.code ?? '')) return false
    throw error
  }
  await (trial ? sql`rollback to savepoint deletion` : sql`release savepoint deletion`).execute(trx)
  return true
}

const about = ({ id, kind }: Request, more: JsonObject) => ({ request: id, kind, ...more })

async function close(trx: Trx, request: Request, outcome: Outcome, actor: string | null) {
  await trx
    .updateTable('access_requests')
    .set({ closed_at: sql`now()`, outcome })
    .where('id', '=', request.id)
    .execute()
  const subject = request.subject_user_id
  await writePeopleEvent(trx, { kind: 'request_closed', actor, subject, detail: about(request, { outcome }) })
}

/**
 * Closes the open requests of a kind about a user, or only the one with the id, and gives the ids of those it closed. The
 * caller has asked who may do that.
 */
export async function closeOpen(
  trx: Trx,
  { kind, subject, id }: { kind: string; subject: string; id?: string },
  outcome: Outcome,
  actor: string | null
) {
  const open = await trx
    .selectFrom('access_requests')
    .selectAll()
    .where('kind', '=', kind)
    .where('subject_user_id', '=', subject)
    .where('closed_at', 'is', null)
    .$if(id !== undefined, (query) => query.where('id', '=', id!))
    .orderBy('created_at')
    .forUpdate()
    .execute()
  for (const request of open) await close(trx, request, outcome, actor)
  return open.map((request) => request.id)
}

/** Carries the step out; false, with nothing changed, when it can no longer be. */
async function carryOut(trx: Trx, request: Request, actor: string | null) {
  await sql`savepoint step`.execute(trx)
  try {
    await steps[request.kind](request, trx, actor)
    return true
  } catch (error) {
    if (!(error instanceof CannotCarryOut)) throw error
    await sql`rollback to savepoint step`.execute(trx)
    return false
  }
}

/** The people asked by these requests, as they are now. A `sign_in_reset` stores no household: it is the user's own. */
async function peopleAsked(on: Kysely<DB>, requests: string[]) {
  const people = await on
    .selectFrom('access_request_people')
    .innerJoin('users', 'users.id', 'user_id')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .leftJoin('users as subject', 'subject.id', 'subject_user_id')
    .select(['request_id', 'answer', counts.as('able')])
    .select(
      sql<boolean>`users.role = 'admin'
        and users.household_id is not distinct from coalesce(access_requests.household_id, subject.household_id)`.as(
        'admin'
      )
    )
    .where('request_id', 'in', requests)
    .execute()
  return people as (Asked & { request_id: string })[]
}

/** Decides a locked, open request, and carries it out and closes it when its time has come. */
async function decide(trx: Trx, request: Request, actor: string | null): Promise<'open' | Outcome> {
  const people = await peopleAsked(trx, [request.id])
  const proposer =
    request.proposer_user_id === null
      ? null
      : await trx
          .selectFrom('users')
          .select(['household_id', isAble.as('able')])
          .where('id', '=', request.proposer_user_id)
          .executeTakeFirstOrThrow()

  const state = {
    kind: request.kind,
    createdAt: request.created_at,
    objected: request.objected_at !== null,
    adminDecides: request.admin_decides,
    proposer: proposer && { able: proposer.able, inHousehold: proposer.household_id === request.household_id },
  }
  const decided = outcome(state, people, new Date())
  if (decided === 'open') return 'open'
  const ended = decided === 'done' && !(await carryOut(trx, request, actor)) ? 'lapsed' : decided
  await close(trx, request, ended, actor)
  return ended
}

/** The request, locked: whoever comes second waits here and then sees what the first left. */
const lock = (trx: Trx, id: string) =>
  trx.selectFrom('access_requests').selectAll().where('id', '=', id).forUpdate().executeTakeFirst()

export type NewRequest = {
  kind: string
  proposer: string | null
  subject?: string
  household?: string
  detail?: RequestDetail
  once?: string
  asked: string[]
  /** An admin's answer alone decides it, and with nobody asked it is done at once. The caller has asked `ableAdmins`. */
  adminDecides?: boolean
}

/** Makes a request and decides it at once. The caller has asked who may propose it. */
export async function openRequest(input: NewRequest, trx: Trx): Promise<{ id: string; outcome: 'open' | Outcome }> {
  const { kind, proposer, subject, household, detail, once } = input
  const request = await trx
    .insertInto('access_requests')
    .values({
      kind,
      proposer_user_id: proposer,
      subject_user_id: subject,
      household_id: household,
      detail: JSON.stringify(detail ?? {}),
      once,
      admin_decides: input.adminDecides,
    })
    .returningAll()
    .executeTakeFirstOrThrow()
    .catch((error) => {
      const twice = error instanceof DatabaseError && error.constraint === 'access_requests_once'
      throw twice ? new Refusal('users.alreadyOpen') : error
    })

  const asked = [...new Set(input.asked)].filter((id) => id !== proposer && id !== subject)
  if (asked.length > 0) {
    await trx
      .insertInto('access_request_people')
      .values(asked.map((user_id) => ({ request_id: request.id, user_id })))
      .execute()
  }
  await writePeopleEvent(trx, { kind: 'request_made', actor: proposer, subject, detail: about(request, {}) })
  return { id: request.id, outcome: await decide(trx, request, proposer) }
}

/** What a form that may make a request is told. `done`: the step took effect at once. */
export type Proposed = { ok: true; done: boolean }

/** `openRequest` for a person's proposal. One that lapses at once was overtaken by another change: nothing is kept. */
export async function propose(input: NewRequest, trx: Trx): Promise<Proposed> {
  const { outcome } = await openRequest(input, trx)
  if (outcome === 'lapsed') throw new Refusal('requests.failed')
  return { ok: true, done: outcome === 'done' }
}

/** Changes an open request for the signed-in user, who is refused in `run` when they may not, and decides it again. */
async function change(id: string, run: (trx: Trx, request: Request, user: string) => Promise<void>) {
  const user = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a request')
  await allOrNothing(`the request ${id}`, async (trx) => {
    const request = await lock(trx, id)
    if (!request) throw new AccessDenied('there is no such request')
    if (request.closed_at) throw new Refusal('requests.closed')
    await run(trx, request, user.id)
  })
}

/** For one of the people asked, once. A `sign_in_reset` is answered through `reset.ts` only, which asks for the code. */
export function answer(id: string, given: 'approve' | 'refuse', throughReset = false) {
  return change(id, async (trx, request, user) => {
    if (request.kind === 'sign_in_reset' && !throughReset) throw new AccessDenied('a reset needs its code')
    const { numUpdatedRows } = await trx
      .updateTable('access_request_people')
      .set({ answer: given, answered_at: sql`now()` })
      .where('request_id', '=', request.id)
      .where('user_id', '=', user)
      .where('answer', 'is', null)
      .executeTakeFirst()
    if (!numUpdatedRows) throw new AccessDenied('the user has no answer to give')
    const detail = about(request, { answer: given })
    await writePeopleEvent(trx, { kind: 'request_answered', actor: user, subject: request.subject_user_id, detail })
    await decide(trx, request, user)
  })
}

/** For the person whom a step against them is about: it ends the request at once. */
export function object(id: string) {
  return change(id, async (trx, request, user) => {
    if (!canBeObjectedTo(request.kind) || request.admin_decides || request.subject_user_id !== user)
      throw new AccessDenied('not theirs to object')
    const objected = await trx
      .updateTable('access_requests')
      .set({ objected_at: sql`now()` })
      .where('id', '=', request.id)
      .returningAll()
      .executeTakeFirstOrThrow()
    await writePeopleEvent(trx, { kind: 'request_objected', actor: user, subject: user, detail: about(request, {}) })
    await decide(trx, objected, user)
  })
}

/** For the proposer. */
export function withdraw(id: string) {
  return change(id, async (trx, request, user) => {
    if (request.proposer_user_id !== user) throw new AccessDenied('not theirs to withdraw')
    await close(trx, request, 'withdrawn', user)
  })
}

const openWith = (kind: string, once: string) =>
  db.selectFrom('access_requests').where('kind', '=', kind).where('once', '=', once).where('closed_at', 'is', null)

/** Whether the user's own request of this kind for `once` is open. The caller has asked who may know. */
export async function waitingFor(kind: string, once: string, proposer: string) {
  const open = await openWith(kind, once).select('id').where('proposer_user_id', '=', proposer).executeTakeFirst()
  return open !== undefined
}

/**
 * Closes an open request of this kind for `once`, to make place for a new one. False when the user's own is in the way,
 * unless that one gives way too: what an admin does alone waits for no older request.
 */
export async function makeWay(kind: string, once: string, proposer: string, trx: Trx, ownToo = false) {
  const open = await trx
    .selectFrom('access_requests')
    .selectAll()
    .where('kind', '=', kind)
    .where('once', '=', once)
    .where('closed_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!open) return true
  if (open.proposer_user_id === proposer && !ownToo) return false
  await close(trx, open, 'lapsed', proposer)
  return true
}

/**
 * Decides every request whose time is up. Then it gives each household without an admin one. Nothing on the server runs by
 * the clock, so `currentUser` calls it before it looks the session up. React keeps it to once for one render.
 */
export const settle = cache(async () => {
  const due = await db
    .selectFrom('access_requests')
    .select('id')
    .where('closed_at', 'is', null)
    .where('created_at', '<=', new Date(Date.now() - ANSWER_TIME))
    .orderBy('created_at')
    .execute()
  for (const { id } of due) {
    try {
      await db.transaction().execute(async (trx) => {
        const request = await lock(trx, id)
        if (request && !request.closed_at) await decide(trx, request, null)
      })
    } catch (error) {
      // The others go on, so no request can shut people out.
      logFailure(`the request ${id}`, error)
    }
  }
  await fillAdmins()
})

export type OpenRequest = {
  id: string
  kind: string
  /** What the signed-in user is to it. */
  role: 'asked' | 'subject' | 'proposer'
  /** Display names; the household is null for a proposer whom it is not told. */
  proposer: string | null
  person?: string
  username?: string
  household: string | null
  /** While somebody counts, the approvals; null when nobody does any more. */
  approvals: { approved: number; needed: number } | null
  anybodyAsked: boolean
  /** The day in UTC on which the time given ends; null when nobody counts and time will not carry it out. */
  until: string | null
}

/** The day of a time, in UTC. */
export const dayOf = (time: Date) => time.toISOString().slice(0, 10)

/**
 * The open requests that wait for the signed-in user, are about them, or were made by them, newest first. A
 * `sign_in_reset` about them is among these for as long as it could still lead to a new sign-in, also when it is closed.
 */
export async function openRequests(): Promise<OpenRequest[]> {
  const { id: user } = await requireUser()
  const rows = await db
    .selectFrom('access_requests')
    .leftJoin('users as proposer', 'proposer.id', 'proposer_user_id')
    .selectAll('access_requests')
    .select('proposer.display_name as proposer_name')
    .where((eb) =>
      eb.or([
        eb('closed_at', 'is', null).and(
          eb.or([
            eb('proposer_user_id', '=', user),
            eb('subject_user_id', '=', user),
            eb.exists(
              eb
                .selectFrom('access_request_people')
                .select('user_id')
                .whereRef('request_id', '=', 'access_requests.id')
                .where('user_id', '=', user)
                .where('answer', 'is', null)
            ),
          ])
        ),
        eb('subject_user_id', '=', user).and(
          eb.exists(
            eb
              .selectFrom('access_resets')
              .select('request_id')
              .whereRef('request_id', '=', 'access_requests.id')
              .where(isAlive)
          )
        ),
      ])
    )
    .orderBy('access_requests.created_at', 'desc')
    .execute()
  if (rows.length === 0) return []

  const people = await peopleAsked(
    db,
    rows.map(({ id }) => id)
  )

  return rows.map((row) => {
    const role = row.proposer_user_id === user ? 'proposer' : row.subject_user_id === user ? 'subject' : 'asked'
    const { person, username, household } = row.detail as RequestDetail
    const asked = people.filter(({ request_id }) => request_id === row.id)
    const { counting, approved, needed } = tally(row.created_at, asked, new Date(), row.admin_decides)
    const waitsLonger = canBeObjectedTo(row.kind) && !row.admin_decides
    const time = counting > 0 ? ANSWER_TIME : waitsLonger ? SILENCE_TIME : null
    return {
      id: row.id,
      kind: row.kind,
      role,
      proposer: row.proposer_name,
      person,
      username,
      // Only the people asked and the subject are told which household it is; a new user's is the proposer's own.
      household: role === 'proposer' && row.kind !== 'user_add' ? null : (household ?? null),
      approvals: counting > 0 ? { approved, needed } : null,
      anybodyAsked: asked.length > 0,
      until: time === null ? null : dayOf(new Date(row.created_at.getTime() + time)),
    }
  })
}

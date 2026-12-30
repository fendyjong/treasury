import { db } from '@/db/client'
import { sql } from 'kysely'
import { cookies, headers } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { readNewKey, readNewPassword, setCredentials } from './credentials'
import { writeEvent } from './events'
import { hashPassword } from './password'
import { approversOf } from './request-kinds'
import { allOrNothing, answer, closeOpen, isId, openRequest, Refusal, settle, type Request, type Trx } from './requests'
import { ableAdmins, lockHousehold } from './roles'
import { hashToken, setSignedInCookies } from './session'
import { sessionCookieOptions } from './session-cookie'
import { hashSetupCode, LETTERS } from './setup-code'
import { cleanUsername } from './username'

const KIND = 'sign_in_reset'
const RESET_COOKIE = 'reset'
const MOST_OPEN = 10
/** 14 days of answers, 7 of waiting and 7 of use, and time to spare: a request is settled only when somebody looks. */
const COOKIE_AGE = 60 * 24 * 60 * 60

// For a query on `access_resets` joined with `access_requests`. Whether the user is switched off is asked beside them.
const isUsable = sql<boolean>`(access_resets.ended_at is null and access_requests.outcome = 'done'
  and access_resets.usable_from <= now() and access_resets.usable_from >= now() - interval '7 days')`
/**
 * The reset can still lead to a new sign-in, or ended without an approval so lately that both sides are still told of it.
 * The 44 days are the 14 for answers and 30 in which they are told how it ended, as long as a server admin's steps are
 * told. They count from the request, so one refused early and one never answered go on the same day.
 */
export const isAlive = sql<boolean>`(access_resets.ended_at is null and (
  access_requests.closed_at is null
  or (access_requests.outcome = 'done' and access_resets.usable_from >= now() - interval '7 days')
  or (access_requests.outcome in ('refused', 'lapsed') and access_requests.created_at >= now() - interval '44 days')))`

/** The code of a device, made from its token, so it can be shown again while the database holds only its hash. */
export function codeOf(token: string) {
  const bits = createHash('sha256').update(`code:${token}`).digest().readUIntBE(0, 5)
  const letters = Array.from({ length: 8 }, (_, at) => LETTERS[Math.floor(bits / 32 ** (7 - at)) % 32]).join('')
  return `${letters.slice(0, 4)}-${letters.slice(4)}`
}

/** The token of this device. The cookie is read first: that keeps the query out of a build, which has no database. */
async function deviceToken() {
  const token = (await cookies()).get(RESET_COOKIE)?.value
  await settle()
  return token || null
}

/** An age of 0 deletes the cookie. `delete` would not: it leaves the path out, and the browser keeps the cookie. */
async function setResetCookie(token: string, maxAge: number) {
  const options = { ...sessionCookieOptions(await headers()), path: '/sign-in', maxAge }
  ;(await cookies()).set(RESET_COOKIE, token, options)
}

/**
 * To stop or to finish, the user's row is locked first, as asking does, so two of these are taken one after the other. An
 * answer and starting again lock only their own request: it is closed once.
 */
const lockUser = (trx: Trx, id: string) =>
  trx.selectFrom('users').select(['id', 'locale']).where('id', '=', id).forNoKeyUpdate().executeTakeFirst()

/** Closes the open request that this device made, about the given user or about anybody. */
async function withdrawOwn(trx: Trx, token: string, subject?: string) {
  const own = await trx
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .select(['request_id', 'subject_user_id'])
    .where('token_hash', '=', hashToken(token))
    .executeTakeFirst()
  if (!own?.subject_user_id || (subject && own.subject_user_id !== subject)) return
  const closed = await closeOpen(
    trx,
    { kind: KIND, subject: own.subject_user_id, id: own.request_id },
    'withdrawn',
    null
  )
  if (closed.length > 0) await endResets(trx, closed)
}

const endResets = (trx: Trx, requests: string[]) =>
  trx
    .updateTable('access_resets')
    .set({ ended_at: sql`now()` })
    .where('request_id', 'in', requests)
    .execute()

/** Asks for a reset. An unknown name, or one that cannot be reset, gets a code as well, and nothing is stored for it. */
export async function ask(typed: string) {
  const own = await deviceToken()
  const username = cleanUsername(typed)
  const token = randomBytes(32).toString('base64url')
  if (username) await db.transaction().execute((trx) => askFor(trx, username, token, own))
  await setResetCookie(token, COOKIE_AGE)
}

async function askFor(trx: Trx, username: string, token: string, own: string | null) {
  const user = await trx
    .selectFrom('users')
    .select(['id', 'display_name as person', 'role', 'household_id'])
    .where('username', '=', username)
    .where('switched_off_at', 'is', null)
    // Set while a user who was added has never been in.
    .where('added_by', 'is', null)
    .forNoKeyUpdate()
    .executeTakeFirst()
  if (!user) return
  await lockHousehold(trx, user.household_id)
  const admins = await ableAdmins(trx, user.household_id)
  const adminDecides = user.role !== 'admin' && admins.length > 0
  const asked = adminDecides ? admins : await approversOf(trx, user.id)
  if (asked.length === 0) throw new Refusal('reset.nobody')

  if (own) await withdrawOwn(trx, own, user.id)
  const open = await trx
    .selectFrom('access_requests')
    .select('id')
    .where('kind', '=', KIND)
    .where('subject_user_id', '=', user.id)
    .where('closed_at', 'is', null)
    .execute()
  if (open.length >= MOST_OPEN) throw new Refusal('reset.tooMany')

  const detail = { person: user.person, username }
  const { id } = await openRequest({ kind: KIND, proposer: null, subject: user.id, detail, asked, adminDecides }, trx)
  await trx
    .insertInto('access_resets')
    .values({ request_id: id, token_hash: hashToken(token), code_hash: hashSetupCode(codeOf(token)) })
    .execute()
  await writeEvent(trx, { kind: 'reset_asked', subject: user.id, detail: { request: id } })
}

/** Forgets the reset of this device. */
export async function forget() {
  const token = await deviceToken()
  if (token) await db.transaction().execute((trx) => withdrawOwn(trx, token))
  await setResetCookie('', 0)
}

export type DeviceReset =
  | { state: 'none' | 'ended' | 'unanswered' | 'refused' }
  | { state: 'open'; code: string }
  | { state: 'waits'; from: Date }
  | { state: 'usable'; username: string }

/** How the reset of this device stands. */
export async function deviceReset(): Promise<DeviceReset> {
  const token = await deviceToken()
  if (!token) return { state: 'none' }
  const found = await db
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .leftJoin('users', (join) => join.onRef('users.id', '=', 'subject_user_id').on('users.switched_off_at', 'is', null))
    .where('token_hash', '=', hashToken(token))
    .select(['username', 'outcome', 'usable_from', isAlive.as('alive'), isUsable.as('usable')])
    .select(sql<boolean>`access_requests.created_at > now() - interval '14 days'`.as('young'))
    .executeTakeFirst()

  // Nothing says whether the name exists: the code that leads nowhere is shown like any other.
  if (!found) return { state: 'open', code: codeOf(token) }
  if (!found.username || !found.alive) return { state: 'ended' }
  if (!found.outcome) return { state: 'open', code: codeOf(token) }
  if (found.usable) return { state: 'usable', username: found.username }
  if (found.outcome === 'done') return { state: 'waits', from: found.usable_from! }
  if (!found.young) return { state: 'unanswered' }
  return { state: found.outcome === 'refused' ? 'refused' : 'ended' }
}

/**
 * The step of the kind. It waits 7 days, however many approved: an admin alone can make approvers, and the user needs the
 * time to stop a reset that somebody else asked in their name.
 */
export async function allowReset({ id, subject_user_id }: Request, trx: Trx) {
  await trx
    .updateTable('access_resets')
    .set({ usable_from: sql`now() + interval '7 days'` })
    .where('request_id', '=', id)
    .execute()
  await writeEvent(trx, { kind: 'reset_approved', subject: subject_user_id!, detail: { request: id } })
}

/** The open resets of the user that wait for the signed-in user's answer, shown on their page or not. */
async function waiting(subject: string) {
  const { id: user } = await requireUser()
  const rows = isId(subject)
    ? await db
        .selectFrom('access_resets')
        .innerJoin('access_requests', 'access_requests.id', 'access_resets.request_id')
        .innerJoin('access_request_people as mine', 'mine.request_id', 'access_resets.request_id')
        .select(['access_resets.request_id as id', 'code_hash'])
        .where('subject_user_id', '=', subject)
        .where('closed_at', 'is', null)
        .where('mine.user_id', '=', user)
        .where('mine.answer', 'is', null)
        .orderBy('access_requests.created_at')
        .execute()
    : []
  if (rows.length === 0) throw new Refusal('requests.closed')
  return rows
}

/** Approves the one reset of the user to which the code belongs. */
export async function approve(subject: string, typed: string) {
  const code = hashSetupCode(typed)
  const reset = (await waiting(subject)).find(({ code_hash }) => code_hash.equals(code))
  if (!reset) throw new Refusal('reset.codeWrong')
  await answer(reset.id, 'approve', true)
}

/** Refuses every reset of the user that waits for the signed-in user's answer. */
export async function refuse(subject: string) {
  let refused = 0
  for (const { id } of await waiting(subject)) {
    try {
      await answer(id, 'refuse', true)
      refused++
    } catch (error) {
      // Meanwhile somebody else's answer closed this one, or the user answered it in another window.
      const isAnswered = error instanceof AccessDenied || (error instanceof Refusal && error.key === 'requests.closed')
      if (!isAnswered) throw error
    }
  }
  if (refused === 0) throw new Refusal('requests.closed')
}

/** Stops every reset of the signed-in user that could still lead to a new sign-in. */
export async function stop() {
  const { id: user } = await requireUser()
  await allOrNothing('stopping a reset', async (trx) => {
    await lockUser(trx, user)
    const closed = await closeOpen(trx, { kind: KIND, subject: user }, 'objected', user)
    // After the open ones are closed: one that was approved a moment ago is among these.
    const others = await trx
      .selectFrom('access_resets')
      .innerJoin('access_requests', 'access_requests.id', 'request_id')
      .select('request_id')
      .where('subject_user_id', '=', user)
      .where(isAlive)
      .execute()
    const stopped = [...closed, ...others.map(({ request_id }) => request_id)]
    if (stopped.length > 0) await endResets(trx, stopped)
    for (const request of stopped)
      await writeEvent(trx, { kind: 'reset_stopped', actor: user, subject: user, detail: { request } })
  })
}

/** The usable reset of this device. */
const usable = (on: typeof db | Trx, token: string) =>
  on
    .selectFrom('access_resets')
    .innerJoin('access_requests', 'access_requests.id', 'request_id')
    .innerJoin('users', 'users.id', 'subject_user_id')
    .select(['request_id as request', 'users.id as user'])
    .where('token_hash', '=', hashToken(token))
    .where('users.switched_off_at', 'is', null)
    .where(isUsable)

/** Sets the new password and authenticator and signs in. Gives the reason when it may not. */
export async function finish(form: FormData) {
  const ended = { ok: false, error: 'ended' } as const
  const token = await deviceToken()
  const found = token ? await usable(db, token).executeTakeFirst() : undefined
  if (!token || !found) return ended
  const password = readNewPassword(form)
  if (!password.ok) return password
  const authenticator = readNewKey(form)
  if (!authenticator.ok) return authenticator

  // Before the transaction, so nothing is hashed while a row is locked.
  const password_hash = await hashPassword(password.password)
  const done = await db.transaction().execute(async (trx) => {
    const user = await lockUser(trx, found.user)
    // Again, under the lock: of two sent at once the second finds it used, and it may have been stopped.
    const reset = await usable(trx, token).forUpdate('access_resets').executeTakeFirst()
    if (!user || !reset) return null
    const { id, locale } = user
    const session = await setCredentials(id, password_hash, authenticator.key, authenticator.step, trx)
    await writeEvent(trx, { kind: 'reset_used', actor: id, subject: id, detail: { request: reset.request } })
    return { session, locale }
  })
  if (!done) return ended

  await setSignedInCookies(done.session, done.locale)
  await setResetCookie('', 0)
  return { ok: true } as const
}

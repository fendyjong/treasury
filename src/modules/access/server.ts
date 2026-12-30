import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { sql, type Kysely } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, requireServerAdmin, type User } from './check'
import { countries } from './countries'
import { endResetsOf } from './credentials'
import { SILENCE_TIME } from './request-outcome'
import { allOrNothing, isAble, isId, openRequest, Refusal, writePeopleEvent } from './requests'
import { ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
import { cleanName, cleanUsername } from './username'

// What a server admin does on the page Server: about people only. Nothing here reads a book, a document or an asset.

/** A step against an admin that the admin can stop by objecting. */
type Step = 'user_off' | 'role_take'

/**
 * The steps this server admin may overrule an objection to: stopped by one within the last 60 days, proposed by nobody of
 * their own household, themself included, and not carried out since. It counts only while the user is of the household that
 * the step was about.
 */
const objections = (on: Kysely<DB>, { householdId }: User) =>
  on
    .selectFrom('access_requests')
    .innerJoin('users as proposer', 'proposer.id', 'proposer_user_id')
    .innerJoin('users as subject', 'subject.id', 'subject_user_id')
    .whereRef('subject.household_id', '=', 'access_requests.household_id')
    .select(['subject_user_id', sql<Step>`access_requests.kind`.as('kind')])
    .where('access_requests.kind', 'in', ['user_off', 'role_take'])
    // Not by the outcome alone: one whose proposer was switched off meanwhile ends as `lapsed`, and the objection holds.
    .where('objected_at', 'is not', null)
    .where('outcome', '<>', 'done')
    .where('closed_at', '>', new Date(Date.now() - SILENCE_TIME))
    .where('proposer.household_id', '<>', householdId)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('access_requests as later')
            .select('later.id')
            .whereRef('later.kind', '=', 'access_requests.kind')
            .whereRef('later.subject_user_id', '=', 'access_requests.subject_user_id')
            .where('later.outcome', '=', 'done')
            .whereRef('later.closed_at', '>', 'access_requests.closed_at')
        )
      )
    )

/** Every household with its users, by name. */
export async function everyone() {
  const admin = await requireServerAdmin()
  const households = await db
    .selectFrom('households')
    .leftJoin('households as origin', 'origin.id', 'households.parent_id')
    .select(['households.id', 'households.name', 'origin.name as from'])
    .orderBy('households.name')
    .orderBy('households.id')
    .execute()
  const users = await db
    .selectFrom('users')
    .select(['id', 'display_name as name', 'username', 'household_id', 'server_admin as serverAdmin'])
    // The table allows these three only.
    .select(sql<Role>`role`.as('role'))
    .select(
      sql<'on' | 'off' | 'new'>`case when switched_off_at is not null then 'off'
        when password_hash is null then 'new' else 'on' end`.as('state')
    )
    .orderBy('display_name')
    .orderBy('username')
    .execute()
  const objected = await objections(db, admin).execute()

  return households.map((household) => {
    const own = users
      .filter(({ household_id }) => household_id === household.id)
      .map(({ id, name, username, role, state, serverAdmin }) => {
        const kinds = objected.filter(({ subject_user_id }) => subject_user_id === id).map(({ kind }) => kind)
        return { id, name, username, role, state, serverAdmin, objected: [...new Set(kinds)] }
      })
    const on = own.filter(({ state }) => state !== 'off')
    return { ...household, noAdmin: on.length > 0 && !on.some(({ role }) => role === 'admin'), users: own }
  })
}

type NewHousehold = { household: string; country: string; username: string; displayName: string }

/** Starts a household that comes from none, with its first user as its admin, and gives that user's setup code. */
export async function startFor(typed: NewHousehold) {
  const { id: actor } = await requireServerAdmin()
  const { country } = typed
  if (!countries.includes(country)) throw new AccessDenied('a country that is not offered')
  const name = cleanName(typed.household)
  const display_name = cleanName(typed.displayName)
  if (!name || !display_name) throw new Refusal('taxpayers.nameLength')
  const username = cleanUsername(typed.username)
  if (!username) throw new Refusal('users.usernameInvalid')

  const code = newSetupCode()
  await allOrNothing('starting a household for a newcomer', async (trx) => {
    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
    if (taken) throw new Refusal('users.usernameTaken')
    const { id: household } = await trx
      .insertInto('households')
      .values({ name, country })
      .returning('id')
      .executeTakeFirstOrThrow()
    const setup = { setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() }
    const { id: subject } = await trx
      .insertInto('users')
      .values({ username, display_name, household_id: household, role: 'admin', added_by: actor, ...setup })
      .returning('id')
      .executeTakeFirstOrThrow()
      .catch((error) => {
        const twice = error instanceof DatabaseError && error.constraint === 'users_username_key'
        throw twice ? new Refusal('users.usernameTaken') : error
      })
    await writePeopleEvent(trx, { kind: 'household_started', actor, subject, detail: { household, from: null } })
    await writePeopleEvent(trx, { kind: 'user_added', actor, subject, detail: { household } })
  })
  return code
}

/**
 * Ends the sign-in of a user at once and gives a new setup code, as the command `reset` on the server does. Not for a user
 * of the server admin's own household, themself included, nor for another server admin: the command does that.
 */
export async function resetNow(user: string) {
  const { id: actor, displayName: by, householdId } = await requireServerAdmin()
  if (!isId(user)) throw new AccessDenied('no id of a user')
  const code = newSetupCode()
  await allOrNothing('resetting a sign-in', async (trx) => {
    const subject = await trx
      .selectFrom('users')
      .select(['id', 'display_name as person', 'household_id as household'])
      .where('id', '=', user)
      .where('id', '<>', actor)
      .where('household_id', '<>', householdId)
      .where('switched_off_at', 'is', null)
      .where('server_admin', '=', false)
      .forUpdate()
      .executeTakeFirst()
    if (!subject) throw new AccessDenied('no user whose sign-in a server admin resets')
    const { id, person, household } = subject
    await trx
      .updateTable('users')
      .set({
        password_hash: null,
        totp_secret: null,
        totp_last_step: null,
        setup_code_hash: hashSetupCode(code),
        setup_code_expires_at: setupCodeExpiry(),
      })
      .where('id', '=', id)
      .execute()
    await trx.deleteFrom('sessions').where('user_id', '=', id).execute()
    await trx.deleteFrom('sign_in_attempts').where('user_id', '=', id).execute()
    await endResetsOf(trx, id, 'lapsed', actor)
    // The names too: the household is told for 30 days, also when one of the two is deleted meanwhile.
    await writePeopleEvent(trx, { kind: 'admin_reset', actor, subject: id, detail: { household, person, by } })
  })
  return code
}

/**
 * Carries out at once the step against an admin that the admin stopped by objecting. It is a request like any other, which
 * nobody is asked about, so the steps of `user_off` and `role_take` do the work.
 */
export async function overrule(user: string, what: 'off' | 'take') {
  const admin = await requireServerAdmin()
  const { id: actor } = admin
  if (!isId(user)) throw new AccessDenied('no id of a user')
  const kind: Step = what === 'off' ? 'user_off' : 'role_take'

  await allOrNothing('overruling an objection', async (trx) => {
    // The user's row first and then the household, in the order in which a proposal holds them.
    const subject = await trx
      .selectFrom('users')
      .innerJoin('households', 'households.id', 'household_id')
      .select([
        'users.id',
        'username',
        'display_name as person',
        'role',
        'household_id',
        'households.name as household',
      ])
      .where('users.id', '=', user)
      .where(isAble)
      .forNoKeyUpdate('users')
      .executeTakeFirst()
    if (subject?.role !== 'admin' || subject.household_id === admin.householdId)
      throw new AccessDenied('no able admin of another household')
    const { id, username, person, household_id: household } = subject
    await lockHousehold(trx, household)
    const objected = await objections(trx, admin)
      .where('subject_user_id', '=', id)
      .where('access_requests.kind', '=', kind)
      .executeTakeFirst()
    if (!objected) throw new AccessDenied('no objection of theirs to overrule')
    if (what === 'take' && isOnlyAdmin(await ableUsersOf(trx, household), id)) throw new Refusal('role.lastAdmin')

    const detail = { person, username, household: subject.household }
    const about = { subject: id, household, detail, once: id }
    // Not `proposeAgainst`, which refuses because of the objection, nor `propose`, which does not tell the request's id.
    const made = await openRequest({ kind, proposer: actor, ...about, asked: [], adminDecides: true }, trx)
    if (made.outcome !== 'done') throw new Refusal('requests.failed')
    await writePeopleEvent(trx, {
      kind: 'overruled',
      actor,
      subject: id,
      detail: { household, kind, request: made.id },
    })
  })
}

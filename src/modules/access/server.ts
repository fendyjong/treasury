import { db } from '@/db/client'
import { sql } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, requireServerAdmin } from './check'
import { countries } from './countries'
import { allOrNothing, isId, openRequest, propose, Refusal, writePeopleEvent } from './requests'
import { ableUsersOf, lockHousehold, type Role } from './roles'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
import { cleanName, cleanUsername } from './username'

// What a server admin does on the page Server: about people only. Nothing here reads a book, a document or an asset.

/**
 * For a query on `users`: whether a server admin may switch the user on again. The newest switching off was a server
 * admin's, and nobody of the household can sign in.
 */
const mayReturn = sql<boolean>`(users.switched_off_at is not null
  and not exists (
    select from users as others
    where others.household_id = users.household_id and others.switched_off_at is null and others.password_hash is not null
  )
  and exists (
    select from access_events
    where kind = 'admin_removed' and detail ->> 'request' = (
      select id::text from access_requests
      where kind = 'user_off' and outcome = 'done' and subject_user_id = users.id
      order by created_at desc limit 1
    )
  ))`

/** Every household with its users, by name. */
export async function everyone() {
  await requireServerAdmin()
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
    .select(mayReturn.as('mayReturn'))
    .orderBy('display_name')
    .orderBy('username')
    .execute()

  return households.map((household) => {
    const own = users
      .filter(({ household_id }) => household_id === household.id)
      .map(({ household_id: _, ...user }) => user)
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
 * Takes the admin role from an admin, or switches one off, at once and in every household. It is a request like any other,
 * which nobody is asked about: the steps of `role_take` and `user_off` do the work, and who follows as admin is read from it.
 */
export async function removeAdmin(user: string, what: 'off' | 'take') {
  const { id: actor } = await requireServerAdmin()
  if (!isId(user)) throw new AccessDenied('no id of a user')
  const kind = what === 'off' ? 'user_off' : 'role_take'

  await allOrNothing('removing an admin', async (trx) => {
    // The user's row first and then the household, in the order in which an admin's step holds them.
    const subject = await trx
      .selectFrom('users')
      .innerJoin('households', 'households.id', 'household_id')
      .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
      .where('users.id', '=', user)
      .where('users.id', '<>', actor)
      .where('role', '=', 'admin')
      .where('switched_off_at', 'is', null)
      // Another server admin is not switched off by one alone.
      .$if(what === 'off', (query) => query.where('server_admin', '=', false))
      .forNoKeyUpdate('users')
      .executeTakeFirst()
    if (!subject) throw new AccessDenied('no admin whom a server admin removes')
    const { id, username, person, household_id: household } = subject
    await lockHousehold(trx, household)
    if (what === 'take' && !(await ableUsersOf(trx, household)).some((able) => able.id !== id))
      throw new Refusal('role.lastAdmin')

    const detail = { person, username, household: subject.household }
    const about = { subject: id, household, detail, once: id }
    // Not `propose`, which does not tell the request's id.
    const made = await openRequest({ kind, proposer: actor, ...about, asked: [], adminDecides: true }, trx)
    if (made.outcome !== 'done') throw new Refusal('requests.failed')
    await writePeopleEvent(trx, {
      kind: 'admin_removed',
      actor,
      subject: id,
      detail: { household, kind, request: made.id },
    })
  })
}

/** Switches on again whom a server admin switched off, at once and while nobody else of the household can sign in. */
export async function switchOnAgain(user: string) {
  const { id: actor } = await requireServerAdmin()
  if (!isId(user)) throw new AccessDenied('no id of a user')

  await allOrNothing('switching a user on again', async (trx) => {
    // The user's row first and then the household, as in `removeAdmin`.
    const held = await trx
      .selectFrom('users')
      .select('household_id')
      .where('id', '=', user)
      .forNoKeyUpdate()
      .executeTakeFirst()
    if (held) await lockHousehold(trx, held.household_id)
    const subject = await trx
      .selectFrom('users')
      .innerJoin('households', 'households.id', 'household_id')
      .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
      .where('users.id', '=', user)
      .where(mayReturn)
      .executeTakeFirst()
    if (!subject) throw new AccessDenied('nobody whom a server admin switches on again')
    const { id, username, person, household_id: household } = subject
    const about = { subject: id, household, detail: { person, username, household: subject.household }, once: id }
    await propose({ kind: 'user_on', proposer: actor, ...about, asked: [], adminDecides: true }, trx)
  })
}

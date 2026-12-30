import { db } from '@/db/client'
import { sql } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { countries } from './countries'
import { SILENCE_TIME } from './request-outcome'
import {
  allOrNothing,
  CannotCarryOut,
  isAble,
  isId,
  makeWay,
  propose,
  Refusal,
  tryDelete,
  writePeopleEvent,
  type NewRequest,
  type Proposed,
  type Request,
  type RequestDetail,
  type Trx,
} from './requests'
import { allowReset } from './reset'
import { ableAdmins, ableUsersOf, isOnlyAdmin, lockHousehold, type Role } from './roles'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from './setup-code'
import { carryOutHandOver, switchOff } from './succession'
import { cleanName, cleanUsername } from './username'

type Step = (request: Request, trx: Trx, actor: string | null) => Promise<void>

/** What each kind of request does when it takes effect. A new kind is one more entry here, with a function to propose it. */
export const steps: Record<string, Step> = {
  user_add: addUser,
  user_off: (...of) => switchOff(...of),
  user_on: switchOn,
  role_take: takeRole,
  household_join: joinHousehold,
  taxpayer_hand_over: (...of) => carryOutHandOver(...of),
  household_delete: deleteHousehold,
  sign_in_reset: (request, trx) => allowReset(request, trx),
}

/** Everybody who could approve a step for the user, without the user. */
export async function approversOf(trx: Trx, user: string) {
  const { rows } = await sql<{ id: string }>`select access_approvers(${user}) as id`.execute(trx)
  return rows.map(({ id }) => id)
}

async function householdApproversOf(trx: Trx, household: string) {
  const { rows } = await sql<{ id: string }>`select access_household_approvers(${household}) as id`.execute(trx)
  return rows.map(({ id }) => id)
}

/** Another user by the name typed in a form, switched off or not. */
export async function otherUser(trx: Trx, typed: string, self: string) {
  const username = cleanUsername(typed)
  const found =
    username &&
    (await trx
      .selectFrom('users')
      .innerJoin('households', 'households.id', 'household_id')
      .select(['users.id', 'username', 'display_name as person', 'household_id', 'households.name as household'])
      .select(['role', 'successor_user_id', 'switched_off_at', isAble.as('able')])
      .where('username', '=', username)
      .executeTakeFirst())
  if (!found) throw new Refusal('users.notFound')
  if (found.id === self) throw new Refusal('users.self')
  return found
}

/**
 * The user a step is about, with the able admins of their household. Both rows are held, the user's first, so neither the
 * role, the household nor the admins change before the commit.
 */
async function subjectOf(trx: Trx, typed: string, proposer: string) {
  const { id } = await otherUser(trx, typed, proposer)
  await trx.selectFrom('users').select('id').where('id', '=', id).forNoKeyUpdate().execute()
  // Again: before the row was held it could still change.
  const user = await otherUser(trx, typed, proposer)
  await lockHousehold(trx, user.household_id)
  const related = await approversOf(trx, id)
  // Whether the name exists is not told to somebody who has nothing to do with the user.
  if (!related.includes(proposer) && user.successor_user_id !== proposer) throw new Refusal('users.notFound')
  return { ...user, related, admins: await ableAdmins(trx, user.household_id) }
}

/** The household of a user, as it is now. */
export const householdOf = (trx: Trx, user: string) =>
  trx
    .selectFrom('users')
    .innerJoin('households', 'households.id', 'household_id')
    .select(['households.id', 'households.name'])
    .where('users.id', '=', user)
    .executeTakeFirstOrThrow()

export async function proposeUser(displayName: string, typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  const person = cleanName(displayName)
  if (!person) throw new Refusal('taxpayers.nameLength')
  const username = cleanUsername(typed)
  if (!username) throw new Refusal('users.usernameInvalid')

  return allOrNothing('adding a user', async (trx) => {
    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
    if (taken) throw new Refusal('users.usernameTaken')
    const { id: household, name } = await householdOf(trx, proposer)
    await lockHousehold(trx, household)
    const admins = await ableAdmins(trx, household)
    const adminDecides = admins.length > 0
    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
    if (adminDecides) await makeWay('user_add', username, proposer, trx, true)
    const detail = { person, username, household: name }
    const asked = adminDecides ? [] : (await ableUsersOf(trx, household)).map(({ id }) => id)
    return propose({ kind: 'user_add', proposer, household, detail, once: username, asked, adminDecides }, trx)
  })
}

async function addUser({ proposer_user_id, household_id, detail }: Request, trx: Trx, actor: string | null) {
  const { person, username } = detail as RequestDetail
  const { id } = await trx
    .insertInto('users')
    .values({ username: username!, display_name: person!, household_id: household_id!, added_by: proposer_user_id })
    .returning('id')
    .executeTakeFirstOrThrow()
    .catch((error) => {
      const taken = error instanceof DatabaseError && error.constraint === 'users_username_key'
      throw taken ? new CannotCarryOut('the user name was taken meanwhile') : error
    })
  await writePeopleEvent(trx, { kind: 'user_added', actor, subject: id, detail: { household: household_id } })
}

/**
 * `propose` for a step that the person can object to. An objection holds for 60 days. It is looked for after the request is
 * stored, because storing waits for an objection that ends the request before this one at the same moment.
 */
async function proposeAgainst(input: NewRequest & { subject: string }, trx: Trx) {
  const proposed = await propose(input, trx)
  const objected = await trx
    .selectFrom('access_requests')
    .select('id')
    .where('kind', '=', input.kind)
    .where('subject_user_id', '=', input.subject)
    // Not by the outcome: one whose proposer was switched off meanwhile ends as `lapsed`, and the objection holds.
    .where('objected_at', 'is not', null)
    .where('outcome', '<>', 'done')
    .where('closed_at', '>', new Date(Date.now() - SILENCE_TIME))
    .executeTakeFirst()
  if (objected) throw new Refusal('users.objectedLately')
  return proposed
}

/**
 * Switches a user off, or on again. An able admin of the household does it alone to a member; about an admin, and where no
 * admin can act, a person related to the user or the successor they named proposes it. Related people are asked about
 * switching off, the household's own users about switching on.
 */
export async function proposeSwitch(typed: string, to: 'off' | 'on'): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('switching a user', async (trx) => {
    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
    if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
    const adminDecides = user.role !== 'admin' && admins.length > 0
    if (adminDecides && !admins.includes(proposer)) throw new Refusal('users.adminOnly')
    if (adminDecides) await makeWay(`user_${to}`, subject, proposer, trx, true)
    const detail = { person, username, household: user.household }
    const about = { subject, household: user.household_id, detail, once: subject }
    if (to === 'off')
      return proposeAgainst(
        { kind: 'user_off', proposer, ...about, asked: adminDecides ? [] : related, adminDecides },
        trx
      )

    // Who comes back into a household is for its own users alone. One who is the only one of them does it at once.
    const own = (await ableUsersOf(trx, user.household_id)).map(({ id }) => id)
    if (own.length === 0) throw new AccessDenied('nobody of the household can agree')
    return propose({ kind: 'user_on', proposer, ...about, asked: adminDecides ? [] : own, adminDecides }, trx)
  })
}

/** Proposes to make an admin a member who manages. For a person related to them, or the successor they named. */
export async function proposeRoleTake(typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('taking the admin role', async (trx) => {
    const { id: subject, person, username, related, admins, ...user } = await subjectOf(trx, typed, proposer)
    if (user.role !== 'admin' || user.switched_off_at) throw new Refusal('users.notAdmin')
    if (admins.length === 1 && admins[0] === subject) throw new Refusal('role.lastAdmin')
    const detail = { person, username, household: user.household }
    const about = { subject, household: user.household_id, detail, once: subject }
    return proposeAgainst({ kind: 'role_take', proposer, ...about, asked: related }, trx)
  })
}

async function takeRole({ subject_user_id, household_id }: Request, trx: Trx, actor: string | null) {
  const [subject, household] = [subject_user_id!, household_id!]
  const user = await trx
    .selectFrom('users')
    .select('id')
    .where('id', '=', subject)
    .where('household_id', '=', household)
    .where('role', '=', 'admin')
    .forNoKeyUpdate()
    .executeTakeFirst()
  await lockHousehold(trx, household)
  const others = (await ableAdmins(trx, household)).filter((id) => id !== subject)
  if (!user || others.length === 0) throw new CannotCarryOut('no admin of the household, or its only one')
  await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
}

async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx, actor: string | null) {
  const user = await trx
    .updateTable('users')
    .set({
      switched_off_at: null,
      // Somebody who has never been in needs a code, which the proposer makes. For anyone else it stays null.
      added_by: sql`case when added_by is not null then ${proposer_user_id}::uuid end`,
    })
    .where('id', '=', subject_user_id)
    .where('switched_off_at', 'is not', null)
    .returning(['id', 'household_id as household'])
    .executeTakeFirst()
  if (!user) throw new CannotCarryOut('the user is gone or switched on already')
  const { id: subject, household } = user
  await writePeopleEvent(trx, { kind: 'user_switched_on', actor, subject, detail: { household } })
}

/** Whether the household would be left with able users and no able admin. */
async function leavesNoAdmin(trx: Trx, user: string, household: string) {
  const able = await ableUsersOf(trx, household)
  return able.length > 1 && isOnlyAdmin(able, user)
}

/** The own record goes with the user, and everything under it, because that names the taxpayer only. */
async function move(trx: Trx, user: string, household: string, role: Role, actor: string | null) {
  const { id: from } = await householdOf(trx, user)
  await trx.updateTable('users').set({ household_id: household, role }).where('id', '=', user).execute()
  // Whoever leaves may know the code of anybody there who has not set up, and could finish that setup to get back in.
  await trx
    .updateTable('users')
    .set({ setup_code_hash: null, setup_code_expires_at: null })
    .where('household_id', '=', from)
    .where('added_by', 'is not', null)
    .execute()
  await trx
    .updateTable('taxpayers')
    .set({ household_id: household })
    .where('keeper_user_id', '=', user)
    .where('is_self', '=', true)
    .execute()
  await writePeopleEvent(trx, { kind: 'user_moved', actor, subject: user, detail: { household, from } })
}

/** Starts a household that comes from the signed-in user's own, and moves the user there. */
export async function startHousehold(typed: string, country: string) {
  const { id: user } = await requireUser()
  if (!countries.includes(country)) throw new AccessDenied('a country that is not offered')
  const name = cleanName(typed)
  if (!name) throw new Refusal('taxpayers.nameLength')

  await allOrNothing('starting a household', async (trx) => {
    // Before the household is read: a move of theirs that is under way ends first.
    await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
    const { id: parent_id } = await householdOf(trx, user)
    // Of two who leave at once, the second waits here and finds themself alone.
    await lockHousehold(trx, parent_id)
    if (!(await ableUsersOf(trx, parent_id)).some(({ id }) => id !== user)) throw new Refusal('move.alone')
    if (await leavesNoAdmin(trx, user, parent_id)) throw new Refusal('role.lastAdmin')

    const { id: household } = await trx
      .insertInto('households')
      .values({ name, country, parent_id })
      .returning('id')
      .executeTakeFirstOrThrow()
    const detail = { household, from: parent_id }
    await writePeopleEvent(trx, { kind: 'household_started', actor: user, subject: user, detail })
    await move(trx, user, household, 'admin', user)
  })
}

/** Asks to join the household of the user whose name was typed. Its admins let the user in, or its users where none can act. */
export async function proposeJoin(typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('joining a household', async (trx) => {
    const there = await otherUser(trx, typed, proposer)
    if (!there.able) throw new Refusal('users.notFound')
    const { id: own } = await householdOf(trx, proposer)
    if (there.household_id === own) throw new Refusal('move.sameHousehold')
    // Without the lock, only to refuse early: `joinHousehold` counts again under it.
    if (await leavesNoAdmin(trx, proposer, own)) throw new Refusal('role.lastAdmin')
    const detail = { username: there.username, household: there.household }
    await lockHousehold(trx, there.household_id)
    const admins = await ableAdmins(trx, there.household_id)
    const adminDecides = admins.length > 0
    // Whoever joins reads the household's books, so nobody of a related household is asked.
    const asked = adminDecides ? admins : (await ableUsersOf(trx, there.household_id)).map(({ id }) => id)
    const about = { household: there.household_id, detail, once: proposer }
    return propose({ kind: 'household_join', proposer, ...about, asked, adminDecides }, trx)
  })
}

async function joinHousehold({ proposer_user_id, household_id }: Request, trx: Trx, actor: string | null) {
  const there = await trx
    .selectFrom('households')
    .select('id')
    .where('id', '=', household_id)
    .forKeyShare()
    .executeTakeFirst()
  if (!there) throw new CannotCarryOut('the household is gone')
  const user = proposer_user_id!
  await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
  const { id: from } = await householdOf(trx, user)
  await lockHousehold(trx, from)
  if (await leavesNoAdmin(trx, user, from)) throw new CannotCarryOut('the household would have no admin')
  await move(trx, user, there.id, 'reader', actor)
}

/** Proposes to delete a household to which nothing refers. For a person related to it. */
export async function proposeDeletion(id: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a household')
  return allOrNothing('deleting a household', async (trx) => {
    const approvers = await householdApproversOf(trx, id)
    if (!approvers.includes(proposer)) throw new AccessDenied('not related to the household')
    // Its users, its taxpayers and the households that come from it refer to it, like anything another part keeps.
    if (!(await tryDelete(trx, 'households', id, true))) throw new Refusal('households.inUse')
    const asked = approvers.filter((user) => user !== proposer)
    if (asked.length === 0) throw new Refusal('requests.nobody')
    const household = await trx
      .selectFrom('households')
      .select(['id', 'name'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow()
    const about = { household: household.id, detail: { household: household.name }, once: household.id }
    return propose({ kind: 'household_delete', proposer, ...about, asked }, trx)
  })
}

async function deleteHousehold({ household_id }: Request, trx: Trx, actor: string | null) {
  const there = await trx
    .selectFrom('households')
    .select('id')
    .where('id', '=', household_id)
    .forUpdate()
    .executeTakeFirst()
  if (!there || !(await tryDelete(trx, 'households', there.id))) throw new CannotCarryOut('gone or in use')
  await writePeopleEvent(trx, { kind: 'household_deleted', actor, detail: { household: there.id } })
}

/** The users of the household who have never been in: those the signed-in user added, and for an admin all of them. */
export async function newUsers() {
  const { id, householdId, role } = await requireUser()
  return db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name'])
    .where('household_id', '=', householdId)
    .where('added_by', role === 'admin' ? 'is not' : '=', role === 'admin' ? null : id)
    .where('switched_off_at', 'is', null)
    .orderBy('display_name')
    .execute()
}

/** A new setup code for one of the `newUsers`, in place of the one before. It is told once and only its hash is stored. */
export async function makeSetupCode(id: string) {
  const { id: actor } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a user')
  const code = newSetupCode()
  await allOrNothing('making a setup code', async (trx) => {
    const user = await trx
      .selectFrom('users')
      .select(['id', 'household_id', 'added_by'])
      .where('id', '=', id)
      .where('added_by', 'is not', null)
      .where('switched_off_at', 'is', null)
      .forNoKeyUpdate()
      .executeTakeFirst()
    if (!user) throw new AccessDenied('not a new user')
    await lockHousehold(trx, user.household_id)
    // Read under the lock, so whoever added the user and moves away at this moment is no longer among them.
    const maker = (await ableUsersOf(trx, user.household_id)).find((able) => able.id === actor)
    if (!maker || (user.added_by !== actor && maker.role !== 'admin'))
      throw new AccessDenied('not of the household, or neither its admin nor the one who added the user')
    await trx
      .updateTable('users')
      .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
      .where('id', '=', user.id)
      .execute()
    await writePeopleEvent(trx, { kind: 'setup_code_made', actor, subject: user.id })
  })
  return code
}

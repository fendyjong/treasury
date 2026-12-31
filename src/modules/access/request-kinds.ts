import { db } from '@/db/client'
import { sql } from 'kysely'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { countries } from './countries'
import { clearSetupCodes } from './credentials'
import {
  allOrNothing,
  CannotCarryOut,
  isAble,
  isId,
  propose,
  Refusal,
  tryDelete,
  writePeopleEvent,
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
  server_admin_name: nameServerAdmin,
  server_admin_take: takeServerAdmin,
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
      .select(['role', 'switched_off_at', 'server_admin', isAble.as('able')])
      .where('username', '=', username)
      .executeTakeFirst())
  if (!found) throw new Refusal('users.notFound')
  if (found.id === self) throw new Refusal('users.self')
  return found
}

/**
 * The user of the proposer's household whom a step is about. Both rows are held, the user's first, so neither the role, the
 * household nor its admins change before the commit.
 */
async function subjectOf(trx: Trx, typed: string, proposer: string) {
  const { id } = await otherUser(trx, typed, proposer)
  await trx.selectFrom('users').select('id').where('id', '=', id).forNoKeyUpdate().execute()
  // Again: before the row was held it could still change.
  const user = await otherUser(trx, typed, proposer)
  await lockHousehold(trx, user.household_id)
  // Whether the name exists is not told to somebody of another household.
  if ((await householdOf(trx, proposer)).id !== user.household_id) throw new Refusal('users.notFound')
  return user
}

/** The household of a user, as it is now. */
export const householdOf = (trx: Trx, user: string) =>
  trx
    .selectFrom('users')
    .innerJoin('households', 'households.id', 'household_id')
    .select(['households.id', 'households.name'])
    .where('users.id', '=', user)
    .executeTakeFirstOrThrow()

/** Adds a user to the signed-in admin's household, at once. */
export async function proposeUser(displayName: string, typed: string): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  const person = cleanName(displayName)
  if (!person) throw new Refusal('taxpayers.nameLength')
  const username = cleanUsername(typed)
  if (!username) throw new Refusal('users.usernameInvalid')

  return allOrNothing('adding a user', async (trx) => {
    const { id: household, name } = await householdOf(trx, proposer)
    await lockHousehold(trx, household)
    // Before the name is looked up: whether it is taken is told to an admin only.
    if (!(await ableAdmins(trx, household)).includes(proposer)) throw new Refusal('users.adminOnly')
    const taken = await trx.selectFrom('users').select('id').where('username', '=', username).executeTakeFirst()
    if (taken) throw new Refusal('users.usernameTaken')
    const about = { household, detail: { person, username, household: name }, once: username }
    return propose({ kind: 'user_add', proposer, ...about, asked: [], adminDecides: true }, trx)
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
      throw taken ? new Refusal('users.usernameTaken') : error
    })
  await writePeopleEvent(trx, { kind: 'user_added', actor, subject: id, detail: { household: household_id } })
}

/** Every user with the mark of the server, by id: whoever holds them all does so in one order. */
const serverAdmins = (trx: Trx) =>
  trx
    .selectFrom('users')
    .select(['id', isAble.as('able')])
    .where('server_admin', '=', true)
    .orderBy('id')

/** Whether nobody else with the mark can sign in. */
const isLastOf = (marked: { id: string; able: boolean }[], user: string) =>
  !marked.some(({ id, able }) => able && id !== user)

/** Proposes to make somebody a server admin or to take the mark from one. The admins of all households are asked. */
export async function proposeServerAdmin(typed: string, to: 'name' | 'take'): Promise<Proposed> {
  const { id: proposer, role, serverAdmin } = await requireUser()
  if (role !== 'admin' && !serverAdmin) throw new AccessDenied('neither an admin nor a server admin')
  return allOrNothing('proposing a vote about a server admin', async (trx) => {
    const { id: subject, person, username, household, ...user } = await otherUser(trx, typed, proposer)
    if (to === 'name') {
      if (!user.able) throw new Refusal('users.notFound')
      if (user.server_admin) throw new Refusal('server.already')
    } else {
      if (!user.server_admin) throw new Refusal('server.notOne')
      // Without the locks, only to refuse early: `takeServerAdmin` looks again under them.
      if (isLastOf(await serverAdmins(trx).execute(), subject)) throw new Refusal('server.last')
    }
    // Also one whose sign-in is being reset, who answers once they are back; not one who has never set up.
    const admins = await trx
      .selectFrom('users')
      .select(['id', 'household_id'])
      .where('role', '=', 'admin')
      .where('switched_off_at', 'is', null)
      .where('added_by', 'is', null)
      .where('id', 'not in', [proposer, subject])
      .execute()
    if (admins.length === 0) throw new Refusal('requests.nobody')
    const voters = Object.fromEntries(admins.map(({ id, household_id }) => [id, household_id]))
    const about = { subject, detail: { person, username, household, voters }, once: subject }
    return propose({ kind: `server_admin_${to}`, proposer, ...about, asked: Object.keys(voters) }, trx)
  })
}

async function nameServerAdmin({ subject_user_id: subject }: Request, trx: Trx, actor: string | null) {
  const { numUpdatedRows } = await trx
    .updateTable('users')
    .set({ server_admin: true })
    .where('id', '=', subject)
    .where('server_admin', '=', false)
    .where(isAble)
    .executeTakeFirst()
  if (!numUpdatedRows) throw new CannotCarryOut('the user cannot sign in or is a server admin already')
  await writePeopleEvent(trx, { kind: 'server_admin_set', actor, subject, detail: { on: true } })
}

async function takeServerAdmin({ subject_user_id }: Request, trx: Trx, actor: string | null) {
  const subject = subject_user_id!
  // All of them are held: of two removals at once the second sees whom the first left.
  const marked = await serverAdmins(trx).forNoKeyUpdate().execute()
  if (!marked.some(({ id }) => id === subject) || isLastOf(marked, subject))
    throw new CannotCarryOut('no server admin, or the last one who can sign in')
  await trx.updateTable('users').set({ server_admin: false }).where('id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'server_admin_set', actor, subject, detail: { on: false } })
}

/**
 * Switches a member of the household off, or anybody of it on again, at once. For its admins alone; another admin is
 * switched off by a server admin only. The last server admin who can sign in stays.
 */
export async function proposeSwitch(typed: string, to: 'off' | 'on'): Promise<Proposed> {
  const { id: proposer } = await requireUser()
  return allOrNothing('switching a user', async (trx) => {
    // Before the subject's own row, in the order in which `takeServerAdmin` holds them.
    const isMarked = to === 'off' && (await otherUser(trx, typed, proposer)).server_admin
    const marked = isMarked ? await serverAdmins(trx).forNoKeyUpdate().execute() : null
    const { id: subject, person, username, ...user } = await subjectOf(trx, typed, proposer)
    if (!(await ableAdmins(trx, user.household_id)).includes(proposer)) throw new Refusal('users.adminOnly')
    if ((user.switched_off_at === null) === (to === 'on')) throw new Refusal('users.alreadySo')
    if (to === 'off' && user.role === 'admin') throw new Refusal('users.byServerAdmin')
    if (to === 'off' && user.server_admin) {
      // The mark came after the first look, so not all of them are held.
      if (!marked) throw new Refusal('requests.failed')
      if (isLastOf(marked, subject)) throw new Refusal('server.last')
      const onProposer = await trx
        .selectFrom('access_requests')
        .select('id')
        .where('kind', '=', 'server_admin_take')
        .where('subject_user_id', '=', proposer)
        .where('closed_at', 'is', null)
        .executeTakeFirst()
      if (onProposer) throw new AccessDenied('a vote to remove them as server admin is open')
    }
    const detail = { person, username, household: user.household }
    const about = { subject, household: user.household_id, detail, once: subject }
    return propose({ kind: `user_${to}`, proposer, ...about, asked: [], adminDecides: true }, trx)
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
  // It may be the only admin's: one of the others then follows by themself, see `fillAdmins`.
  if (!user || !(await ableUsersOf(trx, household)).some(({ id }) => id !== subject))
    throw new CannotCarryOut('no admin of the household, or nobody who can follow')
  await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
}

/** Whoever was an admin comes back as a member who manages. */
async function switchOn({ subject_user_id, proposer_user_id }: Request, trx: Trx, actor: string | null) {
  const user = await trx
    .updateTable('users')
    .set({
      switched_off_at: null,
      // Set while somebody has never been in and needs a code. For anyone else it stays null.
      added_by: sql`case when added_by is not null then ${proposer_user_id}::uuid end`,
    })
    .where('id', '=', subject_user_id)
    .where('switched_off_at', 'is not', null)
    .returning(['id', 'household_id as household', 'role'])
    .executeTakeFirst()
  if (!user) throw new CannotCarryOut('the user is gone or switched on already')
  const { id: subject, household } = user
  await writePeopleEvent(trx, { kind: 'user_switched_on', actor, subject, detail: { household } })
  if (user.role !== 'admin') return
  await trx.updateTable('users').set({ role: 'manager' }).where('id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'role_set', actor, subject, detail: { household, role: 'manager' } })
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
  await clearSetupCodes(trx, from)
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

/** Asks to join the household of the user whose name was typed. One of its admins lets the user in, and nobody else. */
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
    const asked = await ableAdmins(trx, there.household_id)
    if (asked.length === 0) throw new Refusal('requests.nobody')
    const about = { household: there.household_id, detail, once: proposer }
    return propose({ kind: 'household_join', proposer, ...about, asked, adminDecides: true }, trx)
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

/** The users of the signed-in admin's household who have never been in; none for anybody else. */
export async function newUsers() {
  const { householdId, role } = await requireUser()
  if (role !== 'admin') return []
  return db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name'])
    .where('household_id', '=', householdId)
    .where('added_by', 'is not', null)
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
      .select(['id', 'household_id'])
      .where('id', '=', id)
      .where('added_by', 'is not', null)
      .where('switched_off_at', 'is', null)
      .forNoKeyUpdate()
      .executeTakeFirst()
    if (!user) throw new AccessDenied('not a new user')
    await lockHousehold(trx, user.household_id)
    // Read under the lock, so an admin who moves away or gives up the role at this moment is no longer among them.
    if (!(await ableAdmins(trx, user.household_id)).includes(actor)) throw new AccessDenied('no admin of the household')
    await trx
      .updateTable('users')
      .set({ setup_code_hash: hashSetupCode(code), setup_code_expires_at: setupCodeExpiry() })
      .where('id', '=', user.id)
      .execute()
    await writePeopleEvent(trx, { kind: 'setup_code_made', actor, subject: user.id })
  })
  return code
}

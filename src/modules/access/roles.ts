import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { sql, type Kysely } from 'kysely'
import 'server-only'
import { AccessDenied, authorize, requireUser } from './check'
import { allOrNothing, isAble, isId, logFailure, Refusal, writePeopleEvent, type Trx } from './requests'

const roles = ['admin', 'manager', 'reader'] as const
/** What a user may do in their own household. `decide.ts` says what each may. */
export type Role = (typeof roles)[number]

/** Whoever changes something because of a count of the able admins holds this lock, taken after the users it locks. */
export const lockHousehold = (trx: Trx, household: string) =>
  trx.selectFrom('households').select('id').where('id', '=', household).forNoKeyUpdate().execute()

export const ableUsersOf = (trx: Trx, household: string) =>
  trx.selectFrom('users').select(['id', 'role']).where('household_id', '=', household).where(isAble).execute()

/** The admins of a household who can act. The caller holds `lockHousehold`. */
export const ableAdmins = async (trx: Trx, household: string) =>
  (await ableUsersOf(trx, household)).filter(({ role }) => role === 'admin').map(({ id }) => id)

type AbleUsers = Awaited<ReturnType<typeof ableUsersOf>>

const isAdmin = (able: AbleUsers, user: string) => able.some(({ id, role }) => id === user && role === 'admin')

/** Whether the user is the one admin among the able users of a household. */
export const isOnlyAdmin = (able: AbleUsers, user: string) =>
  isAdmin(able, user) && able.filter(({ role }) => role === 'admin').length === 1

/**
 * Whether another admin is there who has set up a sign-in before, able now or not. One who never has does not count: when
 * somebody is switched off, their setup code is cleared.
 */
const hasOtherAdmin = async (trx: Trx, user: { id: string; household: string }) =>
  (await trx
    .selectFrom('users')
    .select('id')
    .where('household_id', '=', user.household)
    .where('id', '<>', user.id)
    .where('role', '=', 'admin')
    .where('switched_off_at', 'is', null)
    .where('added_by', 'is', null)
    .executeTakeFirst()) !== undefined

/**
 * Makes the heir of a household's only admin, who is about to be switched off, an admin, when the heir is an able user of
 * the same household. Without such an heir `fillAdmins` gives the household one. The caller holds the rows of both.
 */
export async function adminAfter(
  trx: Trx,
  user: { id: string; household: string; role: string },
  heir: string | null,
  actor: string | null
) {
  const { id: after, household } = user
  await lockHousehold(trx, household)
  const able = await ableUsersOf(trx, household)
  const canSignIn = able.some(({ id }) => id === after)
  const isOnly = canSignIn ? isOnlyAdmin(able, after) : user.role === 'admin' && !(await hasOtherAdmin(trx, user))
  if (!isOnly || !able.some(({ id }) => id === heir)) return
  await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', heir).execute()
  await writePeopleEvent(trx, { kind: 'role_set', actor, subject: heir, detail: { household, role: 'admin', after } })
}

/**
 * Who becomes admin of each household, or of the one given, that has able users and no admin who counts: the able user who
 * has been in it longest, and one whose admin role was taken away there only when nobody else is able. An admin counts who
 * is not switched off, and before their first setup only while their code works.
 */
async function nextAdmins(on: Kysely<DB>, household: string | null = null) {
  const { rows } = await sql<{ user: string; household: string }>`
    select distinct on (household_id) id as user, household_id as household
    from users
    where ${isAble}
      and household_id = coalesce(${household}::uuid, household_id)
      and not exists (
        select from users as admins
        where admins.household_id = users.household_id and admins.role = 'admin' and admins.switched_off_at is null
          and (admins.added_by is null or admins.setup_code_expires_at > now())
      )
    order by household_id,
      -- Whom an admin of the household has made admin again since, or who followed one, is like anybody else.
      exists (
        select from access_requests as taken
        where taken.kind = 'role_take' and taken.outcome = 'done'
          and taken.subject_user_id = users.id and taken.household_id = users.household_id
          and not exists (
            select from access_events
            where kind = 'role_set' and subject_user_id = users.id and at > taken.closed_at
              and detail @> jsonb_build_object('household', users.household_id, 'role', 'admin')
              and not detail @> '{"longest": true}'
          )
      ),
      coalesce((select max(at) from access_events where kind = 'user_moved' and subject_user_id = users.id), created_at),
      created_at, id`.execute(on)
  return rows
}

/** Gives each household without an admin one. A failure is only logged: it stops neither the others nor the page. */
export async function fillAdmins() {
  const found = await nextAdmins(db).catch((error) => {
    logFailure('looking for households without an admin', error)
    return []
  })
  for (const { user, household } of found) {
    try {
      await db.transaction().execute(async (trx) => {
        await trx.selectFrom('users').select('id').where('id', '=', user).forNoKeyUpdate().execute()
        await lockHousehold(trx, household)
        // Again under the locks: when it is somebody else by now, or nobody, the next reading sees to it.
        const [next] = await nextAdmins(trx, household)
        if (next?.user !== user) return
        await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', user).execute()
        const detail = { household, role: 'admin', longest: true }
        await writePeopleEvent(trx, { kind: 'role_set', actor: null, subject: user, detail })
      })
    } catch (error) {
      logFailure(`giving the household ${household} an admin`, error)
    }
  }
}

/** Sets the role of a user of the signed-in admin's household. An admin sets no other admin's, only their own. */
export async function setRole(user: string, role: string) {
  const { id: actor, householdId: household } = await requireUser()
  await authorize('access.user.role', { household })
  if (!isId(user) || !(roles as readonly string[]).includes(role)) throw new AccessDenied('no user or no role')

  await allOrNothing('setting a role', async (trx) => {
    const subject = await trx
      .selectFrom('users')
      .select(['id', 'household_id', 'role'])
      .where('id', '=', user)
      .forNoKeyUpdate()
      .executeTakeFirst()
    await lockHousehold(trx, household)
    const able = await ableUsersOf(trx, household)
    if (!isAdmin(able, actor)) throw new AccessDenied('no longer an admin of the household')
    if (subject?.household_id !== household) throw new AccessDenied('not a user of the household')
    const isOwn = subject.id === actor
    if (subject.role === 'admin' && !isOwn) throw new AccessDenied('the role of another admin')
    if (role !== 'admin' && isOwn && isOnlyAdmin(able, actor)) throw new Refusal('role.lastAdmin')

    await trx.updateTable('users').set({ role }).where('id', '=', subject.id).execute()
    await writePeopleEvent(trx, { kind: 'role_set', actor, subject: subject.id, detail: { household, role } })
  })
}

import 'server-only'
import { AccessDenied, authorize, requireUser } from './check'
import { allOrNothing, isAble, isId, Refusal, writePeopleEvent, type Trx } from './requests'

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
 * Makes the heir of a user who is about to be switched off an admin, when the user is the only able one and the heir is of
 * the same household. Without such an heir the household has no admin. The caller holds the rows of both.
 */
export async function adminAfter(
  trx: Trx,
  user: { id: string; household: string },
  heir: string | null,
  actor: string | null
) {
  const { id: after, household } = user
  await lockHousehold(trx, household)
  const able = await ableUsersOf(trx, household)
  if (!isOnlyAdmin(able, after) || !able.some(({ id }) => id === heir)) return
  await trx.updateTable('users').set({ role: 'admin' }).where('id', '=', heir).execute()
  await writePeopleEvent(trx, { kind: 'role_set', actor, subject: heir, detail: { household, role: 'admin', after } })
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

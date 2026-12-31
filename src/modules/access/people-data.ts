import { db } from '@/db/client'
import { sql } from 'kysely'
import 'server-only'
import { can, requireUser } from './check'
import { ownHouseholdUsers } from './households'
import { dayOf, isAble, isId, waitingFor, type RequestDetail } from './requests'

/** The successor the user named, able to take over now or not. */
const successorNamedBy = (user: string) =>
  db
    .selectFrom('users')
    .select(['display_name as name', isAble.as('able')])
    .where('id', '=', (eb) => eb.selectFrom('users as me').select('me.successor_user_id').where('me.id', '=', user))
    .executeTakeFirst()

/** Whether the signed-in user has to be reminded to name a successor. */
export async function lacksSuccessor() {
  const { id } = await requireUser()
  return !(await successorNamedBy(id))?.able
}

/** Who became admin of the signed-in user's household by themselves in the last 30 days and still is, newest first. */
export async function newAdmins() {
  const { id: user, householdId } = await requireUser()
  const rows = await db
    .selectFrom('access_events')
    .innerJoin('users', 'users.id', 'subject_user_id')
    .select(['users.id', 'display_name as name'])
    .where('kind', '=', 'role_set')
    .where('at', '>', sql<Date>`now() - interval '30 days'`)
    .where(sql<boolean>`detail @> ${JSON.stringify({ household: householdId, longest: true })}::jsonb`)
    .where('household_id', '=', householdId)
    .where('role', '=', 'admin')
    .where('switched_off_at', 'is', null)
    .groupBy('users.id')
    .orderBy(sql`max(at)`, 'desc')
    .execute()
  return rows.map(({ id, name }) => ({ name, own: id === user }))
}

/**
 * The users whose reset waits for the signed-in user's answer, one line for each, with the names as they were in the newest
 * request. After an approval only a request made later brings the user back: the person approved has their code through.
 */
export async function resetsToAnswer() {
  const { id } = await requireUser()
  const rows = await db
    .selectFrom('access_requests')
    .innerJoin('access_request_people as mine', 'mine.request_id', 'access_requests.id')
    .distinctOn('subject_user_id')
    .select(['subject_user_id', 'detail'])
    .where('kind', '=', 'sign_in_reset')
    .where('closed_at', 'is', null)
    .where('mine.user_id', '=', id)
    .where('mine.answer', 'is', null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom('access_request_people as given')
            .innerJoin('access_requests as earlier', 'earlier.id', 'given.request_id')
            .select('given.request_id')
            .whereRef('earlier.subject_user_id', '=', 'access_requests.subject_user_id')
            .where('earlier.kind', '=', 'sign_in_reset')
            .where('given.user_id', '=', id)
            .where('given.answer', '=', 'approve')
            .whereRef('given.answered_at', '>=', 'access_requests.created_at')
        )
      )
    )
    .orderBy('subject_user_id')
    .orderBy('access_requests.created_at', 'desc')
    .execute()
  return rows.map(({ subject_user_id, detail }) => {
    const { person, username } = detail as RequestDetail
    return { user: subject_user_id!, person: person!, username: username! }
  })
}

/**
 * What server admins did in the last 30 days to the signed-in user or in their household, newest first. The command on the
 * server has no actor and is not told. Somebody who is deleted has their name from the event, or from the request of an
 * overruling.
 */
export async function byServer() {
  const { id, householdId } = await requireUser()
  const rows = await db
    .selectFrom('access_events')
    .leftJoin('users as actor', 'actor.id', 'actor_user_id')
    .leftJoin('users as subject', 'subject.id', 'access_events.subject_user_id')
    .leftJoin('access_requests', (join) =>
      join.on(sql`access_requests.id`, '=', sql`(access_events.detail ->> 'request')::uuid`)
    )
    .select(['at', 'access_events.subject_user_id'])
    .select(sql<'admin_reset' | 'overruled'>`access_events.kind`.as('kind'))
    .select(sql<string>`coalesce(actor.display_name, access_events.detail ->> 'by')`.as('by'))
    .select(
      sql<string>`coalesce(subject.display_name, access_requests.detail ->> 'person', access_events.detail ->> 'person')`.as(
        'name'
      )
    )
    .where('access_events.kind', 'in', ['admin_reset', 'overruled'])
    .where('actor_user_id', 'is not', null)
    .where('at', '>', sql<Date>`now() - interval '30 days'`)
    .where((eb) =>
      eb.or([
        eb('access_events.subject_user_id', '=', id),
        eb(sql`access_events.detail ->> 'household'`, '=', householdId),
      ])
    )
    .orderBy('access_events.id', 'desc')
    .execute()
  return rows.map(({ kind, name, by, at, subject_user_id }) => ({
    kind,
    name,
    by,
    at: dayOf(at),
    own: subject_user_id === id,
  }))
}

/** What the page to hand a taxpayer over shows its keeper; null for anyone else. */
export async function keptTaxpayer(id: string) {
  const { id: user } = await requireUser()
  if (!isId(id)) return null
  const taxpayer = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'kind'])
    .where('id', '=', id)
    .where('keeper_user_id', '=', user)
    .executeTakeFirst()
  return taxpayer ? { ...taxpayer, waits: await waitingFor('taxpayer_hand_over', taxpayer.id, user) } : null
}

/** What `/households/people` shows the signed-in user. */
export async function peoplePage() {
  const { id: user, householdId, role } = await requireUser()
  const maySetRoles = await can('access.user.role', { household: householdId })

  const isAdmin = role === 'admin'
  const ableAdmin = await db
    .selectFrom('users')
    .select('id')
    .where('household_id', '=', householdId)
    .where('role', '=', 'admin')
    .where(isAble)
    .executeTakeFirst()

  const others = await db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name', 'switched_off_at'])
    .where('household_id', '=', householdId)
    .where('id', '<>', user)
    .orderBy('display_name')
    .execute()

  // In any household: the household page lists only those of the user's own.
  const kept = await db
    .selectFrom('taxpayers')
    .innerJoin('households', 'households.id', 'household_id')
    .select(['taxpayers.id', 'taxpayers.name', 'households.name as household'])
    .where('keeper_user_id', '=', user)
    .orderBy('taxpayers.name')
    .execute()

  const successorOf = await db
    .selectFrom('users')
    .select(['id', 'display_name as name'])
    .where('successor_user_id', '=', user)
    .orderBy('display_name')
    .execute()

  const empty = await db
    .selectFrom('households')
    .select(['id', 'created_at'])
    .where(
      'id',
      'in',
      sql<string>`(select related.id from households related
      cross join lateral access_household_approvers(related.id) as approver where approver = ${user})`
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('users').select('id').whereRef('household_id', '=', 'households.id')))
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('taxpayers').select('id').whereRef('household_id', '=', 'households.id')))
    )
    .where(({ not, exists, selectFrom }) =>
      not(exists(selectFrom('households as child').select('id').whereRef('parent_id', '=', 'households.id')))
    )
    .orderBy('created_at')
    .execute()

  return {
    isAdmin,
    hasAdmin: ableAdmin !== undefined,
    users: (await ownHouseholdUsers()).map(({ id, name, role }) => ({
      id,
      name,
      role,
      // Nobody sets the role of another admin.
      maySetRole: maySetRoles && (role !== 'admin' || id === user),
    })),
    others: others.map(({ username, name }) => ({ username, name })),
    switchedOff: others.filter((other) => other.switched_off_at),
    kept,
    successor: (await successorNamedBy(user))?.name ?? null,
    successorOf,
    emptyHouseholds: empty.map(({ id, created_at }) => ({ id, startedOn: dayOf(created_at) })),
  }
}

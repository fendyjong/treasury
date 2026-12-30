import { db } from '@/db/client'
import { sql } from 'kysely'
import 'server-only'
import { requireUser } from './check'
import { dayOf, isAble, isId, waitingFor } from './requests'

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
  const { id: user, householdId } = await requireUser()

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
    others: others.map(({ username, name }) => ({ username, name })),
    switchedOff: others.filter((other) => other.switched_off_at),
    kept,
    successor: (await successorNamedBy(user))?.name ?? null,
    successorOf,
    emptyHouseholds: empty.map(({ id, created_at }) => ({ id, startedOn: dayOf(created_at) })),
  }
}

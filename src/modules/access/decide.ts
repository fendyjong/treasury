import { db } from '@/db/client'
import { cache } from 'react'
import 'server-only'
import type { Resource } from './check'
import { isLive, itsActions } from './grant-sql'
import type { User } from './session'

const IN_OWN_HOUSEHOLD = [
  'access.household.view',
  'access.user.view',
  'access.taxpayer.create',
  'documents.household.view',
  'documents.household.create',
  'documents.household.edit',
  'documents.household.delete',
  'assistant.settings.view',
  'assistant.settings.edit',
  'assistant.chat.use',
]

// React keeps the answers of the next two for one render, so a page that lists many records of one taxpayer asks the
// database once. A server action asks again at each call.

/** Whether the user is the taxpayer's keeper. */
export const keeps = cache(async (user: string, taxpayer: string) => {
  const kept = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('id', '=', taxpayer)
    .where('keeper_user_id', '=', user)
    .executeTakeFirst()
  return kept !== undefined
})

const liveGrants = cache((user: string) =>
  db
    .selectFrom('access_grants')
    .select(['taxpayer_id', 'household_id', 'record_id', 'given_by', itsActions.as('actions')])
    .where('to_user_id', '=', user)
    .where(isLive)
    .execute()
)

/** The rule: a user acts on what is their own or their household's, and on what a live grant gives them. */
export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
  if ('household' in resource) {
    const { household, id } = resource
    if (household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)) return true
    // A grant opens one record of a household, never the household.
    if (id === undefined) return false
    return (await liveGrants(user.id)).some(
      (grant) => grant.household_id === household && grant.record_id === id && grant.actions.includes(action)
    )
  }

  const { taxpayer, owner, id } = resource
  if (owner === user.id) return true
  // Without an owner nobody keeps it private.
  const isPrivate = resource.private && owner !== undefined
  if (!isPrivate && (await keeps(user.id, taxpayer))) return true

  return (await liveGrants(user.id)).some((grant) => {
    if (grant.taxpayer_id !== taxpayer || !grant.actions.includes(action)) return false
    if (grant.record_id === null) return !isPrivate
    return grant.record_id === id && (!isPrivate || grant.given_by === owner)
  })
}

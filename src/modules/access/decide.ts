import { db } from '@/db/client'
import { cache } from 'react'
import 'server-only'
import type { Resource } from './check'
import { isLive, itsActions } from './grant-sql'
import type { Role } from './roles'
import type { User } from './session'

const everybody: readonly Role[] = ['admin', 'manager', 'reader']
const managing: readonly Role[] = ['admin', 'manager']

/** What a user may do in their own household by their role, for the actions about a household or one of its records. */
const IN_OWN_HOUSEHOLD = new Map<string, readonly Role[]>([
  ['access.household.view', everybody],
  ['access.user.view', everybody],
  ['access.user.role', ['admin']],
  ['access.taxpayer.create', ['admin']],
  ['documents.household.view', everybody],
  ['documents.household.create', managing],
  ['documents.household.edit', managing],
  ['documents.household.delete', managing],
  ['assistant.settings.view', everybody],
  ['assistant.settings.edit', everybody],
  ['assistant.chat.use', everybody],
])

/** Whether the role alone gives the action, asked about a household or one of its records, in the user's own household. */
export const roleGives = (role: Role, action: string) => IN_OWN_HOUSEHOLD.get(action)?.includes(role) ?? false

/** The same for what is kept under a taxpayer of the user's own household. */
function roleGivesUnderTaxpayer(role: Role, action: string) {
  if (action.startsWith('documents.personal.')) return role === 'admin' && action === 'documents.personal.view'
  if (action.endsWith('.view')) return true
  if (action === 'access.taxpayer.edit') return role === 'admin'
  return managing.includes(role)
}

// React keeps the answers of `placeOf` and `liveGrants` for one render, so a page that lists many records of one
// taxpayer asks the database once. A server action asks again at each call.

const placeOf = cache((taxpayer: string) =>
  db
    .selectFrom('taxpayers')
    .select(['keeper_user_id as keeper', 'household_id as household'])
    .where('id', '=', taxpayer)
    .executeTakeFirst()
)

/** Whether the user is the taxpayer's keeper. */
export const keeps = async (user: string, taxpayer: string) => (await placeOf(taxpayer))?.keeper === user

const isOfHousehold = async (household: string, taxpayer: string) => (await placeOf(taxpayer))?.household === household

/** Whether the user is an admin of the taxpayer's household. */
export const isAdminOf = async ({ role, householdId }: User, taxpayer: string) =>
  role === 'admin' && isOfHousehold(householdId, taxpayer)

const liveGrants = cache((user: string) =>
  db
    .selectFrom('access_grants')
    .select(['taxpayer_id', 'household_id', 'record_id', 'given_by', itsActions.as('actions')])
    .where('to_user_id', '=', user)
    .where(isLive)
    .execute()
)

/**
 * The rule: a user acts on what is their own, on what their role gives them in their household, and on what a live
 * grant gives.
 */
export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
  if ('household' in resource) {
    const { household, id } = resource
    if (household === user.householdId && roleGives(user.role, action)) return true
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
  if (!isPrivate) {
    if (await keeps(user.id, taxpayer)) return true
    if (roleGivesUnderTaxpayer(user.role, action) && (await isOfHousehold(user.householdId, taxpayer))) return true
  }

  return (await liveGrants(user.id)).some((grant) => {
    if (grant.taxpayer_id !== taxpayer || !grant.actions.includes(action)) return false
    if (grant.record_id === null) return !isPrivate
    return grant.record_id === id && (!isPrivate || grant.given_by === owner)
  })
}

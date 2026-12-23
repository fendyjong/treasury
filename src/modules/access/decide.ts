import { db } from '@/db/client'
import 'server-only'
import type { Resource } from './check'
import type { User } from './session'

const IN_OWN_HOUSEHOLD = ['access.household.view', 'access.user.view', 'access.taxpayer.create']

/** The built-in rule until policies come (#12): a user acts on what is their own and on nothing else. */
export async function decide(user: User, action: string, resource: Resource): Promise<boolean> {
  if ('household' in resource) return resource.household === user.householdId && IN_OWN_HOUSEHOLD.includes(action)

  if (resource.owner === user.id) return true
  if (resource.private && resource.owner) return false
  const kept = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('id', '=', resource.taxpayer)
    .where('keeper_user_id', '=', user.id)
    .executeTakeFirst()
  return kept !== undefined
}

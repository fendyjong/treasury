import { db } from '@/db/client'
import { redirect } from 'next/navigation'
import 'server-only'
import { decide, isAdminOf } from './decide'
import { currentUser, type User } from './session'

export { currentUser, type User }

/**
 * What a question is about: a household as a whole or one record of it, or what is kept under a taxpayer. `owner` is the
 * user who owns the record, `private` is true when they keep it private, and `id` is the record's own. The caller loads
 * the record itself and takes them all from the stored row, never from a form or an address. Only when the taxpayer or
 * the household itself is the subject may its id come from there, because it is the thing checked.
 */
export type Resource =
  { household: string; id?: string } | { taxpayer: string; owner?: string; private?: boolean; id?: string }

export class AccessDenied extends Error {}
export type Refused = { ok: false; error: 'denied' }

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** The declared actions with their scope, read once per process: only a migration changes them. */
let scopes: Map<string, string> | undefined

async function scopeOf(action: string) {
  if (!scopes) {
    const rows = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
    scopes = new Map(rows.map(({ name, scope }) => [name, scope]))
  }
  return scopes.get(action)
}

/** The signed-in user. Redirects to the sign-in page when there is none. */
export async function requireUser(): Promise<User> {
  return (await currentUser()) ?? redirect('/sign-in')
}

/** The signed-in user, who has the mark of the server. It says nothing about any record: `can` does not know the mark. */
export async function requireServerAdmin(): Promise<User> {
  const user = await requireUser()
  if (!user.serverAdmin) throw new AccessDenied('no server admin')
  return user
}

/** Whether the signed-in user may do the action. Throws for an action or a form of resource that is a mistake in the code. */
export async function can(action: string, resource: Resource): Promise<boolean> {
  const form = 'household' in resource ? 'household' : 'taxpayer'
  const scope = await scopeOf(action)
  if (!scope) throw new Error(`no migration declares the action ${action}`)
  if (scope !== form) throw new Error(`the action ${action} is asked for a ${scope}, not for a ${form}`)

  const user = await currentUser()
  if (!user) return false
  const ids =
    'household' in resource ? [resource.household, resource.id] : [resource.taxpayer, resource.owner, resource.id]
  if (!ids.every((id) => id === undefined || UUID.test(id))) return false
  // Ids are compared as texts, and the database writes them in lower case.
  const stored =
    'household' in resource
      ? { household: resource.household.toLowerCase(), id: resource.id?.toLowerCase() }
      : {
          ...resource,
          taxpayer: resource.taxpayer.toLowerCase(),
          owner: resource.owner?.toLowerCase(),
          id: resource.id?.toLowerCase(),
        }
  return decide(user, action, stored)
}

/** Does nothing when `can` is true. Otherwise redirects to the sign-in page, or throws `AccessDenied` for a signed-in user. */
export async function authorize(action: string, resource: Resource): Promise<void> {
  if (await can(action, resource)) return
  await requireUser()
  throw new AccessDenied(`${action} is denied`)
}

/** The rows for which `can` is true, in their order. */
export async function filterAllowed<T>(action: string, rows: T[], toResource: (row: T) => Resource): Promise<T[]> {
  const allowed = await Promise.all(rows.map((row) => can(action, toResource(row))))
  return rows.filter((_, index) => allowed[index])
}

/** Whether the signed-in user is an admin of the household the taxpayer belongs to. False for a text that is no id. */
export async function isAdminOfBooks(taxpayer: string): Promise<boolean> {
  const user = await currentUser()
  return user !== null && UUID.test(taxpayer) && isAdminOf(user, taxpayer.toLowerCase())
}

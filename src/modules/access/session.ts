import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { isLocale, localeCookie, localeCookieOptions, type Locale } from '@/i18n/locales'
import { sql, type Kysely } from 'kysely'
import { cookies, headers } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { cache } from 'react'
import 'server-only'
import { settle } from './requests'
import type { Role } from './roles'
import { sessionCookie, sessionCookieOptions } from './session-cookie'

export type User = {
  id: string
  username: string
  displayName: string
  householdId: string
  role: Role
  /**
   * The mark of the server: it opens the page Server, the list of server admins and the votes about them, and no book,
   * document or asset.
   */
  serverAdmin: boolean
  locale: Locale
}

/** What the database holds of the token of a cookie. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest()

/** Adds a session and returns the token for its cookie. */
export async function createSession(on: Kysely<DB>, user_id: string) {
  const token = randomBytes(32).toString('base64url')
  await on
    .insertInto('sessions')
    .values({ user_id, token_hash: hashToken(token) })
    .execute()
  return token
}

/** Call it after the commit: a cookie cannot be rolled back. */
export async function setSignedInCookies(token: string, locale: string) {
  const store = await cookies()
  store.set(sessionCookie, token, sessionCookieOptions(await headers()))
  store.set(localeCookie, locale, localeCookieOptions)
}

/** Deletes the session of this device and its cookie. */
export async function endSession() {
  const store = await cookies()
  const token = store.get(sessionCookie)?.value
  if (token) await db.deleteFrom('sessions').where('token_hash', '=', hashToken(token)).execute()
  store.delete(sessionCookie)
}

/**
 * The signed-in user, or null. It never writes a cookie, so a page can call it while it renders; React keeps the answer
 * for one render, and an action reads it again.
 */
export const currentUser = cache(async (): Promise<User | null> => {
  // The cookie first: it makes the page one per request, so a build, which may have no database, stops here.
  const token = (await cookies()).get(sessionCookie)?.value
  // Before anybody is looked up, so nobody gets a user from before a request that is due.
  await settle()
  if (!token) return null

  const found = await db
    .selectFrom('sessions')
    .innerJoin('users', 'users.id', 'sessions.user_id')
    .where('sessions.token_hash', '=', hashToken(token))
    .select([
      'sessions.id as session',
      'users.id',
      'username',
      'display_name',
      'household_id',
      'server_admin as serverAdmin',
      'locale',
    ])
    // The table allows these three only.
    .select(sql<Role>`role`.as('role'))
    .select([
      sql<boolean>`switched_off_at is not null or last_used_at < now() - interval '30 days'`.as('ended'),
      sql<boolean>`last_used_at < now() - interval '1 hour'`.as('stale'),
    ])
    .executeTakeFirst()
  if (!found) return null

  if (found.ended) {
    await db.deleteFrom('sessions').where('id', '=', found.session).execute()
    return null
  }
  if (found.stale) {
    await db
      .updateTable('sessions')
      .set({ last_used_at: sql`now()` })
      .where('id', '=', found.session)
      .execute()
  }

  const { id, username, display_name: displayName, household_id: householdId, role, locale } = found
  const { serverAdmin } = found
  if (!isLocale(locale)) throw new Error(`the user ${id} has an unknown language`)
  return { id, username, displayName, householdId, role, serverAdmin, locale }
})

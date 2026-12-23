'use server'

import { db } from '@/db/client'
import { currentUser } from '@/modules/access/check'
import { cookies } from 'next/headers'
import { isLocale, localeCookie, localeCookieOptions } from './locales'

/**
 * Remembers the language: with the user when somebody is signed in, and in the cookie for the sign-in pages. Setting a
 * cookie in a server action makes Next.js render the open page again.
 */
export async function setLocale(value: string) {
  if (!isLocale(value)) return
  const user = await currentUser()
  if (user) await db.updateTable('users').set({ locale: value }).where('id', '=', user.id).execute()
  const store = await cookies()
  store.set(localeCookie, value, localeCookieOptions)
}

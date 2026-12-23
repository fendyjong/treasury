'use server'

import { cookies } from 'next/headers'
import { isLocale, localeCookie } from './locales'

const YEAR = 60 * 60 * 24 * 365

/** Remembers the language. Setting a cookie in a server action makes Next.js render the open page again. */
export async function setLocale(value: string) {
  if (!isLocale(value)) return
  const store = await cookies()
  store.set(localeCookie, value, { maxAge: YEAR, sameSite: 'lax', path: '/' })
}

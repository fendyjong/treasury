'use server'

import { db } from '@/db/client'
import { isLocale, localeCookie } from '@/i18n/locales'
import { sql } from 'kysely'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { checkSecrets, countAttempt, useCode } from './attempts'
import { requireUser } from './check'
import { freshKey, readNewKey, readNewPassword, setCredentials } from './credentials'
import { writeEvent } from './events'
import { hashPassword } from './password'
import { createSession, endSession, setSignedInCookies } from './session'
import { hashSetupCode } from './setup-code'
import { cleanUsername } from './username'

export type SignInAnswer = { ok: false; error: 'failed' | 'locked'; username: string } | null
export type SetupStart =
  | { ok: false; error: 'invalid'; username: string }
  | { ok: true; username: string; setupCode: string; key: string; qr: string }
  | null
export type SetupAnswer = {
  ok: false
  error: 'invalid' | 'passwordLength' | 'passwordMismatch' | 'codeWrong'
} | null

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAnswer> {
  const refuse = (error: 'failed' | 'locked') => ({ ok: false, error, username: field(form, 'username') }) as const

  const username = cleanUsername(field(form, 'username'))
  const user = username
    ? await db.selectFrom('users').selectAll().where('username', '=', username).executeTakeFirst()
    : undefined
  if (!user) return refuse('failed')
  const attempt = await countAttempt(user.id)
  if (!attempt) return refuse('locked')

  const { id } = user
  const step = await checkSecrets(user, field(form, 'password'), field(form, 'code'))
  const token =
    step !== null &&
    (await db.transaction().execute(async (trx) => {
      if (!(await useCode(trx, user, step, attempt.address))) return false
      await writeEvent(trx, { kind: 'sign_in', actor: id })
      return createSession(trx, id)
    }))
  if (!token) {
    await writeEvent(db, { kind: attempt.last ? 'sign_in_locked' : 'sign_in_failed', subject: id })
    return refuse('failed')
  }

  await setSignedInCookies(token, user.locale)
  redirect('/')
}

/** The user whose setup code this is. */
async function findSetup(form: FormData) {
  const username = cleanUsername(field(form, 'username'))
  if (!username) return undefined
  return db
    .selectFrom('users')
    .select('id')
    .where('username', '=', username)
    .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
    .where('setup_code_expires_at', '>', sql<Date>`now()`)
    .where('switched_off_at', 'is', null)
    .executeTakeFirst()
}

/** Step one of the setup. Nothing is stored: the new key travels in the form of step two. */
export async function startSetup(_: SetupStart, form: FormData): Promise<SetupStart> {
  const typed = field(form, 'username')
  if (!(await findSetup(form))) return { ok: false, error: 'invalid', username: typed }

  const username = cleanUsername(typed)!
  return { ok: true, username, setupCode: field(form, 'setupCode'), ...(await freshKey(username)) }
}

export async function finishSetup(_: SetupAnswer, form: FormData): Promise<SetupAnswer> {
  const found = await findSetup(form)
  if (!found) return { ok: false, error: 'invalid' }
  const password = readNewPassword(form)
  if (!password.ok) return password
  const authenticator = readNewKey(form)
  if (!authenticator.ok) return authenticator

  const password_hash = await hashPassword(password.password)
  const chosen = (await cookies()).get(localeCookie)?.value
  const done = await db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom('users')
      .select(['id', 'locale'])
      .where('id', '=', found.id)
      // Of two sent at once the second finds the code used.
      .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
      .where('switched_off_at', 'is', null)
      .forNoKeyUpdate()
      .executeTakeFirst()
    if (!user) return null
    const locale = isLocale(chosen) ? chosen : user.locale
    await trx.updateTable('users').set({ locale }).where('id', '=', user.id).execute()
    const token = await setCredentials(user.id, password_hash, authenticator.key, authenticator.step, trx)
    await writeEvent(trx, { kind: 'setup_done', actor: user.id })
    return { token, locale }
  })
  if (!done) return { ok: false, error: 'invalid' }

  await setSignedInCookies(done.token, done.locale)
  redirect('/')
}

export async function signOut() {
  const { id } = await requireUser()
  await endSession()
  await writeEvent(db, { kind: 'sign_out', actor: id })
  redirect('/sign-in')
}

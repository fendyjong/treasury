'use server'

import { db } from '@/db/client'
import { isLocale, localeCookie } from '@/i18n/locales'
import { sql } from 'kysely'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import QRCode from 'qrcode'
import { requireUser } from './check'
import { writeEvent } from './events'
import { hashPassword, isPassword, isPasswordLength, oneSpelling } from './password'
import { seal, unseal } from './secret-box'
import { createSession, endSession, setSignedInCookies } from './session'
import { hashSetupCode } from './setup-code'
import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'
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

const ATTEMPTS = 5

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/** Counts an attempt before anything is checked, so attempts sent at once cannot pass the lock. Null during a lock. */
async function countAttempt(user_id: string) {
  // The nearest proxy writes the last entry; the ones before it are whatever the client sent.
  const address = (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown'
  const { rows } = await sql<{ attempts: number }>`
    insert into sign_in_attempts as past (user_id, address, attempts) values (${user_id}, ${address}, 1)
    on conflict (user_id, address) do update set
      attempts = case when past.locked_until is null then past.attempts + 1 else 1 end,
      locked_until = case
        when past.locked_until is null and past.attempts + 1 >= ${ATTEMPTS} then now() + interval '15 minutes'
      end
    where past.locked_until is null or past.locked_until <= now()
    returning attempts`.execute(db)
  return rows.length > 0 ? { address, last: rows[0].attempts >= ATTEMPTS } : null
}

export async function signIn(_: SignInAnswer, form: FormData): Promise<SignInAnswer> {
  const refuse = (error: 'failed' | 'locked') => ({ ok: false, error, username: field(form, 'username') }) as const

  const username = cleanUsername(field(form, 'username'))
  const user = username
    ? await db.selectFrom('users').selectAll().where('username', '=', username).executeTakeFirst()
    : undefined
  if (!user) return refuse('failed')
  const attempt = await countAttempt(user.id)
  if (!attempt) return refuse('locked')

  const { id, password_hash, totp_secret, totp_last_step } = user
  let step: number | null = null
  if (user.switched_off_at || !password_hash || !totp_secret) {
    // As slow as the check of a password: a quick refusal would tell that the account is not in use.
    await hashPassword(field(form, 'password'))
  } else if (await isPassword(field(form, 'password'), password_hash)) {
    const last = totp_last_step === null ? null : Number(totp_last_step)
    step = acceptedStep(unseal(totp_secret), field(form, 'code'), last)
  }

  const token =
    step !== null &&
    (await db.transaction().execute(async (trx) => {
      const { numUpdatedRows } = await trx
        .updateTable('users')
        .set({ totp_last_step: step })
        .where('id', '=', id)
        // A reset in the meantime took this password away.
        .where('password_hash', '=', password_hash)
        // So did being switched off, which can happen while the password is checked.
        .where('switched_off_at', 'is', null)
        .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
        .executeTakeFirst()
      if (!numUpdatedRows) return false
      await trx
        .deleteFrom('sign_in_attempts')
        .where('user_id', '=', id)
        .where('address', '=', attempt.address)
        .execute()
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
  const key = toBase32(newKey())
  const qr = await QRCode.toDataURL(keyAddress(username, key))
  return { ok: true, username, setupCode: field(form, 'setupCode'), key, qr }
}

export async function finishSetup(_: SetupAnswer, form: FormData): Promise<SetupAnswer> {
  const found = await findSetup(form)
  if (!found) return { ok: false, error: 'invalid' }
  const password = field(form, 'password')
  if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' }
  if (oneSpelling(password) !== oneSpelling(field(form, 'repeatPassword')))
    return { ok: false, error: 'passwordMismatch' }
  const key = fromBase32(field(form, 'key'))
  const step = key && acceptedStep(key, field(form, 'code'), null)
  if (!key || step === null) return { ok: false, error: 'codeWrong' }

  const password_hash = await hashPassword(password)
  const chosen = (await cookies()).get(localeCookie)?.value
  const done = await db.transaction().execute(async (trx) => {
    const user = await trx
      .updateTable('users')
      .set({
        password_hash,
        totp_secret: seal(key),
        totp_last_step: step,
        setup_code_hash: null,
        setup_code_expires_at: null,
        added_by: null,
        ...(isLocale(chosen) && { locale: chosen }),
      })
      .where('id', '=', found.id)
      // Of two sent at once the second finds the code used.
      .where('setup_code_hash', '=', hashSetupCode(field(form, 'setupCode')))
      .where('switched_off_at', 'is', null)
      .returning(['id', 'locale'])
      .executeTakeFirst()
    if (!user) return null
    await trx.deleteFrom('sessions').where('user_id', '=', user.id).execute()
    await writeEvent(trx, { kind: 'setup_done', actor: user.id })
    return { token: await createSession(trx, user.id), locale: user.locale }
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

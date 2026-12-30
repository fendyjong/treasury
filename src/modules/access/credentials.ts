import type { DB } from '@/db/types'
import { sql, type Transaction } from 'kysely'
import QRCode from 'qrcode'
import 'server-only'
import { isPasswordLength, oneSpelling } from './password'
import type { Outcome } from './request-outcome'
import { closeOpen, type Trx } from './requests'
import { seal } from './secret-box'
import { createSession } from './session'
import { acceptedStep, fromBase32, keyAddress, newKey, toBase32 } from './totp'

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/** A key for the user's authenticator app, as text and as the image to scan. Nothing is stored: it travels in the form. */
export async function freshKey(username: string) {
  const key = toBase32(newKey())
  return { key, qr: await QRCode.toDataURL(keyAddress(username, key)) }
}

/** The fields `password` and `repeatPassword`. */
export function readNewPassword(form: FormData) {
  const password = field(form, 'password')
  if (!isPasswordLength(password)) return { ok: false, error: 'passwordLength' } as const
  if (oneSpelling(password) !== oneSpelling(field(form, 'repeatPassword')))
    return { ok: false, error: 'passwordMismatch' } as const
  return { ok: true, password } as const
}

/** The field `key`, and `code` as proof that the authenticator app has it. */
export function readNewKey(form: FormData) {
  const key = fromBase32(field(form, 'key'))
  const step = key && acceptedStep(key, field(form, 'code'), null)
  return key && step !== null ? ({ ok: true, key, step } as const) : ({ ok: false, error: 'codeWrong' } as const)
}

/**
 * Stores a new password and authenticator, ends whatever the old ones opened and every reset of the user, and gives the
 * token of a new session. The requests are closed before their resets are touched, in the order in which an approval
 * locks them.
 */
export async function setCredentials(
  user: string,
  password_hash: string,
  key: Buffer,
  step: number,
  trx: Transaction<DB>
) {
  await trx
    .updateTable('users')
    .set({
      password_hash,
      totp_secret: seal(key),
      totp_last_step: step,
      setup_code_hash: null,
      setup_code_expires_at: null,
      added_by: null,
    })
    .where('id', '=', user)
    .execute()
  await trx.deleteFrom('sessions').where('user_id', '=', user).execute()
  await trx.deleteFrom('sign_in_attempts').where('user_id', '=', user).execute()
  await endResetsOf(trx, user, 'withdrawn', user)
  return createSession(trx, user)
}

/** Ends every reset of the user's sign-in, and closes those that are open. The caller holds the user's row. */
export async function endResetsOf(trx: Trx, user: string, outcome: Outcome, actor: string | null) {
  await closeOpen(trx, { kind: 'sign_in_reset', subject: user }, outcome, actor)
  await trx
    .updateTable('access_resets')
    .set({ ended_at: sql`now()` })
    .where('ended_at', 'is', null)
    .where('request_id', 'in', (eb) =>
      eb.selectFrom('access_requests').select('id').where('subject_user_id', '=', user)
    )
    .execute()
}

/**
 * Clears the setup code of every user of the household who has not set up. Whoever leaves it or is switched off may know
 * one, and could finish that setup to get back in. The caller holds the household.
 */
export async function clearSetupCodes(trx: Trx, household: string) {
  await trx
    .updateTable('users')
    .set({ setup_code_hash: null, setup_code_expires_at: null })
    .where('household_id', '=', household)
    .where('added_by', 'is not', null)
    .execute()
}

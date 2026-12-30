'use server'

import { db } from '@/db/client'
import type { Users } from '@/db/types'
import type { Selectable, Updateable } from 'kysely'
import { cookies } from 'next/headers'
import { checkSecrets, countAttempt, useCode } from './attempts'
import { requireUser } from './check'
import { readNewKey, readNewPassword } from './credentials'
import { writeEvent } from './events'
import { hashPassword } from './password'
import { seal, unseal } from './secret-box'
import { hashToken } from './session'
import { sessionCookie } from './session-cookie'

export type AccountAnswer =
  { ok: true } | { ok: false; error: 'passwordLength' | 'passwordMismatch' | 'codeWrong' | 'locked' | 'wrong' } | null

const field = (form: FormData, name: string) => String(form.get(name) ?? '')

/**
 * Stores what `make` gives once the present password and code are right, and signs every other device out. Null from
 * `make` refuses the new values.
 */
async function change(
  id: string,
  form: FormData,
  kind: 'password_changed' | 'authenticator_changed',
  make: (user: Selectable<Users>) => Promise<Updateable<Users> | null>
): Promise<AccountAnswer> {
  const attempt = await countAttempt(id)
  if (!attempt) return { ok: false, error: 'locked' }
  const user = await db.selectFrom('users').selectAll().where('id', '=', id).executeTakeFirstOrThrow()
  const step = await checkSecrets(user, field(form, 'currentPassword'), field(form, 'currentCode'))
  if (step !== null) {
    const changes = await make(user)
    if (!changes) {
      // The password and the code were right, so only a lock is logged.
      if (attempt.last) await writeEvent(db, { kind: 'sign_in_locked', actor: id, subject: id })
      return { ok: false, error: 'codeWrong' }
    }
    const present = hashToken((await cookies()).get(sessionCookie)?.value ?? '')
    const done = await db.transaction().execute(async (trx) => {
      if (!(await useCode(trx, user, step, attempt.address))) return false
      await trx.updateTable('users').set(changes).where('id', '=', id).execute()
      await trx.deleteFrom('sessions').where('user_id', '=', id).where('token_hash', '<>', present).execute()
      await writeEvent(trx, { kind, actor: id, subject: id })
      return true
    })
    if (done) return { ok: true }
  }
  await writeEvent(db, { kind: attempt.last ? 'sign_in_locked' : 'sign_in_failed', actor: id, subject: id })
  return { ok: false, error: 'wrong' }
}

export async function changePassword(_: AccountAnswer, form: FormData): Promise<AccountAnswer> {
  const { id } = await requireUser()
  // The new values first: they need no secret, so a mistake in them counts as no attempt.
  const password = readNewPassword(form)
  if (!password.ok) return password
  return change(id, form, 'password_changed', async () => ({ password_hash: await hashPassword(password.password) }))
}

export async function changeAuthenticator(_: AccountAnswer, form: FormData): Promise<AccountAnswer> {
  const { id } = await requireUser()
  const authenticator = readNewKey(form)
  if (!authenticator.ok) return authenticator
  const { key, step } = authenticator
  return change(id, form, 'authenticator_changed', async (user) =>
    // The stored key again would shut nobody out who has seen it.
    key.equals(unseal(user.totp_secret!)) ? null : { totp_secret: seal(key), totp_last_step: step }
  )
}

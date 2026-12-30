import { db } from '@/db/client'
import type { DB, Users } from '@/db/types'
import { sql, type Selectable, type Transaction } from 'kysely'
import { headers } from 'next/headers'
import 'server-only'
import { hashPassword, isPassword } from './password'
import { unseal } from './secret-box'
import { acceptedStep } from './totp'

type User = Selectable<Users>

const ATTEMPTS = 5

/** Counts an attempt before anything is checked, so attempts sent at once cannot pass the lock. Null during a lock. */
export async function countAttempt(user_id: string) {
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

/** The step of the code when the password and the code are both right, otherwise null. Nothing is used up yet. */
export async function checkSecrets(user: User, password: string, code: string) {
  const { password_hash, totp_secret, totp_last_step } = user
  if (user.switched_off_at || !password_hash || !totp_secret) {
    // As slow as the check of a password: a quick refusal would tell that the account is not in use.
    await hashPassword(password)
    return null
  }
  if (!(await isPassword(password, password_hash))) return null
  return acceptedStep(unseal(totp_secret), code, totp_last_step === null ? null : Number(totp_last_step))
}

/** Uses the code up and forgets the attempts at this address. False when the sign-in was changed or the code used since. */
export async function useCode(trx: Transaction<DB>, user: User, step: number, address: string) {
  const { numUpdatedRows } = await trx
    .updateTable('users')
    .set({ totp_last_step: step })
    .where('id', '=', user.id)
    // While the password was checked, a reset or a change of the password can have replaced it,
    .where('password_hash', '=', user.password_hash)
    // a new authenticator can have taken the place of the one this code is from,
    .where('totp_secret', '=', user.totp_secret)
    // and the user can have been switched off.
    .where('switched_off_at', 'is', null)
    .where((eb) => eb.or([eb('totp_last_step', 'is', null), eb('totp_last_step', '<', String(step))]))
    .executeTakeFirst()
  if (!numUpdatedRows) return false
  await trx.deleteFrom('sign_in_attempts').where('user_id', '=', user.id).where('address', '=', address).execute()
  return true
}

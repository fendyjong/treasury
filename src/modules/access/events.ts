import type { DB } from '@/db/types'
import type { Kysely } from 'kysely'
import 'server-only'

type Event = {
  kind:
    | 'sign_in'
    | 'sign_in_failed'
    | 'sign_in_locked'
    | 'setup_done'
    | 'sign_out'
    | 'taxpayer_created'
    | 'taxpayer_renamed'
  actor?: string
  subject?: string
  detail?: Record<string, string>
}

/** Writes the audit log. `detail` never holds a password, a code, a key, a token or anything typed to sign in. */
export async function writeEvent(on: Kysely<DB>, { kind, actor, subject, detail }: Event) {
  await on
    .insertInto('access_events')
    .values({ kind, actor_user_id: actor, subject_user_id: subject, detail: detail && JSON.stringify(detail) })
    .execute()
}

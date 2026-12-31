import type { DB, JsonObject } from '@/db/types'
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
    | 'grant_given'
    | 'grant_taken_back'
    | 'grants_removed'
    | 'file_added'
    | 'file_removed'
    | 'reset_asked'
    | 'reset_approved'
    | 'reset_stopped'
    | 'reset_used'
    | 'password_changed'
    | 'authenticator_changed'
    | 'document_added'
    | 'document_changed'
    | 'document_removed'
    | 'assistant_key_set'
    | 'assistant_key_removed'
    | 'assistant_model_set'
    | 'account_given'
    | 'combining_proposed'
    | 'combining_agreed'
    | 'combining_ended'
    | 'books_combined'
  actor?: string
  subject?: string
  detail?: JsonObject
}

/** Writes the audit log. `detail` never holds a password, a code, a key, a token or anything typed to sign in. */
export async function writeEvent(on: Kysely<DB>, { kind, actor, subject, detail }: Event) {
  await on
    .insertInto('access_events')
    .values({ kind, actor_user_id: actor, subject_user_id: subject, detail: detail && JSON.stringify(detail) })
    .execute()
}

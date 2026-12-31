// Only for tests, beside the ones of `access` and `books`. SECRET_KEY has to be set.
import { db } from '@/db/client'
import { seal } from '@/modules/access/secret-box'
import { randomUUID } from 'node:crypto'

/** Gives a household an invented key and a model; without a model none is picked yet. */
export const setUpAssistant = (household_id: string, key_set_by: string, model: string | null = 'contoh/jambu') =>
  db
    .insertInto('assistant_settings')
    .values({
      household_id,
      key_sealed: seal(Buffer.from('kunci contoh')),
      key_end: 'toh',
      key_set_by,
      key_set_at: new Date(),
      model,
    })
    .execute()

/** The row of a file of a record, without the file itself. */
export async function putFileRow(record_kind: string, record_id: string, uploaded_by: string) {
  const id = randomUUID()
  const about = { name: 'nota.pdf', type: 'application/pdf', size: 1, sha256: Buffer.alloc(32) }
  await db
    .insertInto('files')
    .values({ id, record_kind, record_id, uploaded_by, ...about })
    .execute()
  return id
}

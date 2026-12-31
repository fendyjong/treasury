import { maxFileSize } from '@/components/ui/file-limits'
import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { currentUser, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import type { Transaction } from 'kysely'
import { createHash, randomUUID } from 'node:crypto'
import 'server-only'
import { kindOf } from './kind-of'
import { owners } from './owners'
import { isId, open, put, remove } from './store'

export type FileRow = { id: string; name: string; type: string; size: number; addedBy: string; addedAt: Date }
/** `error` is `denied`, a key of the screen text `access`, or a key of the screen text `files`. */
export type FileResult = { ok: true } | { ok: false; error: string }

const refused = (error: string): FileResult => ({ ok: false, error })

/** Asks the part that owns the record. The kind may come from a form, so `constructor` must not count as one. */
async function may(question: 'mayView' | 'mayChange', kind: string, recordId: string) {
  return Object.hasOwn(owners, kind) && isId(recordId) && owners[kind][question](recordId)
}

/**
 * Whose books the record is in; undefined for a kind that never passes into others. Ask it before `may`, and again in the
 * transaction that writes: when the answer changed, the right was asked for books that the record has left.
 */
const booksOf = async (kind: string, recordId: string, trx?: Transaction<DB>) =>
  Object.hasOwn(owners, kind) && isId(recordId) ? owners[kind].booksOf?.(recordId, trx) : undefined

/** The name for showing: without the folders before it and without control characters, 1 to 200 characters. */
export function shownName(name: string) {
  const plain = name
    .slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1)
    .replace(/\p{Cc}/gu, '')
    .trim()
  return [...plain].slice(0, 200).join('') || 'file'
}

/** Removes a file that no row names, so nobody can reach it: a disk that refuses is only worth a line in the log. */
async function discard(id: string) {
  try {
    await remove(id)
  } catch (error) {
    console.error(`the file ${id} is still on the disk:`, error)
  }
}

/** The files of a record, oldest first; none for a user who may not see the record. */
export async function filesOf(kind: string, recordId: string): Promise<FileRow[]> {
  if (!(await currentUser()) || !(await may('mayView', kind, recordId))) return []
  return db
    .selectFrom('files')
    .innerJoin('users', 'users.id', 'files.uploaded_by')
    .select(['files.id', 'name', 'type', 'size', 'display_name as addedBy', 'files.created_at as addedAt'])
    .where('record_kind', '=', kind)
    .where('record_id', '=', recordId)
    .orderBy('files.created_at')
    .orderBy('files.id')
    .execute()
}

export async function addFile(kind: string, recordId: string, file: File): Promise<FileResult> {
  const user = await currentUser()
  const books = await booksOf(kind, recordId)
  if (!user || !(await may('mayChange', kind, recordId))) return refused('denied')
  if (file.size > maxFileSize) return refused('tooBig')
  const bytes = Buffer.from(await file.arrayBuffer())
  const type = kindOf(bytes)
  if (!type) return refused('wrongType')

  const id = randomUUID()
  await put(id, bytes)
  let added: boolean
  try {
    added = await db.transaction().execute(async (trx) => {
      if ((await booksOf(kind, recordId, trx)) !== books) return false
      const { record_id } = await trx
        .insertInto('files')
        .values({
          id,
          record_kind: kind,
          record_id: recordId,
          name: shownName(file.name),
          type,
          size: bytes.length,
          sha256: createHash('sha256').update(bytes).digest(),
          uploaded_by: user.id,
        })
        .returning('record_id')
        .executeTakeFirstOrThrow()
      await writeEvent(trx, { kind: 'file_added', actor: user.id, detail: { file: id, record_kind: kind, record_id } })
      return true
    })
  } catch (error) {
    // A commit whose answer was lost has stored the row, and then the file must stay. So it must when nobody can tell.
    const hasNoRow = await db
      .selectFrom('files')
      .select('id')
      .where('id', '=', id)
      .executeTakeFirst()
      .then(
        (row) => !row,
        () => false
      )
    if (hasNoRow) await discard(id)
    throw error
  }
  if (added) return { ok: true }
  await discard(id)
  return refused('denied')
}

export async function removeFile(id: string): Promise<FileResult> {
  const user = await currentUser()
  if (!user || !isId(id)) return refused('denied')
  const file = await db
    .selectFrom('files')
    .select(['id', 'record_kind', 'record_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (!file) return refused('denied')
  const books = await booksOf(file.record_kind, file.record_id)
  if (!(await may('mayChange', file.record_kind, file.record_id))) return refused('denied')

  const removed = await db.transaction().execute(async (trx) => {
    if ((await booksOf(file.record_kind, file.record_id, trx)) !== books) return false
    const { numDeletedRows } = await trx.deleteFrom('files').where('id', '=', file.id).executeTakeFirstOrThrow()
    // Somebody else removed it in the meantime.
    if (numDeletedRows === BigInt(0)) return false
    const { record_kind, record_id } = file
    await writeEvent(trx, { kind: 'file_removed', actor: user.id, detail: { file: file.id, record_kind, record_id } })
    return true
  })
  if (!removed) return refused('denied')
  await discard(file.id)
  return { ok: true }
}

/**
 * Forgets every file of a record that is being deleted. The part that owns the record has authorised that, and calls this
 * in the same transaction; it uses no other connection, because the caller may hold a lock. What it returns takes the
 * files off the disk: call it once the transaction is committed. That never throws.
 */
export async function removeFilesOf(
  kind: string,
  recordId: string,
  user: User,
  trx: Transaction<DB>
): Promise<() => Promise<void>> {
  const removed = await trx
    .deleteFrom('files')
    .where('record_kind', '=', kind)
    .where('record_id', '=', recordId)
    .returning(['id', 'record_kind', 'record_id'])
    .execute()
  for (const { id, record_kind, record_id } of removed)
    await writeEvent(trx, { kind: 'file_removed', actor: user.id, detail: { file: id, record_kind, record_id } })
  return async () => {
    for (const { id } of removed) await discard(id)
  }
}

/** A file to send; null when there is none that the signed-in user may see. */
export async function openFile(id: string) {
  if (!(await currentUser()) || !isId(id)) return null
  const file = await db
    .selectFrom('files')
    .select(['id', 'name', 'type', 'record_kind', 'record_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (!file || !(await may('mayView', file.record_kind, file.record_id))) return null
  try {
    return { name: file.name, type: file.type, content: await open(file.id) }
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error
    console.error(`the file ${file.id} has a row but is not on the disk`)
    return null
  }
}

/** The name and the type of a file that `openFile` opens for the signed-in user, or null. */
export async function fileInfo(id: string) {
  const file = await openFile(id)
  return file && { name: file.name, type: file.type }
}

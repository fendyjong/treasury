import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, requireUser, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { grantsToMe, removeRecordGrants, type Giving, type RecordRef } from '@/modules/access/grants'
import { isId } from '@/modules/access/requests'
import { cleanText } from '@/modules/access/username'
import { isDay, settingsOf, today } from '@/modules/books/today'
import { removeFilesOf } from '@/modules/files/files'
import { sql, type Transaction } from 'kysely'
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { kinds, labelOf } from './kinds'

/** Whose documents: those of a taxpayer or those of a household. */
export type Side = { taxpayer: string } | { household: string }
/** `error` is `denied`, or `invalid` with the name of the field. A new document's answer has its id. */
export type Answer = { ok: true; id?: string } | { ok: false; error: 'denied' | 'invalid'; field?: string }
/** As they were typed. */
export type Fields = Record<'kind' | 'name' | 'number' | 'issuedOn' | 'expiresOn' | 'notes', string> & { old: boolean }

const denied = { ok: false, error: 'denied' } as const

const kindOf = (side: Side) => ('taxpayer' in side ? 'documents.personal' : 'documents.household')
const may = (verb: 'view' | 'create' | 'edit' | 'delete', side: Side & { id?: string }) =>
  can(`${kindOf(side)}.${verb}`, side)

/** Read as text: `pg` would make a date a time in the server's zone. */
const issuedOn = sql<string | null>`issued_on::text`
const expiresOn = sql<string | null>`expires_on::text`

/** Every document with whose it is, for this file only: it asks for no permission. */
const stored = () =>
  db
    .selectFrom('documents')
    .leftJoin('taxpayers', 'taxpayers.id', 'documents.taxpayer_id')
    .innerJoin('households', (join) =>
      join.on('households.id', '=', (eb) => eb.fn.coalesce('taxpayers.household_id', 'documents.household_id'))
    )
    .select(['documents.id', 'documents.taxpayer_id', 'documents.household_id', 'documents.kind', 'documents.name'])
    .select(['number', 'notes', 'is_old as old', issuedOn.as('issuedOn'), expiresOn.as('expiresOn')])
    .select((eb) => ['country', eb.fn.coalesce('taxpayers.name', 'households.name').as('whose')])

/** Tells of a document from 60 days before its last day, and that it is over from the day after it. */
export function reminderOf(expiresOn: string | null, today: string) {
  const ahead = new Date(`${today}T00:00:00Z`)
  ahead.setUTCDate(ahead.getUTCDate() + 60)
  if (!expiresOn || expiresOn > ahead.toISOString().slice(0, 10)) return null
  return expiresOn < today ? 'ranOut' : 'runsOut'
}

type Row = Awaited<ReturnType<ReturnType<typeof stored>['execute']>>[number]

function asDocument({ taxpayer_id, household_id, country, ...row }: Row) {
  const { zone } = settingsOf(country)
  // The table keeps exactly one of the two.
  const side: Side = taxpayer_id !== null ? { taxpayer: taxpayer_id } : { household: household_id! }
  return { ...row, side, zone, reminder: row.old ? null : reminderOf(row.expiresOn, today(zone)) }
}

export type Document = ReturnType<typeof asDocument>

/** What the check is asked about a document. */
const resourceOf = ({ side, id }: Document) => ({ ...side, id })

/** A document whether the signed-in user may see it or not; null when there is none. Whoever calls it asks what they may. */
export async function storedDocument(id: string) {
  const row = isId(id) ? await stored().where('documents.id', '=', id).executeTakeFirst() : undefined
  return row ? asDocument(row) : null
}

/** A document with what the signed-in user may do; null when they may not see it. */
export async function documentOf(id: string) {
  const document = await storedDocument(id)
  if (!document || !(await may('view', resourceOf(document)))) return null
  return {
    ...document,
    mayEdit: await may('edit', resourceOf(document)),
    mayDelete: await may('delete', resourceOf(document)),
  }
}

/** The document as a record that access is given to. */
export async function recordOf(document: Document): Promise<RecordRef> {
  return { kind: kindOf(document.side), id: document.id, label: labelOf(await getTranslations('documents'), document) }
}

/** Whose the document is, as the grants take it. */
export const givingOf = ({ side }: Document): Giving => ('taxpayer' in side ? side.taxpayer : side)

/** Whether the signed-in user may add a document. Its scan is added on its page, so they must see and change it too. */
export async function mayAdd(side: Side) {
  return (await may('create', side)) && (await may('view', side)) && (await may('edit', side))
}

/** The name of a taxpayer or a household that the signed-in user may add documents to, or null. */
export async function nameToAddTo(side: Side) {
  if (!(await mayAdd(side))) return null
  const found =
    'taxpayer' in side
      ? await db.selectFrom('taxpayers').select('name').where('id', '=', side.taxpayer).executeTakeFirst()
      : await db.selectFrom('households').select('name').where('id', '=', side.household).executeTakeFirst()
  return found?.name ?? null
}

const place = (kind: string) => (kinds as readonly string[]).indexOf(kind)

/** The documents the signed-in user may see: old ones last, then by kind, then the newest first. */
export async function documentsOf(side: Side): Promise<Document[]> {
  const rows = await stored()
    .where((eb) =>
      'taxpayer' in side
        ? eb('documents.taxpayer_id', '=', side.taxpayer)
        : eb('documents.household_id', '=', side.household)
    )
    .orderBy('is_old')
    .orderBy('issued_on', (order) => order.desc().nullsLast())
    .orderBy('documents.created_at', 'desc')
    .execute()
  const seen = await filterAllowed(`${kindOf(side)}.view`, rows.map(asDocument), resourceOf)
  return seen.sort((a, b) => Number(a.old) - Number(b.old) || place(a.kind) - place(b.kind))
}

export type Part = { side: Side; name: string; documents: Document[]; mayAdd: boolean }

/** What `/documents` shows the signed-in user. */
export async function documentParts() {
  const { id, householdId } = await requireUser()
  const given = await grantsToMe()
  const partOf = async (side: Side, name: string): Promise<Part> => ({
    side,
    name,
    documents: await documentsOf(side),
    mayAdd: await mayAdd(side),
  })

  const { name } = await db
    .selectFrom('households')
    .select('name')
    .where('id', '=', householdId)
    .executeTakeFirstOrThrow()
  const ids = given.flatMap(({ taxpayer }) => (taxpayer ? [taxpayer.id] : []))
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'keeper_user_id', 'is_self'])
    .where((where) =>
      where.or([
        where('household_id', '=', householdId),
        where('keeper_user_id', '=', id),
        ...(ids.length > 0 ? [where('id', 'in', ids)] : []),
      ])
    )
    .orderBy((order) => order('keeper_user_id', '=', id), 'desc')
    .orderBy('name')
    .orderBy('id')
    .execute()
  const others = new Map(given.flatMap(({ household }) => (household ? [[household.id, household.name]] : [])))
  others.delete(householdId)

  const ofTaxpayers = await Promise.all(taxpayers.map((taxpayer) => partOf({ taxpayer: taxpayer.id }, taxpayer.name)))
  const ofOthers = await Promise.all([...others].map(([household, name]) => partOf({ household }, name)))
  return {
    ofHousehold: await partOf({ household: householdId }, name),
    ofTaxpayers: ofTaxpayers.filter(({ documents, mayAdd }) => documents.length > 0 || mayAdd),
    ofOthers: ofOthers.filter(({ documents }) => documents.length > 0),
    hasOwnRecord: taxpayers.some(({ keeper_user_id, is_self }) => keeper_user_id === id && is_self),
  }
}

/** Of how many documents the signed-in user is reminded: a person's keeper, and every user of a household for its own. */
export async function runningOut() {
  const { id, householdId } = await requireUser()
  const rows = await stored()
    .where((where) => where.or([where('keeper_user_id', '=', id), where('documents.household_id', '=', householdId)]))
    .where('is_old', '=', false)
    .where('expires_on', 'is not', null)
    .execute()
  return rows.map(asDocument).filter(({ reminder }) => reminder !== null).length
}

/** The values to store, or the name of the first field that breaks its rule. */
function checked(fields: Fields) {
  const [name, number, issued_on, expires_on, notes] = (['name', 'number', 'issuedOn', 'expiresOn', 'notes'] as const)
    // A browser sends a line break as two characters.
    .map((field) => cleanText(fields[field]).replaceAll('\r\n', '\n') || null)
  const tooLong = (text: string | null, most: number) => text !== null && [...text].length > most

  if (place(fields.kind) < 0) return 'kind'
  if (tooLong(name, 100) || (fields.kind === 'other' && !name)) return 'name'
  if (tooLong(number, 100)) return 'number'
  if (issued_on && !isDay(issued_on)) return 'issuedOn'
  if (expires_on && (!isDay(expires_on) || (issued_on && issued_on > expires_on))) return 'expiresOn'
  if (tooLong(notes, 1000)) return 'notes'
  return { kind: fields.kind, name, number, issued_on, expires_on, notes, is_old: fields.old }
}

const invalid = (field: string) => ({ ok: false, error: 'invalid', field }) as const

type Logged = { id: string; kind: string; taxpayer_id: string | null; household_id: string | null }
/** Never with a name or a number. */
const log = (trx: Transaction<DB>, kind: `document_${'added' | 'changed' | 'removed'}`, user: User, row: Logged) =>
  writeEvent(trx, {
    kind,
    actor: user.id,
    detail: {
      document: row.id,
      ...(row.taxpayer_id !== null ? { taxpayer: row.taxpayer_id } : { household: row.household_id }),
      kind: row.kind,
    },
  })
const logged = ['id', 'kind', 'taxpayer_id', 'household_id'] as const

/** Holds the document until the transaction ends; false when somebody has removed it. */
const lock = async (trx: Transaction<DB>, id: string) =>
  (await trx.selectFrom('documents').select('id').where('id', '=', id).forUpdate().executeTakeFirst()) !== undefined

export async function addDocument(side: Side, fields: Fields): Promise<Answer> {
  const user = await requireUser()
  if (!(await mayAdd(side))) return denied
  const values = checked(fields)
  if (typeof values === 'string') return invalid(values)

  return db.transaction().execute(async (trx) => {
    const row = await trx
      .insertInto('documents')
      .values({
        ...values,
        ...('taxpayer' in side ? { taxpayer_id: side.taxpayer } : { household_id: side.household }),
        added_by: user.id,
      })
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_added', user, row)
    return { ok: true, id: row.id }
  })
}

/** Changes what is known of a document. Whose it is stays as it is. */
export async function changeDocument(id: string, fields: Fields): Promise<Answer> {
  const user = await requireUser()
  const document = await storedDocument(id)
  if (!document || !(await may('edit', resourceOf(document)))) return denied
  const values = checked(fields)
  if (typeof values === 'string') return invalid(values)

  return db.transaction().execute(async (trx) => {
    if (!(await lock(trx, document.id))) return denied
    const row = await trx
      .updateTable('documents')
      .set(values)
      .where('id', '=', document.id)
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_changed', user, row)
    return { ok: true }
  })
}

/** Removes a document with its files and the access given to it. */
export async function removeDocument(id: string): Promise<Answer> {
  const user = await requireUser()
  const document = await storedDocument(id)
  if (!document || !(await may('delete', resourceOf(document)))) return denied

  const kind = kindOf(document.side)
  const clearDisk = await db.transaction().execute(async (trx) => {
    if (!(await lock(trx, document.id))) return null
    await removeRecordGrants(kind, document.id, user, trx)
    const clearDisk = await removeFilesOf(kind, document.id, user, trx)
    const row = await trx
      .deleteFrom('documents')
      .where('id', '=', document.id)
      .returning(logged)
      .executeTakeFirstOrThrow()
    await log(trx, 'document_removed', user, row)
    return clearDisk
  })
  if (!clearDisk) return denied
  await clearDisk()
  return { ok: true }
}

/**
 * Whether a document to which access has just been given is still there. When it was removed meanwhile, the grants go too:
 * nobody could take them back, and they would keep the household from ever being deleted.
 */
export async function keepsGrants(document: Document): Promise<boolean> {
  const user = await requireUser()
  return db.transaction().execute(async (trx) => {
    if (await lock(trx, document.id)) return true
    await removeRecordGrants(kindOf(document.side), document.id, user, trx)
    return false
  })
}

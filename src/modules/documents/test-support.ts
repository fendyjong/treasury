// Only for tests, like the one of `access`, which stands in for Next.js.
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import type { Documents } from '@/db/types'
import { addGrant, addHousehold, addTaxpayerOf, addUser, newBrowser } from '@/modules/access/test-support'
import { today } from '@/modules/books/today'
import type { Insertable } from 'kysely'
import type { Fields, Side } from './documents'

/**
 * Two households: in one `keeper`, who is an admin, with their own taxpayer, `admin`, `member`, who manages, and `reader`;
 * in the other `stranger`.
 */
export async function twoHouseholds() {
  await resetDatabase()
  newBrowser()
  const household = await addHousehold()
  const elsewhere = await addHousehold()
  await db.updateTable('households').set({ name: 'Rumah Jauh' }).where('id', '=', elsewhere).execute()
  const users = {
    keeper: await addUser(household, { username: 'budi', display_name: 'Budi Contoh' }),
    admin: await addUser(household, { username: 'rini', display_name: 'Rini Contoh' }),
    member: await addUser(household, { username: 'siti', display_name: 'Siti Contoh', role: 'manager' }),
    reader: await addUser(household, { username: 'tono', display_name: 'Tono Contoh', role: 'reader' }),
    stranger: await addUser(elsewhere, { username: 'joko', display_name: 'Joko Contoh' }),
  }
  const taxpayer = await addTaxpayerOf(users.keeper, household, 'Budi Contoh')
  await db.updateTable('taxpayers').set({ is_self: true }).where('id', '=', taxpayer).execute()
  return { household, elsewhere, users, taxpayer }
}

/** The day so many days from today in Jakarta, where the invented households live. */
export function dayFromNow(days: number) {
  const day = new Date(`${today('Asia/Jakarta')}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() + days)
  return day.toISOString().slice(0, 10)
}

/** Stores a document as it is, without asking who may add it. */
export async function putDocument(side: Side, added_by: string, more: Partial<Insertable<Documents>> = {}) {
  const whose = 'taxpayer' in side ? { taxpayer_id: side.taxpayer } : { household_id: side.household }
  const document = { ...whose, kind: 'passport', added_by, ...more }
  return (await db.insertInto('documents').values(document).returning('id').executeTakeFirstOrThrow()).id
}

/** Gives access to one document, or to everything under a taxpayer, without asking who may. */
export function open(side: Side, id: string | null, given_by: string, to_user_id: string, actions: string[]) {
  const [whose, record_kind] =
    'taxpayer' in side
      ? [{ taxpayer_id: side.taxpayer }, 'documents.personal']
      : [{ household_id: side.household }, 'documents.household']
  return addGrant({ to_user_id, given_by, ...whose, ...(id && { record_kind, record_id: id }) }, actions)
}

export const fieldsOf = (more: Partial<Fields> = {}): Fields => ({
  kind: 'identity_card',
  name: '',
  number: '',
  issuedOn: '',
  expiresOn: '',
  notes: '',
  old: false,
  ...more,
})

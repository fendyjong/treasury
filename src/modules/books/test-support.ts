// Only for tests, like the one of `access`, which stands in for Next.js.
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { saveEntry, type EntryFields, type LineFields } from './entries'
import { openBooks } from './ledger'

// For `vi.mock('next-intl/server', …)`.
export { getLocale, getTranslations } from '@/i18n/test-support'

/**
 * A household with a keeper, who is signed in, and a taxpayer with open books in rupiah; and two users of another
 * household, who have only what is given to them.
 */
export async function openBooksOfKeeper() {
  await resetDatabase()
  newBrowser()
  const household = await addHousehold()
  const keeper = await addUser(household, { username: 'budi', display_name: 'Budi Contoh' })
  const elsewhere = await addHousehold()
  const owner = await addUser(elsewhere, { username: 'siti', display_name: 'Siti Contoh' })
  const other = await addUser(elsewhere, { username: 'wati', display_name: 'Wati Contoh' })
  const taxpayer = await addTaxpayerOf(keeper, household, 'Toko Contoh')
  await signInAs(keeper)
  await openBooks(taxpayer, 'IDR')
  return { household, elsewhere, keeper, owner, other, taxpayer }
}

/** The id of an account by its code. */
export async function accountId(taxpayer: string, code: string) {
  const found = db
    .selectFrom('books_accounts')
    .select('id')
    .where('taxpayer_id', '=', taxpayer)
    .where('code', '=', code)
  return (await found.executeTakeFirstOrThrow()).id
}

/** A cash account that is the owner's own and private, stored without asking. */
export async function addPrivateCash(taxpayer: string, owner_user_id: string, code = '1900') {
  const account = { taxpayer_id: taxpayer, code, name: 'Kas Siti', type: 'asset', flow: 'operating', is_cash: true }
  return (
    await db
      .insertInto('books_accounts')
      .values({ ...account, owner_user_id, private: true })
      .returning('id')
      .executeTakeFirstOrThrow()
  ).id
}

/** The fields of an entry from lines like `['1000', 50]`: a code and a debit, or a credit when it is below zero. */
export async function fieldsOf(
  taxpayer: string,
  date: string,
  lines: [code: string, amount: number][],
  more: Partial<EntryFields> = {}
): Promise<EntryFields> {
  const typed = lines.map(async ([code, amount]): Promise<LineFields> => {
    const account = await accountId(taxpayer, code)
    return { account, debit: amount > 0 ? `${amount}` : '', credit: amount < 0 ? `${-amount}` : '', memo: '' }
  })
  return { taxpayer, date, description: 'Contoh', lines: await Promise.all(typed), ...more }
}

/** Saves an entry as the signed-in user and returns its id. */
export async function enter(...fields: Parameters<typeof fieldsOf>) {
  const saved = await saveEntry(await fieldsOf(...fields))
  if (!saved.ok) throw new Error(saved.error)
  return saved.entry
}

export type Lines = [code: string, amount: number, asset?: LineFields['asset']][]

/** The fields of an entry whose lines may name an asset; a line without one says nothing about it. */
export async function fieldsWith(taxpayer: string, date: string, lines: Lines, more: Partial<EntryFields> = {}) {
  const amounts = lines.map(([code, amount]): [string, number] => [code, amount])
  const fields = await fieldsOf(taxpayer, date, amounts, more)
  return { ...fields, lines: fields.lines.map((line, index) => ({ ...line, asset: lines[index][2] })) }
}

/** Saves such an entry as the signed-in user and returns its id. */
export async function enterWith(...fields: Parameters<typeof fieldsWith>) {
  const saved = await saveEntry(await fieldsWith(...fields))
  if (!saved.ok) throw new Error(saved.error)
  return saved.entry
}

// Only for tests, like the one of `access`, which stands in for Next.js.
import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { getTranslations } from '@/i18n/test-support'
import { addHousehold, addTaxpayerOf, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { carryOver, type Closing } from './closing'
import { saveEntry, type EntryFields, type LineFields } from './entries'
import { openBooks } from './ledger'
import { parseAmount, parseRate, valueAt } from './money'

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

/** A cash account in another currency, stored without asking. One that is private is its owner's alone. */
export async function addForeignCash(
  taxpayer_id: string,
  owner_user_id: string,
  {
    code = '1010',
    currency = 'USD',
    name = `Kas ${currency}`,
    isPrivate = false,
  }: { code?: string; currency?: string; name?: string; isPrivate?: boolean } = {}
) {
  const account = { taxpayer_id, owner_user_id, code, currency, name, private: isPrivate }
  const added = await db
    .insertInto('books_accounts')
    .values({ ...account, type: 'asset', flow: 'operating', is_cash: true })
    .returning('id')
    .executeTakeFirstOrThrow()
  return added.id
}

type ForeignLine = { code: string; debit?: string; credit?: string; foreign: Record<string, string> }
/** Money that is bought; without a day it is that of the entry. */
export const buy = (code: string, amount: string, rate: string, day = ''): ForeignLine => ({
  code,
  debit: valueAt(parseAmount(amount)!, parseRate(rate)!)!,
  foreign: { what: 'bought', amount, rate, day },
})
export const out = (code: string, amount: string, credit = ''): ForeignLine => ({
  code,
  credit,
  foreign: { what: 'out', amount },
})
export const moved = (code: string, amount: string, debit = ''): ForeignLine => ({
  code,
  debit,
  foreign: { what: 'moved', amount },
})

/** The fields of an entry with lines of `buy`, `out` and `moved` and ordinary ones like `['1000', -5]`. */
export async function foreignFields(
  taxpayer: string,
  date: string,
  lines: (ForeignLine | [code: string, amount: number])[],
  more: Partial<EntryFields> = {}
): Promise<EntryFields> {
  const typed = lines.map(async (line): Promise<LineFields> => {
    if (Array.isArray(line)) return (await fieldsOf(taxpayer, date, [line])).lines[0]
    const { code, debit = '', credit = '', foreign } = line
    return { account: await accountId(taxpayer, code), debit, credit, memo: '', foreign }
  })
  return { taxpayer, date, description: 'Contoh', lines: await Promise.all(typed), ...more }
}

/** Saves such an entry as the signed-in user and returns its id. */
export async function enterForeign(...fields: Parameters<typeof foreignFields>) {
  const saved = await saveEntry(await foreignFields(...fields))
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

/** A second taxpayer of the same keeper and household, with open books in rupiah. The keeper is signed in. */
export async function openSecond(keeper: string, household: string, name = 'Warung Contoh') {
  const taxpayer = await addTaxpayerOf(keeper, household, name)
  await openBooks(taxpayer, 'IDR')
  return taxpayer
}

/**
 * Closes books into others without asking, on 31 December 2025 unless `more` says else. Each account goes to the one
 * with its code, and the result so far to 3000. `picks` changes that: a code of the old books to one of the new, or to
 * null for no pick.
 */
export async function carry(
  from: string,
  to: string,
  by: string,
  { picks = {}, ...more }: Partial<Closing> & { picks?: Record<string, string | null> } = {}
) {
  const codes = await db
    .selectFrom('books_accounts')
    .select(['id', 'code', 'taxpayer_id'])
    .where('taxpayer_id', 'in', [from, to])
    .execute()
  const idOf = (code: string | null) =>
    codes.find((account) => account.taxpayer_id === to && account.code === code)?.id ?? null
  const accounts = new Map<string, string>()
  for (const { id, code, taxpayer_id } of codes) {
    const pick = taxpayer_id === from ? idOf(code in picks ? picks[code] : code) : null
    if (pick) accounts.set(id, pick)
  }
  // The stand-in of the tests knows no keys; the real one fits as it is.
  const t = (await getTranslations('books')) as unknown as Closing['t']
  return db
    .transaction()
    .execute((trx) => carryOver(trx, { from, to, day: '2025-12-31', accounts, result: idOf('3000'), by, t, ...more }))
}

/** Opens a second taxpayer's books in the same household and closes the first into them. The keeper is signed in. */
export async function closeIntoOther(taxpayer: string, household: string, keeper: string) {
  const into = await openSecond(keeper, household)
  const answer = await carry(taxpayer, into, keeper)
  if (!answer.ok) throw new Error(answer.error)
  return into
}

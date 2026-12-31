import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { can, filterAllowed, type Resource } from '@/modules/access/check'
import { sql, type Transaction } from 'kysely'
import { cache } from 'react'
import 'server-only'
import type { AccountType, Flow } from './standard-chart'
import type { Period } from './today'

/** Whether a text from an address or a form can be an id at all. The database refuses to compare any other text. */
export const isId = (text: string) => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(text)

/** What a read needs of a connection: the pool, or the transaction of whoever holds a lock. */
export type Reader = Pick<Transaction<DB>, 'selectFrom'>

/** Every account of a taxpayer by code, for this part's own code only: it asks for no permission. */
export async function accountsOf(taxpayer: string, on: Reader = db) {
  if (!isId(taxpayer)) return []
  return on
    .selectFrom('books_accounts')
    .select(['id', 'taxpayer_id', 'code', 'name', 'is_cash', 'owner_user_id', 'private', 'archived_at', 'currency'])
    .select(['tax_line', 'tax_line_by', 'tax_line_at'])
    .select([sql<AccountType>`type`.as('type'), sql<Flow>`flow`.as('flow')])
    .where('taxpayer_id', '=', taxpayer)
    .orderBy(sql`code collate "C"`)
    .execute()
}

export type Account = Awaited<ReturnType<typeof accountsOf>>[number]

/** What the check is asked about an account. Only a cash account has an owner. */
export const resourceOf = ({ id, taxpayer_id, is_cash, owner_user_id, private: isPrivate }: Account): Resource => ({
  taxpayer: taxpayer_id,
  id,
  ...(is_cash && { owner: owner_user_id!, private: isPrivate }),
})

/** The accounts the signed-in user may see. React keeps the answer for one render. */
export const viewableAccounts = cache(async (taxpayer: string) =>
  filterAllowed('books.account.view', await accountsOf(taxpayer), resourceOf)
)

const OPENING = [
  'access.taxpayer.view',
  'books.ledger.open',
  'books.entry.view',
  'books.entry.create',
  'books.entry.edit',
  'books.entry.delete',
  'books.report.view',
  'books.account.create',
]

/** Whether the signed-in user may open `/books/[taxpayer]` at all. */
export const mayEnter = cache(async (taxpayer: string) => {
  if (!isId(taxpayer)) return false
  for (const action of OPENING) if (await can(action, { taxpayer })) return true
  return (await viewableAccounts(taxpayer)).length > 0
})

/** The entries of a taxpayer, `e`, each with its current version, `v`. */
export const currentEntries = (taxpayer: string, on: Reader = db) =>
  on
    .selectFrom('books_entries as e')
    .innerJoin('books_entry_versions as v', (join) =>
      join.onRef('v.entry_id', '=', 'e.id').onRef('v.version', '=', 'e.current_version')
    )
    .where('e.taxpayer_id', '=', taxpayer)

/** In a query on `currentEntries`: every account on the entry is among the ones given. */
export const isVisible = (accounts: Account[]) => sql<boolean>`not exists (
  select from books_lines where version_id = v.id and account_id <> all(${accounts.map(({ id }) => id)}::uuid[])
)`

/** How many entries that count, in a period, the signed-in user is not shown; none on an account they may not see. */
export async function hiddenCount(
  asked: Period & { taxpayer: string; account?: string; cashOnly?: boolean }
): Promise<number> {
  const { taxpayer, from, to, account, cashOnly } = asked
  if (!(await mayEnter(taxpayer))) return 0
  const viewable = await viewableAccounts(taxpayer)
  if (account !== undefined && !viewable.some(({ id }) => id === account)) return 0
  let hidden = currentEntries(taxpayer)
    .where('v.cancelled', '=', false)
    .where(sql<boolean>`not ${isVisible(viewable)}`)
  if (from) hidden = hidden.where('v.entry_date', '>=', sql<Date>`${from}::date`)
  if (to) hidden = hidden.where('v.entry_date', '<=', sql<Date>`${to}::date`)
  if (account)
    hidden = hidden.where(
      sql<boolean>`exists (select from books_lines where version_id = v.id and account_id = ${account})`
    )
  if (cashOnly)
    hidden = hidden.where(
      sql<boolean>`exists (
        select from books_lines join books_accounts on books_accounts.id = account_id where version_id = v.id and is_cash
      )`
    )
  const { count } = await hidden.select(sql<number>`count(*)::int`.as('count')).executeTakeFirstOrThrow()
  return count
}

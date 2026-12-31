// Only for tests, beside the ones of `access`, `books` and `assets`.
import { db } from '@/db/client'
import { setTaxLine } from '@/modules/books/accounts'
import { accountId } from '@/modules/books/test-support'

/** Stores the tax line of accounts by their code, without asking. */
export const choose = (taxpayer: string, user: string, lines: Record<string, string | null>) =>
  db.transaction().execute(async (trx) => {
    for (const [code, line] of Object.entries(lines)) await setTaxLine(await accountId(taxpayer, code), line, user, trx)
  })

/** Stores an account that is not cash, without asking. */
export const addAccountOf = (taxpayer_id: string, code: string, type: string, name = `Akun ${code}`) =>
  db.insertInto('books_accounts').values({ taxpayer_id, code, name, type, flow: 'operating' }).execute()

/** Archives an account by its code, without asking. */
export const archive = async (taxpayer: string, code: string) =>
  db
    .updateTable('books_accounts')
    .set({ archived_at: new Date() })
    .where('id', '=', await accountId(taxpayer, code))
    .execute()

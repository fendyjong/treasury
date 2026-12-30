'use server'

import { db } from '@/db/client'
import { can, requireUser } from '@/modules/access/check'
import { guarded } from '@/modules/access/guard'
import { setTaxLine } from '@/modules/books/accounts'
import { booksOf, lockBooks, refused, type Answer } from '@/modules/books/ledger'
import { resourceOf, viewableAccounts } from '@/modules/books/visible'
import { refresh } from 'next/cache'
import { maySeeTax } from './figures'
import { linesFor, linesOf } from './lines'

/** Stores the lines chosen for some accounts of one taxpayer, all of them or none. An empty line is none. */
export async function setTaxLines(_: Answer | null, form: FormData): Promise<Answer> {
  return guarded(async () => {
    const user = await requireUser()
    const taxpayer = String(form.get('taxpayer') ?? '')
    if (!(await maySeeTax(taxpayer))) return refused('denied')
    const books = await booksOf(taxpayer)
    const lines = books && linesOf(books.country)
    if (!lines || books.kind !== 'person') return refused('denied')
    if (!books.currency) return refused('notOpened')

    const accounts = new Map((await viewableAccounts(taxpayer)).map((account) => [account.id, account]))
    const ids = form.getAll('account').map(String)
    // They stand in the same order as their accounts.
    const typed = form.getAll('line').map(String)
    if (typed.length !== ids.length) return refused('denied')
    for (const [index, id] of ids.entries()) {
      const account = accounts.get(id)
      const choices = account ? linesFor(lines, account) : []
      // Only an account of the equity has no choice at all.
      if (!account || choices.length === 0) return refused('denied')
      if (typed[index] && !choices.some(({ key }) => key === typed[index])) return refused('denied')
      if (!(await can('books.account.edit', resourceOf(account)))) return refused('denied')
    }

    await db.transaction().execute(async (trx) => {
      await lockBooks(trx, taxpayer)
      for (const [index, id] of ids.entries()) await setTaxLine(id, typed[index] || null, user.id, trx)
    })
    refresh()
    return { ok: true }
  })
}

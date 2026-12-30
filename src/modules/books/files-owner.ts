import { db } from '@/db/client'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'
import { entryOf, maySeeEntry } from './entries'
import { isId } from './visible'

async function taxpayerOf(entry: string) {
  if (!isId(entry)) return null
  const found = await db.selectFrom('books_entries').select('taxpayer_id').where('id', '=', entry).executeTakeFirst()
  return found?.taxpayer_id ?? null
}

/** Whoever sees an entry sees its files, and whoever could change or cancel it adds and removes them. */
export const entryFiles: FileOwner = {
  async mayView(id) {
    const taxpayer = await taxpayerOf(id)
    return taxpayer !== null && maySeeEntry(taxpayer, id)
  },
  async mayChange(id) {
    const taxpayer = await taxpayerOf(id)
    const entry = taxpayer && (await entryOf(taxpayer, id))
    return !!entry && (entry.mayEdit || entry.mayCancel)
  },
}

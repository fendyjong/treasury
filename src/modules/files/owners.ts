import type { DB } from '@/db/types'
import { assetFiles } from '@/modules/assets/files-owner'
import { entryFiles } from '@/modules/books/files-owner'
import { householdDocuments, personalDocuments } from '@/modules/documents/files-owner'
import type { Transaction } from 'kysely'

export type FileOwner = {
  /** Whether the signed-in user may see the record. False for a record that does not exist. */
  mayView(recordId: string): Promise<boolean>
  /** Whether the signed-in user may change the record. False for a record that does not exist. */
  mayChange(recordId: string): Promise<boolean>
  /**
   * For a kind of record whose files stay as they are once it passes into other books or its books close: the taxpayer
   * whose books it is in, or null when they are closed. With a transaction it is read there, and neither can happen
   * before the transaction ends.
   */
  booksOf?(recordId: string, trx?: Transaction<DB>): Promise<string | null>
}

/**
 * Which part answers for which kind of record with files. A part adds one line: the first two words of the record's
 * actions, and an object from a file of its own that does not import `files.ts`, or the two would load each other. It
 * loads the record itself and asks the permission check.
 */
export const owners: Record<string, FileOwner> = {
  'assets.asset': assetFiles,
  'books.entry': entryFiles,
  'documents.personal': personalDocuments,
  'documents.household': householdDocuments,
}

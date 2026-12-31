// Only for tests, beside the ones of `access` and `books`.
import { db } from '@/db/client'
import { sql } from 'kysely'
import { addAsset, passAsset, readRecord } from './assets'

/** Stores an asset without asking and without an entry. */
export async function makeAsset(taxpayer: string, user: string, more: Record<string, unknown> = {}) {
  const read = readRecord({ name: 'Tanah Contoh', year: '2020', ...more })
  if (!read.ok) throw new Error(`invalid: ${read.field}`)
  return db.transaction().execute((trx) => addAsset(trx, taxpayer, user, read.record))
}

/** Passes an asset without asking and without an entry. */
export const pass = (asset: string, from: string, to: string, on: string, by: string) =>
  db.transaction().execute((trx) => passAsset(trx, asset, { from, to, on, by }))

/** Runs statements on the history as somebody could who has the database: the trigger is off meanwhile. */
export async function tamper(...statements: ReturnType<typeof sql>[]) {
  await sql`alter table asset_versions disable trigger asset_versions_kept`.execute(db)
  try {
    for (const statement of statements) await statement.execute(db)
  } finally {
    await sql`alter table asset_versions enable trigger asset_versions_kept`.execute(db)
  }
}

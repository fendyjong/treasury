import { Kysely, PostgresDialect } from 'kysely'
import { Pool } from 'pg'
import 'server-only'
import type { DB } from './types'

export const db = new Kysely<DB>({
  dialect: new PostgresDialect({
    // Called on the first query, so a build or a page that reads nothing needs no database.
    pool: async () => {
      const connectionString = process.env.DATABASE_URL
      if (!connectionString) throw new Error('DATABASE_URL is not set')
      return new Pool({ connectionString })
    },
  }),
})

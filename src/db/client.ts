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
      const pool = new Pool({ connectionString })
      // A database reset cuts idle connections. Unheard, that is an uncaught error, and its text can name address and port.
      pool.on('error', (error) => {
        console.error('an idle database connection was lost:', 'code' in error ? error.code : 'no code')
      })
      // The pool listens only while a connection is idle. One that is cut in use rejects its caller's query, which is enough.
      pool.on('connect', (client) => client.on('error', () => {}))
      return pool
    },
  }),
})

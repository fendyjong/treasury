import { sql } from 'kysely'
import { db } from './client'

/** Empties every table except the ones the migrations fill. Only for tests: call it in `beforeEach`. */
export async function resetDatabase() {
  const { rows } = await sql<{ database: string; name: string }>`
    select current_database() as database, tablename as name from pg_tables
    where schemaname = 'public' and tablename not in ('schema_migrations', 'access_actions')`.execute(db)
  if (!rows.every(({ database }) => database.startsWith('treasury_test_'))) {
    throw new Error('refusing to empty a database that the tests did not make')
  }
  await sql`truncate ${sql.join(rows.map(({ name }) => sql.table(name)))} restart identity`.execute(db)
}

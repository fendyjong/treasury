import { sql } from 'kysely'
import { afterEach, expect, test, vi } from 'vitest'
import { connect } from '../../scripts/migrate.mjs'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  vi.restoreAllMocks()
})

test('reads schema_migrations', async () => {
  const { db } = await import('./client')
  const rows = await db.selectFrom('schema_migrations').select('name').execute()
  expect(rows.every((row) => row.name.endsWith('.sql'))).toBe(true)
  await db.destroy()
})

test('logs an idle connection that is cut by its code alone, and connects again', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const { db } = await import('./client')
  const read = () => db.selectFrom('schema_migrations').select('name').execute()
  await read()

  const other = await connect(process.env.DATABASE_URL!)
  await other.query(
    'select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()'
  )
  await other.end()

  await vi.waitFor(() => expect(log.mock.calls).toEqual([['an idle database connection was lost:', '57P01']]), {
    timeout: 10_000,
  })
  await read()
  await db.destroy()
})

test('a connection that is cut inside a transaction rejects the transaction and raises nothing beside it', async () => {
  const uncaught = vi.fn()
  process.on('uncaughtException', uncaught)
  const { db } = await import('./client')
  const other = await connect(process.env.DATABASE_URL!)

  const cut = db.transaction().execute(async (trx) => {
    const { rows } = await sql<{ pid: number }>`select pg_backend_pid() as pid`.execute(trx)
    await other.query('select pg_terminate_backend($1)', [rows[0].pid])
    const found = () => other.query('select 1 from pg_stat_activity where pid = $1', [rows[0].pid])
    await vi.waitFor(async () => expect((await found()).rowCount).toBe(0), { timeout: 10_000 })
    // The server has let go; the news still has to reach this side.
    await new Promise((resolve) => setTimeout(resolve, 200))
    await sql`select 1`.execute(trx)
  })
  await expect(cut).rejects.toThrow()
  process.off('uncaughtException', uncaught)

  expect(uncaught).not.toHaveBeenCalled()
  expect((await sql`select 1 as one`.execute(db)).rows).toEqual([{ one: 1 }])
  await other.end()
  await db.destroy()
})

test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const { db } = await import('./client')
  await expect(db.selectFrom('schema_migrations').select('name').execute()).rejects.toThrow('DATABASE_URL is not set')
})

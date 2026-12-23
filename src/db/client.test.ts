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

  await vi.waitFor(() => expect(log.mock.calls).toEqual([['an idle database connection was lost:', '57P01']]))
  await read()
  await db.destroy()
})

test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const { db } = await import('./client')
  await expect(db.selectFrom('schema_migrations').select('name').execute()).rejects.toThrow('DATABASE_URL is not set')
})

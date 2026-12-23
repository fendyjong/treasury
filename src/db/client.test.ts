import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

test('reads schema_migrations', async () => {
  const { db } = await import('./client')
  const rows = await db.selectFrom('schema_migrations').select('name').execute()
  expect(rows.every((row) => row.name.endsWith('.sql'))).toBe(true)
  await db.destroy()
})

test('throws on first use, not on import, when DATABASE_URL is empty', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const { db } = await import('./client')
  await expect(db.selectFrom('schema_migrations').select('name').execute()).rejects.toThrow('DATABASE_URL is not set')
})

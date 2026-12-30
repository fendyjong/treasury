import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { connect } from './migrate.mjs'

let address: string
let folder: string
const addresses: string[] = []

// On a slow disk creating and dropping a database can outlast the limit of a hook.
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'treasury-migrations-'))
  address = await createDatabase('treasury_test')
  addresses.push(address)
}, 300_000)

// The databases are dropped at the end: on a slow disk a drop can outlast the limit of a hook.
afterEach(async () => {
  await rm(folder, { recursive: true })
})

afterAll(async () => {
  const errors: unknown[] = []
  for (const kept of addresses) {
    try {
      await dropDatabase(kept)
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length > 0) throw errors[0]

  const names = addresses.map((kept) => new URL(kept).pathname.slice(1))
  const client = await connect(process.env.DATABASE_URL!)
  try {
    const { rows } = await client.query('select datname from pg_database where datname = any($1)', [names])
    expect(rows).toEqual([])
  } finally {
    await client.end()
  }
}, 900_000)

const write = (name: string, sql: string) => writeFile(path.join(folder, name), sql)

function run(database = address) {
  const env = { ...process.env, DATABASE_URL: database, MIGRATIONS_DIR: folder }
  return spawnSync('node', ['scripts/migrate.mjs'], { encoding: 'utf8', env })
}

async function query(sql: string) {
  const client = await connect(address)
  try {
    return (await client.query(sql)).rows
  } finally {
    await client.end()
  }
}

const recorded = async () =>
  (await query('select name from schema_migrations order by name')).map((row: { name: string }) => row.name)

test('applies the files in name order, records them, and has nothing to do the second time', async () => {
  await write('20260102000000_books_second.sql', 'alter table sample add column note text')
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')

  const first = run()
  expect(first.stderr).toBe('')
  expect(first.status).toBe(0)
  expect(first.stdout).toBe('applied 20260101000000_platform_first.sql\napplied 20260102000000_books_second.sql\n')
  expect(await recorded()).toEqual(['20260101000000_platform_first.sql', '20260102000000_books_second.sql'])

  const second = run()
  expect(second.status).toBe(0)
  expect(second.stdout).toBe('no migration to apply\n')
})

test('rolls a failing file back, names it, and keeps the earlier ones', async () => {
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')
  await write('20260102000000_platform_broken.sql', 'create table half (id int); select * from missing')

  const { status, stderr } = run()
  expect(status).toBe(1)
  expect(stderr).toContain('20260102000000_platform_broken.sql')
  expect(stderr).toContain('relation "missing" does not exist')
  expect(await recorded()).toEqual(['20260101000000_platform_first.sql'])
  expect(await query(`select to_regclass('half') as found`)).toEqual([{ found: null }])
})

test('names the file during which the connection was lost', async () => {
  const name = '20260101000000_platform_cut.sql'
  await write(name, 'select pg_terminate_backend(pg_backend_pid())')

  const { status, stderr } = run()
  expect(status).toBe(1)
  expect(stderr).toMatch(new RegExp(`^migrate: ${name}: .*\\n$`))
})

test('a file and its record are one transaction', async () => {
  const name = '20260101000000_platform_twice.sql'
  await write(name, `create table half (id int); insert into schema_migrations (name) values ('${name}')`)

  expect(run().status).toBe(1)
  expect(await recorded()).toEqual([])
  expect(await query(`select to_regclass('half') as found`)).toEqual([{ found: null }])
})

test('ignores a recorded name that has no file, and applies a file that arrives late', async () => {
  await write('20260102000000_platform_gone.sql', 'select 1')
  expect(run().status).toBe(0)
  await rm(path.join(folder, '20260102000000_platform_gone.sql'))
  await write('20260101000000_platform_late.sql', 'select 1')

  const { status, stdout } = run()
  expect(status).toBe(0)
  expect(stdout).toBe('applied 20260101000000_platform_late.sql\n')
})

test('two runners at once apply each file once', async () => {
  await write('20260101000000_platform_slow.sql', 'select pg_sleep(1); create table sample (id int)')
  const { migrate } = await import('./migrate.mjs')

  await Promise.all([migrate(address, folder), migrate(address, folder)])
  expect(await recorded()).toEqual(['20260101000000_platform_slow.sql'])
})

test.each([
  ['an unknown part', '20260102000000_payroll_first.sql'],
  ['the part import, which is gone', '20260101000000_import_x.sql'],
  ['a malformed time', '20261302000000_platform_first.sql'],
  ['a day that does not exist', '20260230000000_platform_first.sql'],
  ['a short time', '202601020000_platform_first.sql'],
  ['a capital letter', '20260102000000_platform_First.sql'],
  ['another case of the extension', '20260102000000_platform_first.SQL'],
])('refuses %s before it applies anything', async (_, name) => {
  await write('20260101000000_platform_first.sql', 'create table sample (id int)')
  await write(name, 'select 1')

  const { status, stderr } = run()
  expect(status).toBe(1)
  expect(stderr).toContain(name)
  expect(stderr).toContain('<YYYYMMDDHHMMSS>_<part>_<what>.sql')
  expect(await query(`select to_regclass('sample') as found`)).toEqual([{ found: null }])
})

test('refuses a database whose name does not start with treasury', () => {
  const other = new URL(address)
  other.pathname = '/postgres'

  const { status, stderr } = run(other.href)
  expect(status).toBe(1)
  expect(stderr).toContain('refusing to migrate the database "postgres"')
})

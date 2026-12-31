import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { connect } from './migrate.mjs'

const named = (database: string) => {
  const url = new URL(process.env.DATABASE_URL!)
  url.pathname = `/${database}`
  return url.href
}

function reset(address: string) {
  return spawnSync('node', ['scripts/db-admin.mjs', 'reset'], {
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: address },
  })
}

// On a slow disk creating and dropping a database can outlast the limit of a test.
test('drops a database it created while a connection to it is open', async () => {
  const address = await createDatabase('treasury_check')
  const open = await connect(address)
  const cut = new Promise((resolve) => open.on('error', resolve))

  await dropDatabase(address)
  await cut
  await expect(connect(address)).rejects.toThrow('does not exist')
}, 300_000)

test.each(['treasury_dev', 'treasury', 'postgres', 'treasury_checks'])('refuses to drop %s', async (name) => {
  await expect(dropDatabase(named(name))).rejects.toThrow(`refusing to drop the database "${name}"`)
})

test.each(['treasury', 'treasury_test_a1', 'postgres'])('refuses to reset %s', (name) => {
  const { status, stderr } = reset(named(name))
  expect(status).toBe(1)
  expect(stderr).toContain(`refusing to reset the database "${name}"`)
})

test('says where it looked and how to start the database when no server answers', () => {
  // Port 1 is reserved and nothing listens on it.
  const { status, stderr } = reset('postgres://postgres@127.0.0.1:1/treasury_dev')
  expect(status).toBe(1)
  expect(stderr).toContain('127.0.0.1:1')
  expect(stderr).toContain('bash scripts/db-up.sh')
})

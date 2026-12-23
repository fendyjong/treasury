import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

let config: string

beforeEach(async () => {
  config = await mkdtemp(path.join(tmpdir(), 'treasury-settings-'))
  await mkdir(path.join(config, 'treasury'))
})

afterEach(() => rm(config, { recursive: true }))

const settings = (text: string) => writeFile(path.join(config, 'treasury/dev.env'), text)

function run(environment: Record<string, string> = {}) {
  return spawnSync('bash', ['scripts/with-env.sh', 'bash', '-c', 'echo "$DATABASE_URL|${DB_PORT:-}|${EXTRA:-}"'], {
    encoding: 'utf8',
    env: { NODE_ENV: 'test', PATH: process.env.PATH, XDG_CONFIG_HOME: config, ...environment },
  })
}

test('builds DATABASE_URL from the two settings', async () => {
  await settings('# a comment\nDB_PORT=1234\nPOSTGRES_PASSWORD=invented\nEXTRA=a b=c')
  expect(run().stdout).toBe('postgres://postgres:invented@127.0.0.1:1234/treasury_dev|1234|a b=c\n')
})

test('keeps a variable the environment already holds, and counts an empty one as unset', async () => {
  await settings('DB_PORT=1234\nPOSTGRES_PASSWORD=invented\nEXTRA=file\n')
  expect(run({ DB_PORT: '99', EXTRA: '', DATABASE_URL: '' }).stdout).toBe(
    'postgres://postgres:invented@127.0.0.1:99/treasury_dev|99|file\n'
  )
  expect(run({ DATABASE_URL: 'postgres://elsewhere/treasury_x' }).stdout).toBe(
    'postgres://elsewhere/treasury_x|1234|file\n'
  )
})

test('needs no settings file while DATABASE_URL is set', () => {
  expect(run({ DATABASE_URL: 'postgres://elsewhere/treasury_x' }).stdout).toBe('postgres://elsewhere/treasury_x||\n')
})

test.each([
  ['there is no settings file', undefined, 'DB_PORT POSTGRES_PASSWORD'],
  ['a setting is empty', 'DB_PORT=\nPOSTGRES_PASSWORD=invented\n', 'DB_PORT'],
  ['a setting is missing', 'DB_PORT=1234\n', 'POSTGRES_PASSWORD'],
])('exits 1 without running the command when %s', async (_, text, missing) => {
  if (text !== undefined) await settings(text)

  const { status, stdout, stderr } = run()
  expect(status).toBe(1)
  expect(stdout).toBe('')
  expect(stderr).toContain(`not set: ${missing}.`)
  expect(stderr).toContain('.env.example')
})

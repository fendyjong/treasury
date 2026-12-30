import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'

const NO_NETWORK = 'apart: this computer gives no network of its own; a change of its network can fail a browser test\n'

/** Where apart.mjs makes its folder. */
let folder: string
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'treasury-test-'))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** Runs a script of Node apart, with its arguments. It is ended after 20 seconds, and has no status then. */
function apart(script: string, args: string[] = [], env: Partial<NodeJS.ProcessEnv> = {}) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ['scripts/apart.mjs', process.execPath, '-e', script, ...args],
    { encoding: 'utf8', timeout: 20_000, env: { ...process.env, TMPDIR: folder, ...env } }
  )
  return { status, stdout, stderr }
}
/** Asked here too, so that a script that finds no network of its own where there is one does not pass. */
const GIVEN =
  spawnSync('unshare', ['--user', '--map-current-user', '--net', '--keep-caps', 'sh', '-c', 'ip link set lo up'])
    .status === 0
/** A computer that gives a network of its own says nothing. GitHub's gives none, and there one line says so. */
const isApart = (stderr: string) => {
  expect(stderr).toBe(GIVEN ? '' : NO_NETWORK)
  return GIVEN
}
const QUERY = `
  const client = new (require('pg').Client)({ connectionString: process.env.DATABASE_URL })
  const answer = client.connect().then(() => client.query('select 1 + 1 as two'))
`

test('a command reaches the database, and no link but its own', () => {
  const { status, stdout, stderr } = apart(`${QUERY}
    answer.then(({ rows }) => {
      const host = new URL(process.env.DATABASE_URL).searchParams.get('host')
      console.log(JSON.stringify({ rows, host, links: Object.keys(require('os').networkInterfaces()) }))
      return client.end()
    })`)
  expect(status).toBe(0)
  const { rows, host, links } = JSON.parse(stdout)
  expect(rows).toEqual([{ two: 2 }])
  if (!isApart(stderr)) return
  expect(links).toEqual(['lo'])
  expect(path.dirname(host)).toBe(folder)
  expect(readdirSync(folder)).toEqual([])
})

test('a command gets its arguments whole and gives its exit status back, or 1 when a signal ended it', () => {
  const args = ['a b', "it's $HOME", '']
  const { status, stdout, stderr } = apart(
    'console.log(JSON.stringify(process.argv.slice(1))); process.exitCode = 7',
    args
  )
  isApart(stderr)
  expect([status, JSON.parse(stdout)]).toEqual([7, args])
  expect(apart('process.kill(process.pid)').status).toBe(1)
})

test('a connection that outlives the command does not hold it', () => {
  const { status, stderr } = apart(
    `const child = require('child_process').spawn(process.execPath, ['-e', process.argv[1]], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    child.stdout.once('data', () => process.exit(0))`,
    [`${QUERY}; answer.then(() => console.log('connected')); setTimeout(process.exit, 30_000)`]
  )
  isApart(stderr)
  expect(status).toBe(0)
})

test('where the computer gives no network of its own the command runs all the same, and one line says so', () => {
  writeFileSync(path.join(folder, 'unshare'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
  const { status, stdout, stderr } = apart('console.log(process.env.DATABASE_URL)', [], {
    PATH: `${folder}:${process.env.PATH}`,
    DATABASE_URL: 'postgres://elsewhere/treasury_x',
  })
  expect({ status, stdout, stderr }).toEqual({
    status: 0,
    stdout: 'postgres://elsewhere/treasury_x\n',
    stderr: NO_NETWORK,
  })
})

test('without an address, or a place for its socket, nothing runs', () => {
  const none = apart('console.log("ran")', [], { DATABASE_URL: undefined })
  expect(none).toEqual({ status: 1, stdout: '', stderr: 'apart: DATABASE_URL is not set\n' })

  const long = mkdtempSync(path.join(folder, 'x'.repeat(100)))
  const { status, stdout, stderr } = apart('console.log("ran")', [], { TMPDIR: long })
  if (!GIVEN) return
  expect([status, stdout]).toEqual([1, ''])
  expect(stderr).toMatch(/^apart: .*\n$/)
  expect(readdirSync(long)).toEqual([])
})

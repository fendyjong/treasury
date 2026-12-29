// Builds the app and runs the browser tests against it, on a database, a folder for files and a port of their own.
// Run it as `npm run test:e2e`; arguments go to Playwright.
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { migrate } from './migrate.mjs'

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  server.close()
  await once(server, 'close')
  if (!address || typeof address === 'string') throw new Error('no free port')
  return String(address.port)
}

/** @param {NodeJS.ProcessEnv} env @param {string} command @param {string[]} args */
function run(env, command, ...args) {
  const { status } = spawnSync(command, args, { stdio: 'inherit', env })
  if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed`)
}

try {
  const address = await createDatabase('treasury_test')
  try {
    const files = await mkdtemp(path.join(tmpdir(), 'treasury-files-'))
    try {
      await migrate(address)
      const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
      run(env, 'npm', 'run', 'build')
      run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
    } finally {
      await rm(files, { recursive: true, force: true })
    }
  } finally {
    await dropDatabase(address)
  }
} catch (error) {
  console.error(`e2e: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}

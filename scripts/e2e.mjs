// Builds the app and runs the browser tests against it, on a database and a port of their own.
// Run it as `npm run test:e2e`; arguments go to Playwright.
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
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
    await migrate(address)
    const env = { ...process.env, DATABASE_URL: address }
    run(env, 'npm', 'run', 'build')
    run({ ...env, PORT: await freePort() }, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
  } finally {
    await dropDatabase(address)
  }
} catch (error) {
  console.error(`e2e: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}

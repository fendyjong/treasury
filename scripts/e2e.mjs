// Builds the app and runs the browser tests against it, on a database, a folder for files and a port of their own.
// Run it as `npm run test:e2e`; arguments go to Playwright.
import { spawn, spawnSync } from 'node:child_process'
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

/** Starts what plays OpenRouter, in a process of its own because `run` blocks this one, and waits until it listens. */
async function startOpenRouter() {
  const port = await freePort()
  const child = spawn(process.execPath, ['tests/e2e/openrouter-stand-in.mjs', port], {
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const ended = once(child, 'exit').then(() => {
    throw new Error('the stand-in for OpenRouter did not start')
  })
  await Promise.race([once(child.stdout, 'data'), ended])
  // It ends when it is killed, too.
  ended.catch(() => {})
  return { child, address: `http://127.0.0.1:${port}` }
}

try {
  const address = await createDatabase('treasury_test')
  try {
    const files = await mkdtemp(path.join(tmpdir(), 'treasury-files-'))
    try {
      await migrate(address)
      const env = { ...process.env, DATABASE_URL: address, FILES_DIR: files }
      run(env, 'npm', 'run', 'build')
      const openRouter = await startOpenRouter()
      try {
        const settings = { ...env, OPENROUTER_URL: openRouter.address, PORT: await freePort() }
        run(settings, 'npx', '--no-install', 'playwright', 'test', ...process.argv.slice(2))
      } finally {
        openRouter.child.kill()
      }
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

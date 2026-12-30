// Writes src/db/types.ts from a throwaway database that holds exactly this checkout's migrations.
// Run it as `npm run db:types`.
import { spawnSync } from 'node:child_process'
import { createDatabase, dropDatabase } from './db-admin.mjs'
import { migrate } from './migrate.mjs'

const FILE = 'src/db/types.ts'

/** @param {string} address @param {string[]} command */
function run(address, ...command) {
  const env = { ...process.env, DATABASE_URL: address }
  const { status } = spawnSync('npx', ['--no-install', ...command], { stdio: 'inherit', env })
  if (status !== 0) throw new Error(`${command[0]} failed`)
}

try {
  const address = await createDatabase('treasury_check')
  try {
    await migrate(address)
    run(address, 'kysely-codegen', '--dialect', 'postgres', '--out-file', FILE)
    run(address, 'prettier', '--write', FILE)
  } finally {
    await dropDatabase(address)
  }
} catch (error) {
  console.error(`db-types: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}

// Creates and drops databases on the server DATABASE_URL names. As a command it knows only `reset`.
import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { connect, migrate } from './migrate.mjs'

const DEVELOPMENT = 'treasury_dev'

/** The address of another database on the same server. @param {string} database */
function addressOf(database) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
  const url = new URL(process.env.DATABASE_URL)
  url.pathname = `/${database}`
  return url.href
}

/** @param {string} address */
function databaseOf(address) {
  return new pg.Client({ connectionString: address }).database ?? ''
}

/** @param {string[]} statements */
async function onServer(...statements) {
  const client = await connect(addressOf('postgres'))
  try {
    for (const statement of statements) await client.query(statement)
  } finally {
    await client.end()
  }
}

/** Creates `<prefix>_<random>` and returns its address. @param {'treasury_check' | 'treasury_test'} prefix */
export async function createDatabase(prefix) {
  const name = `${prefix}_${randomBytes(6).toString('hex')}`
  await onServer(`create database ${pg.escapeIdentifier(name)}`)
  return addressOf(name)
}

/** Drops a database `createDatabase` made, and cuts what is still connected to it. @param {string} address */
export async function dropDatabase(address) {
  const name = databaseOf(address)
  if (!/^treasury_(check|test)_/.test(name)) {
    throw new Error(`refusing to drop the database "${name}": it is not one the checks or the tests made`)
  }
  await onServer(`drop database ${pg.escapeIdentifier(name)} with (force)`)
}

async function reset() {
  const address = process.env.DATABASE_URL
  if (!address) throw new Error('DATABASE_URL is not set')
  const name = databaseOf(address)
  if (name !== DEVELOPMENT) {
    throw new Error(`refusing to reset the database "${name}": only "${DEVELOPMENT}" may be reset`)
  }
  await onServer(`drop database if exists ${DEVELOPMENT} with (force)`, `create database ${DEVELOPMENT}`)
  await migrate(address)
}

if (import.meta.main) {
  try {
    if (process.argv[2] !== 'reset') throw new Error('usage: node scripts/db-admin.mjs reset')
    await reset()
  } catch (error) {
    console.error(`db-admin: ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  }
}

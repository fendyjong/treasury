// Applies the migrations a database does not have yet. Run it as `npm run db:migrate`.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import pg from 'pg'

const PARTS = ['platform', 'access', 'books', 'import', 'files', 'assets', 'documents', 'tax', 'assistant']
const NAME = new RegExp(`^(\\d{4})(\\d\\d)(\\d\\d)(\\d\\d)(\\d\\d)(\\d\\d)_(?:${PARTS.join('|')})_[a-z0-9_]+\\.sql$`)
const RULE = `<YYYYMMDDHHMMSS>_<part>_<what>.sql: a real UTC time, a part out of ${PARTS.join(', ')}, and a-z, 0-9 and _`

// Any fixed number will do; it only has to be the same in every runner.
const LOCK = 7328783

/** @param {string} name */
function keepsRule(name) {
  const match = NAME.exec(name)
  if (!match) return false
  const [year, month, day, hour, minute, second] = match.slice(1)
  const time = `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`
  const date = new Date(time)
  return !Number.isNaN(date.getTime()) && date.toISOString() === time
}

/**
 * Opens a connection. Says where it tried and what to do when no server answers.
 * @param {string} address
 */
export async function connect(address) {
  const client = new pg.Client({ connectionString: address })
  // Without a listener a lost connection ends the process at once; with one, the query fails and its caller reports it.
  client.on('error', () => {})
  try {
    await client.connect()
  } catch (error) {
    if (error instanceof pg.DatabaseError) throw error
    throw new Error(
      `no database server answers at ${client.host}:${client.port}; \`bash scripts/db-up.sh\` starts the development one`,
      { cause: error }
    )
  }
  return client
}

/**
 * @param {string} address
 * @param {string} [folder]
 */
export async function migrate(address, folder = process.env.MIGRATIONS_DIR || 'db/migrations') {
  const { database } = new pg.Client({ connectionString: address })
  if (!database?.startsWith('treasury')) {
    throw new Error(`refusing to migrate the database "${database}": its name does not start with "treasury"`)
  }

  const names = (await readdir(folder)).filter((name) => /\.sql$/i.test(name)).sort()
  const broken = names.filter((name) => !keepsRule(name))
  if (broken.length > 0) {
    throw new Error(`${broken.join(', ')}: a migration's name must be ${RULE}`)
  }

  const client = await connect(address)
  try {
    // Held until the connection closes, so a second runner waits here.
    await client.query('select pg_advisory_lock($1)', [LOCK])
    await client.query(
      'create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())'
    )
    const { rows } = await client.query('select name from schema_migrations')
    const applied = new Set(rows.map((row) => row.name))
    const pending = names.filter((name) => !applied.has(name))

    for (const name of pending) {
      const sql = await readFile(path.join(folder, name), 'utf8')
      try {
        await client.query('begin')
        await client.query(sql)
        await client.query('insert into schema_migrations (name) values ($1)', [name])
        await client.query('commit')
      } catch (error) {
        // A lost connection cannot roll back either, and must not hide which file failed.
        await client.query('rollback').catch(() => {})
        throw new Error(`${name}: ${error instanceof Error ? error.message : error}`, { cause: error })
      }
      console.log(`applied ${name}`)
    }
    if (pending.length === 0) console.log('no migration to apply')
  } finally {
    await client.end()
  }
}

if (import.meta.main) {
  try {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
    await migrate(process.env.DATABASE_URL)
  } catch (error) {
    console.error(`migrate: ${error instanceof Error ? error.message : error}`)
    process.exitCode = 1
  }
}

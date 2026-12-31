// The command on the server. It has three commands, each written to the audit log: `init` creates the first household and
// its first user, who is a server admin; `reset` resets the sign-in of a user at once, on the authority of whoever runs the
// server, for the urgent case; `server-admin` sets the mark of a server admin, or takes it.
// Run it as `npm run admin -- <command>`.
import { parseArgs } from 'node:util'
import type pg from 'pg'
import { countries } from '../src/modules/access/countries.ts'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from '../src/modules/access/setup-code.ts'
import { cleanName, cleanUsername } from '../src/modules/access/username.ts'
import { connect } from './migrate.mjs'

const USAGE = `usage:
  npm run admin -- init --household <name> --country <${countries.join('|')}> --username <name> --display-name <name>
  npm run admin -- reset --username <name>
  npm run admin -- server-admin --username <name> [--off]`

type Options = { household?: string; country?: string; username?: string; 'display-name'?: string; off?: boolean }

function printCode(username: string, code: string) {
  console.log(`The setup code of ${username}, shown only now and valid for 7 days: ${code}`)
  console.log('It is used on the page /sign-in/setup.')
}

async function init(client: pg.Client, options: Options) {
  const { household, country, username, 'display-name': displayName } = options
  if (!household || !country || !username || !displayName) throw new Error(`an option is missing or empty\n${USAGE}`)
  if (!countries.includes(country)) throw new Error(`the country must be one of ${countries.join(', ')}`)
  const user = cleanUsername(username)
  if (!user) throw new Error('a user name has 3 to 32 of the characters a-z, 0-9, ".", "_" and "-"')
  const names = [cleanName(household), cleanName(displayName)]
  if (names.includes(null)) throw new Error('a name has 1 to 100 characters')

  const code = newSetupCode()
  // Two runs at once: the second waits here, and then finds the user of the first.
  await client.query('lock table users in exclusive mode')
  const { rowCount } = await client.query('select from users limit 1')
  if (rowCount) throw new Error('there is a user already: init works only while there is none')
  await client.query(
    `with household as (
       insert into households (name, country) values ($1, $2) returning id
     ), first_user as (
       insert into users (username, display_name, household_id, role, server_admin, setup_code_hash,
         setup_code_expires_at)
       select $3, $4, id, 'admin', true, $5, $6 from household returning id, household_id
     )
     insert into access_events (kind, subject_user_id, detail)
     select 'admin_init', id, jsonb_build_object('household', household_id) from first_user`,
    [names[0], country, user, names[1], hashSetupCode(code), setupCodeExpiry()]
  )
  return () => printCode(user, code)
}

async function reset(client: pg.Client, { username }: Options) {
  if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
  const name = cleanUsername(username)
  const { rows } = await client.query('select id, switched_off_at from users where username = $1 for update', [name])
  const [user] = rows
  if (!user) throw new Error('there is no such user')
  if (user.switched_off_at) throw new Error('the user is switched off')
  const code = newSetupCode()
  await client.query(
    `update users set password_hash = null, totp_secret = null, totp_last_step = null,
       setup_code_hash = $2, setup_code_expires_at = $3
     where id = $1`,
    [user.id, hashSetupCode(code), setupCodeExpiry()]
  )
  await client.query('delete from sessions where user_id = $1', [user.id])
  await client.query('delete from sign_in_attempts where user_id = $1', [user.id])
  // None that waits can be used as well. The requests are held before the resets, as an answer in the app does it.
  await client.query(
    `update access_requests set closed_at = now(), outcome = 'lapsed'
     where kind = 'sign_in_reset' and subject_user_id = $1 and closed_at is null`,
    [user.id]
  )
  await client.query(
    `update access_resets set ended_at = now()
     where ended_at is null and request_id in (select id from access_requests where subject_user_id = $1)`,
    [user.id]
  )
  await client.query(`insert into access_events (kind, subject_user_id) values ('admin_reset', $1)`, [user.id])
  return () => printCode(name!, code)
}

async function serverAdmin(client: pg.Client, { username, off = false }: Options) {
  if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
  const name = cleanUsername(username)
  const { rows } = await client.query('select id, switched_off_at from users where username = $1 for update', [name])
  const [user] = rows
  if (!user) throw new Error('there is no such user')
  if (user.switched_off_at && !off) throw new Error('the user is switched off')
  await client.query('update users set server_admin = $2 where id = $1', [user.id, !off])
  await client.query(
    `insert into access_events (kind, subject_user_id, detail)
     values ('server_admin_set', $1, jsonb_build_object('on', $2::boolean))`,
    [user.id, !off]
  )
  return () => console.log(off ? `${name} is no longer a server admin.` : `${name} is a server admin now.`)
}

async function run() {
  const text = { type: 'string' } as const
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { household: text, country: text, username: text, 'display-name': text, off: { type: 'boolean' } },
  })
  const command = positionals.length === 1 && { init, reset, 'server-admin': serverAdmin }[positionals[0]]
  if (!command) throw new Error(USAGE)
  if (values.off && command !== serverAdmin) throw new Error(`--off belongs to server-admin\n${USAGE}`)
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')

  const client = await connect(process.env.DATABASE_URL)
  try {
    await client.query('begin')
    const print = await command(client, values)
    await client.query('commit')
    print()
  } finally {
    // Without the commit, closing the connection undoes everything.
    await client.end()
  }
}

try {
  await run()
} catch (error) {
  console.error(`admin: ${error instanceof Error ? error.message : error}`)
  process.exitCode = 1
}

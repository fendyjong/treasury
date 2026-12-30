// The administrator's command. It does two things only, both written to the audit log: it creates the first household and
// its first user, and it resets a sign-in when no user is left who could approve that reset, or when a request for it was
// not approved within 14 days of being asked and the user did not stop it, and then for 30 days. Run it as
// `npm run admin -- <command>`.
import { parseArgs } from 'node:util'
import type pg from 'pg'
import { countries } from '../src/modules/access/countries.ts'
import { hashSetupCode, newSetupCode, setupCodeExpiry } from '../src/modules/access/setup-code.ts'
import { cleanName, cleanUsername } from '../src/modules/access/username.ts'
import { connect } from './migrate.mjs'

const USAGE = `usage:
  npm run admin -- init --household <name> --country <${countries.join('|')}> --username <name> --display-name <name>
  npm run admin -- reset --username <name>`

type Options = { household?: string; country?: string; username?: string; 'display-name'?: string }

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
       insert into users (username, display_name, household_id, role, setup_code_hash, setup_code_expires_at)
       select $3, $4, id, 'admin', $5, $6 from household returning id, household_id
     )
     insert into access_events (kind, subject_user_id, detail)
     select 'admin_init', id, jsonb_build_object('household', household_id) from first_user`,
    [names[0], country, user, names[1], hashSetupCode(code), setupCodeExpiry()]
  )
  return () => printCode(user, code)
}

/**
 * Whether a reset of the user was asked 14 to 44 days ago, not approved and not stopped. A request that is still open and
 * has no approval by somebody who can still approve counts as not approved: the app closes it when a page is next opened.
 */
async function hasUnapprovedReset(client: pg.Client, user: string) {
  const { rowCount } = await client.query(
    `select from access_requests request
     join access_resets reset on reset.request_id = request.id
     where request.kind = 'sign_in_reset' and request.subject_user_id = $1 and reset.ended_at is null
       and request.created_at between now() - interval '44 days' and now() - interval '14 days'
       and (request.outcome in ('refused', 'lapsed') or request.closed_at is null and not exists (
         select from access_request_people people
         join users on users.id = people.user_id
         where people.request_id = request.id and people.answer = 'approve'
           and users.switched_off_at is null and users.password_hash is not null
       ))`,
    [user]
  )
  return Boolean(rowCount)
}

async function reset(client: pg.Client, { username }: Options) {
  if (!username) throw new Error(`an option is missing or empty\n${USAGE}`)
  const name = cleanUsername(username)
  const { rows } = await client.query('select id, switched_off_at from users where username = $1 for update', [name])
  const [user] = rows
  if (!user) throw new Error('there is no such user')
  if (user.switched_off_at) throw new Error('the user is switched off')
  const approvers = await client.query('select access_approvers($1)', [user.id])
  if (approvers.rowCount && !(await hasUnapprovedReset(client, user.id))) {
    throw new Error(
      `${approvers.rowCount} other user(s) could approve this reset, so it is not the administrator's. It becomes so when ` +
        'a request for it was not approved within 14 days of being asked and the user did not stop it, and then for 30 days'
    )
  }

  const code = newSetupCode()
  await client.query(
    `update users set password_hash = null, totp_secret = null, totp_last_step = null,
       setup_code_hash = $2, setup_code_expires_at = $3
     where id = $1`,
    [user.id, hashSetupCode(code), setupCodeExpiry()]
  )
  await client.query('delete from sessions where user_id = $1', [user.id])
  await client.query('delete from sign_in_attempts where user_id = $1', [user.id])
  await client.query(`insert into access_events (kind, subject_user_id) values ('admin_reset', $1)`, [user.id])
  return () => printCode(name!, code)
}

async function run() {
  const text = { type: 'string' } as const
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { household: text, country: text, username: text, 'display-name': text },
  })
  const command = positionals.length === 1 && { init, reset }[positionals[0]]
  if (!command) throw new Error(USAGE)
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

import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { sql, type Transaction } from 'kysely'
import 'server-only'
import { requireUser, type User } from './check'
import { keeps } from './decide'
import { writeEvent } from './events'
import { isLive, itsActions } from './grant-sql'
import { cleanUsername } from './username'

/**
 * One record that access is given to. The part that owns the record builds it from its own table; nothing in it comes
 * from a browser. `kind` is the first two words of the record's actions, for example `books.account`.
 *
 * It does not say whose it is, so nothing here can check that the two belong together: whoever calls `mayGive`,
 * `giveAccess` or `grantsOf` with a record passes the taxpayer or the household stored on that record's row, never one from
 * a form or an address.
 */
export type RecordRef = { kind: string; id: string; label: string; owner?: string; private?: boolean }

/** The id of a taxpayer; or a household, of which access is given to one record at a time and never to the whole. */
export type Giving = string | { household: string }

export type GrantRow = {
  id: string
  holder: { username: string; displayName: string }
  giver: { username: string; displayName: string }
  /** `household` is its name. Null when the grant is for a record of a household. */
  taxpayer: { id: string; name: string; household: string } | null
  /** Null when the grant is for a taxpayer. */
  household: { id: string; name: string } | null
  /** Null when the grant is for everything under the taxpayer. */
  record: { kind: string; id: string; label: string } | null
  actions: string[]
  /** YYYY-MM-DD */
  endsOn: string | null
  givenAt: Date
}

/** `error` is a key of the screen text `access`. */
export type Result = { ok: true } | { ok: false; error: string }

const refused = (error: string): Result => ({ ok: false, error })

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

/** Whose record or taxpayer a grant is for, as an event names it. */
const sideOf = (grant: { taxpayer_id: string | null; household_id: string | null }) =>
  grant.taxpayer_id !== null ? { taxpayer: grant.taxpayer_id } : { household: grant.household_id }

/** Read as text: `pg` would make a date a time in the server's zone. */
const endsOnText = sql<string | null>`access_grants.ends_on::text`

/**
 * Whether the signed-in user gives and takes back access: for a record of a household each of its users, for a private
 * record its owner, and else the taxpayer's keeper.
 */
export async function mayGive(of: Giving, record?: RecordRef): Promise<boolean> {
  const user = await requireUser()
  if (typeof of !== 'string') return record !== undefined && of.household.toLowerCase() === user.householdId
  if (record?.private && record.owner) return record.owner === user.id
  return UUID.test(of) && keeps(user.id, of.toLowerCase())
}

/** The actions that can be given: for a taxpayer, or for one record that exists. */
export async function offeredActions(record?: RecordRef): Promise<string[]> {
  await requireUser()
  const rows = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
  const offered = record
    ? rows.filter(({ name }) => name.startsWith(`${record.kind}.`) && !name.endsWith('.create'))
    : rows.filter(({ scope }) => scope === 'taxpayer')
  return offered.map(({ name }) => name).sort()
}

/** Whether the text is a day, YYYY-MM-DD, that has not passed in UTC. */
function isDayToCome(text: string) {
  const day = new Date(`${text}T00:00:00Z`)
  // JavaScript moves a day like 2026-02-30 into the next month.
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) return false
  return text >= new Date().toISOString().slice(0, 10)
}

export async function giveAccess(input: {
  toUsername: string
  taxpayer: Giving
  record?: RecordRef
  actions: string[]
  /** A day, YYYY-MM-DD. Empty means no end. */
  endsOn?: string
}): Promise<Result> {
  const { taxpayer: of, record } = input
  const giver = await requireUser()
  if (!(await mayGive(of, record))) return refused('denied')

  const username = cleanUsername(input.toUsername)
  const holder =
    username &&
    (await db
      .selectFrom('users')
      .select(['id', 'household_id'])
      .where('username', '=', username)
      .where('switched_off_at', 'is', null)
      .executeTakeFirst())
  if (!holder) return refused('grants.userNotFound')
  if (holder.id === giver.id) return refused('grants.self')
  if (typeof of !== 'string' && holder.household_id === giver.householdId) return refused('grants.hasAlready')

  const actions = [...new Set(input.actions)]
  if (actions.length === 0) return refused('grants.noActions')
  const offered = await offeredActions(record)
  if (!actions.every((action) => offered.includes(action))) return refused('denied')
  const ends_on = input.endsOn || null
  if (ends_on && !isDayToCome(ends_on)) return refused('grants.endInPast')

  const wanted = {
    to_user_id: holder.id,
    taxpayer_id: typeof of === 'string' ? of : null,
    household_id: typeof of === 'string' ? null : of.household,
    record_kind: record?.kind ?? null,
    record_id: record?.id ?? null,
    given_by: giver.id,
    ends_on,
  }
  await db.transaction().execute(async (trx) => {
    const alike = await trx
      .selectFrom('access_grants')
      .select(itsActions.as('actions'))
      .where('to_user_id', '=', wanted.to_user_id)
      .where('taxpayer_id', 'is not distinct from', wanted.taxpayer_id)
      .where('household_id', 'is not distinct from', wanted.household_id)
      .where('record_kind', 'is not distinct from', wanted.record_kind)
      .where('record_id', 'is not distinct from', wanted.record_id)
      .where('given_by', '=', wanted.given_by)
      .where(endsOnText, 'is not distinct from', wanted.ends_on)
      .where(isLive)
      .execute()
    // A second equal grant would stay in force when the first is taken back.
    const asked = [...actions].sort().join()
    if (alike.some((grant) => [...grant.actions].sort().join() === asked)) return
    const grant = await trx
      .insertInto('access_grants')
      .values({ ...wanted, record_label: record?.label })
      .returning(['id', 'taxpayer_id', 'household_id', 'record_kind', 'record_id'])
      .executeTakeFirstOrThrow()
    await trx
      .insertInto('access_grant_actions')
      .values(actions.map((action) => ({ grant_id: grant.id, action })))
      .execute()
    const { id, record_kind, record_id } = grant
    await writeEvent(trx, {
      kind: 'grant_given',
      actor: giver.id,
      subject: holder.id,
      detail: { grant: id, ...sideOf(grant), record_kind, record_id, actions, ends_on },
    })
  })
  return { ok: true }
}

/** Takes a grant back. For a grant on one record, the part that owns the record passes it. */
export async function takeBack(grantId: string, record?: RecordRef): Promise<Result> {
  const user = await requireUser()
  if (!UUID.test(grantId)) return refused('denied')
  const grant = await db
    .selectFrom('access_grants')
    .select(['id', 'to_user_id', 'taxpayer_id', 'household_id', 'record_kind', 'record_id'])
    .select([itsActions.as('actions'), endsOnText.as('ends_on')])
    .where('id', '=', grantId)
    .executeTakeFirst()
  if (!grant) return refused('denied')
  if (grant.record_kind !== (record?.kind ?? null) || grant.record_id !== (record?.id ?? null)) return refused('denied')
  if (!(await mayGive(grant.taxpayer_id ?? { household: grant.household_id! }, record))) return refused('denied')

  await db.transaction().execute(async (trx) => {
    const taken = await trx
      .updateTable('access_grants')
      .set({ taken_back_at: sql`now()` })
      .where('id', '=', grant.id)
      .where('taken_back_at', 'is', null)
      .returning('id')
      .executeTakeFirst()
    if (!taken) return
    const { id, to_user_id: subject, record_kind, record_id, actions, ends_on } = grant
    await writeEvent(trx, {
      kind: 'grant_taken_back',
      actor: user.id,
      subject,
      detail: { grant: id, ...sideOf(grant), record_kind, record_id, actions, ends_on },
    })
  })
  return { ok: true }
}

/** The live grants, newest first, narrowed by the caller. */
const liveGrants = () =>
  db
    .selectFrom('access_grants')
    .innerJoin('users as holder', 'holder.id', 'access_grants.to_user_id')
    .innerJoin('users as giver', 'giver.id', 'access_grants.given_by')
    .leftJoin('taxpayers', 'taxpayers.id', 'access_grants.taxpayer_id')
    .innerJoin('households', (join) =>
      join.on('households.id', '=', (eb) => eb.fn.coalesce('taxpayers.household_id', 'access_grants.household_id'))
    )
    .select(['access_grants.id', 'record_kind', 'record_id', 'record_label', 'access_grants.created_at'])
    .select(['holder.username as holder_username', 'holder.display_name as holder_name'])
    .select(['giver.username as giver_username', 'giver.display_name as giver_name'])
    .select(['taxpayers.id as taxpayer_id', 'taxpayers.name as taxpayer_name'])
    .select(['households.id as household_id', 'households.name as household_name'])
    .select([itsActions.as('actions'), endsOnText.as('ends_on')])
    .where(isLive)
    .orderBy('access_grants.created_at', 'desc')

const toRow = (row: Awaited<ReturnType<ReturnType<typeof liveGrants>['execute']>>[number]): GrantRow => ({
  id: row.id,
  holder: { username: row.holder_username, displayName: row.holder_name },
  giver: { username: row.giver_username, displayName: row.giver_name },
  ...(row.taxpayer_id !== null
    ? { taxpayer: { id: row.taxpayer_id, name: row.taxpayer_name!, household: row.household_name }, household: null }
    : { taxpayer: null, household: { id: row.household_id, name: row.household_name } }),
  // The table keeps the three together.
  record: row.record_id ? { kind: row.record_kind!, id: row.record_id, label: row.record_label! } : null,
  actions: row.actions,
  endsOn: row.ends_on,
  givenAt: row.created_at,
})

/** The live grants on the whole taxpayer, or on the one record; none for a user who may not give access there. */
export async function grantsOf(of: Giving, record?: RecordRef): Promise<GrantRow[]> {
  if (!(await mayGive(of, record))) return []
  const grants =
    typeof of === 'string'
      ? liveGrants().where('access_grants.taxpayer_id', '=', of)
      : liveGrants().where('access_grants.household_id', '=', of.household)
  const narrowed = record
    ? grants.where('record_kind', '=', record.kind).where('record_id', '=', record.id)
    : grants.where('record_id', 'is', null)
  return (await narrowed.execute()).map(toRow)
}

/** The signed-in user's own live grants. */
export async function grantsToMe(): Promise<GrantRow[]> {
  const { id } = await requireUser()
  return (await liveGrants().where('to_user_id', '=', id).execute()).map(toRow)
}

/**
 * Deletes every grant on a record that is being deleted. The part that owns the record has authorised that, and calls
 * this in the same transaction. It uses no other connection, because the caller may hold a lock.
 */
export async function removeRecordGrants(kind: string, id: string, user: User, trx: Transaction<DB>): Promise<void> {
  const removed = await trx
    .deleteFrom('access_grants')
    .where('record_kind', '=', kind)
    .where('record_id', '=', id)
    .returning('id')
    .execute()
  if (removed.length === 0) return
  await writeEvent(trx, {
    kind: 'grants_removed',
    actor: user.id,
    detail: { record_kind: kind, record_id: id, count: removed.length },
  })
}

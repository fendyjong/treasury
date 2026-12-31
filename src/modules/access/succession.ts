import { sql } from 'kysely'
import 'server-only'
import { AccessDenied, requireUser } from './check'
import { clearSetupCodes, endResetsOf } from './credentials'
import { approversOf, householdOf, otherUser } from './request-kinds'
import {
  allOrNothing,
  CannotCarryOut,
  isAble,
  isId,
  makeWay,
  propose,
  Refusal,
  tryDelete,
  writePeopleEvent,
  type Proposed,
  type Request,
  type RequestDetail,
  type Trx,
} from './requests'
import { adminAfter } from './roles'

/** Names who takes over when the signed-in user is switched off. */
export async function nameSuccessor(typed: string) {
  const { id: user } = await requireUser()
  await allOrNothing('naming a successor', async (trx) => {
    const { id: successor, able } = await otherUser(trx, typed, user)
    if (!able) throw new Refusal('users.notFound')
    await trx.updateTable('users').set({ successor_user_id: successor }).where('id', '=', user).execute()
    await writePeopleEvent(trx, { kind: 'successor_named', actor: user, subject: user, detail: { successor } })
  })
}

/** The step of `user_off`: deletes the user when nothing refers to them, and otherwise switches them off and passes on. */
export async function switchOff({ subject_user_id }: Request, trx: Trx, actor: string | null) {
  const user = await trx
    .selectFrom('users')
    .select(['id', 'household_id as household', 'role', 'successor_user_id'])
    .where('id', '=', subject_user_id)
    .where('switched_off_at', 'is', null)
    .forUpdate()
    .executeTakeFirst()
  if (!user) throw new CannotCarryOut('the user is gone or switched off already')

  const { id: subject, household } = user
  const heir = await heirOf(trx, subject, user.successor_user_id)
  await adminAfter(trx, user, heir, actor)
  // Or switching off and on again would keep the user from stopping one that waits.
  await endResetsOf(trx, subject, 'lapsed', actor)
  await clearSetupCodes(trx, household)
  if (await tryDelete(trx, 'users', subject)) {
    await writePeopleEvent(trx, { kind: 'user_deleted', actor, subject, detail: { household } })
    return
  }
  await trx
    .updateTable('users')
    .set({ switched_off_at: sql`now()` })
    .where('id', '=', subject)
    .execute()
  await trx.deleteFrom('sessions').where('user_id', '=', subject).execute()
  await writePeopleEvent(trx, { kind: 'user_switched_off', actor, subject, detail: { household } })

  if (heir) await passOn(trx, subject, heir, actor)
}

/** The first able user along the chain of successors. Each is locked before the look, so the heir stays able. */
async function heirOf(trx: Trx, user: string, successor: string | null) {
  const seen = new Set([user])
  let next = successor
  while (next && !seen.has(next)) {
    seen.add(next)
    const one = await trx
      .selectFrom('users')
      .select(['id', 'successor_user_id', isAble.as('able')])
      .where('id', '=', next)
      .forNoKeyUpdate()
      .executeTakeFirstOrThrow()
    if (one.able) return one.id
    next = one.successor_user_id
  }
  return null
}

/** Gives the heir every taxpayer the user kept, and every record of any part with an `owner_user_id`. */
async function passOn(trx: Trx, from: string, heir: string, actor: string | null) {
  const taken = (detail: { taxpayer: string } | { table: string; record: string }) =>
    writePeopleEvent(trx, { kind: 'taken_over', actor, subject: heir, detail: { from, ...detail } })

  const kept = await trx
    .updateTable('taxpayers')
    .set({ keeper_user_id: heir, is_self: false })
    .where('keeper_user_id', '=', from)
    .returning('id')
    .execute()
  for (const { id } of kept) await taken({ taxpayer: id })

  const { rows: tables } = await sql<{ name: string }>`
    select distinct pg_class.relname as name
    from pg_constraint
    join pg_class on pg_class.oid = conrelid and relnamespace = 'public'::regnamespace
    join pg_attribute on attrelid = conrelid and attnum = any (conkey)
    where contype = 'f' and confrelid = 'public.users'::regclass and attname = 'owner_user_id'
    order by name`.execute(trx)
  for (const { name: table } of tables) {
    const { rows } = await sql<{ id: string }>`
      update ${sql.table(`public.${table}`)} set owner_user_id = ${heir} where owner_user_id = ${from} returning id
    `.execute(trx)
    for (const { id } of rows) await taken({ table, record: id })
  }
}

type HandOver = { taxpayer: string; from: string; to: string; own: boolean }

/**
 * Why the taxpayer cannot be handed over, or null. It locks both rows, so the keeper and whether the new keeper is able
 * hold until the commit. A record of their own that the new keeper adds meanwhile is not held off.
 */
async function whyNot(trx: Trx, { taxpayer, from, to, own }: HandOver) {
  const record = await trx
    .selectFrom('taxpayers')
    .select('kind')
    .where('id', '=', taxpayer)
    .where('keeper_user_id', '=', from)
    .forUpdate()
    .executeTakeFirst()
  if (!record || (own && record.kind !== 'person')) return 'denied'
  const keeper = await trx
    .selectFrom('users')
    .select(isAble.as('able'))
    .where('id', '=', to)
    .forNoKeyUpdate()
    .executeTakeFirst()
  if (!keeper?.able) return 'users.notFound'
  if (!own) return null
  const theirs = await trx
    .selectFrom('taxpayers')
    .select('id')
    .where('keeper_user_id', '=', to)
    .where('is_self', '=', true)
    .executeTakeFirst()
  return theirs ? 'handOver.hasOwn' : null
}

async function give(trx: Trx, { taxpayer, from, to, own }: HandOver, actor: string | null) {
  await trx
    .updateTable('taxpayers')
    .set({ keeper_user_id: to, is_self: own })
    // A person's own record lives where they do.
    .$if(own, (update) =>
      update.set((eb) => ({
        household_id: eb.selectFrom('users').select('household_id').where('users.id', '=', to).$asScalar().$notNull(),
      }))
    )
    .where('id', '=', taxpayer)
    .execute()
  await writePeopleEvent(trx, { kind: 'taxpayer_handed_over', actor, subject: to, detail: { taxpayer, from } })
}

/**
 * Hands a taxpayer to another keeper: at once within the household or when nobody at all can approve, and otherwise by
 * a request. `own`: it is their own.
 */
export async function handOver(id: string, typed: string, own: boolean): Promise<Proposed> {
  const { id: from } = await requireUser()
  if (!isId(id)) throw new AccessDenied('no id of a taxpayer')
  const taxpayer = id.toLowerCase()

  return allOrNothing('handing a taxpayer over', async (trx) => {
    if (!(await makeWay('taxpayer_hand_over', taxpayer, from, trx))) throw new Refusal('users.alreadyOpen')
    // Locked before anything is read of them: until the commit the keeper neither moves nor is switched off.
    const keeper = await trx
      .selectFrom('users')
      .select(['household_id as household', isAble.as('able')])
      .where('id', '=', from)
      .forNoKeyUpdate()
      .executeTakeFirst()
    // Before the name is looked up: whoever is not the keeper learns nothing about user names.
    const kept = await trx
      .selectFrom('taxpayers')
      .select('id')
      .where('id', '=', taxpayer)
      .where('keeper_user_id', '=', from)
      .executeTakeFirst()
    if (!keeper?.able || !kept) throw new AccessDenied('not the keeper, or no longer able')

    const { id: to, person, username } = await otherUser(trx, typed, from)
    const change = { taxpayer, from, to, own }
    const reason = await whyNot(trx, change)
    if (reason === 'denied') throw new AccessDenied('not the keeper, or a business as an own record')
    if (reason) throw new Refusal(reason)
    // Read now that the new keeper's row is locked: a move in between would let the books leave without approval.
    const there = await householdOf(trx, to)
    const asked = there.id === keeper.household ? [] : (await approversOf(trx, from)).filter((user) => user !== to)
    if (asked.length === 0) {
      await give(trx, change, from)
      return { ok: true, done: true }
    }

    const detail = { person, username, household: there.name, taxpayer, own }
    const about = { subject: to, household: there.id, detail, once: taxpayer }
    return propose({ kind: 'taxpayer_hand_over', proposer: from, ...about, asked }, trx)
  })
}

export async function carryOutHandOver(request: Request, trx: Trx, actor: string | null) {
  const { taxpayer, own } = request.detail as RequestDetail
  const change = {
    taxpayer: taxpayer!,
    from: request.proposer_user_id!,
    to: request.subject_user_id!,
    own: own === true,
  }
  const reason = await whyNot(trx, change)
  if (reason) throw new CannotCarryOut(reason)
  await give(trx, change, actor)
}

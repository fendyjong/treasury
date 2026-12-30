import { db } from '@/db/client'
import { authorize, can, type User } from '@/modules/access/check'
import { writeEvent } from '@/modules/access/events'
import { seal, unseal } from '@/modules/access/secret-box'
import { today } from '@/modules/books/today'
import { sql } from 'kysely'
import 'server-only'
import { modelsFor } from './models'

type KeySet = { end: string; by: string; at: Date }
type Settings = { model: string | null } & ({ state: 'noKey' } | ({ state: 'unreadable' | 'set' } & KeySet))

/** Null when it was sealed with another SECRET_KEY. */
export function opened(sealed: Buffer) {
  try {
    return unseal(sealed).toString()
  } catch {
    return null
  }
}

/** The settings of a household whose settings the signed-in user may see. Throws `AccessDenied` for any other. */
export async function settingsOf(household: string): Promise<Settings> {
  await authorize('assistant.settings.view', { household })
  const row = await db
    .selectFrom('assistant_settings')
    .leftJoin('users', 'users.id', 'key_set_by')
    .select(['key_sealed', 'key_end', 'key_set_at', 'model', 'display_name'])
    .where('assistant_settings.household_id', '=', household)
    .executeTakeFirst()
  if (!row?.key_sealed) return { state: 'noKey', model: row?.model ?? null }

  // The table keeps the four columns of the key together.
  const about = { model: row.model, end: row.key_end!, by: row.display_name!, at: row.key_set_at! }
  return { state: opened(row.key_sealed) === null ? 'unreadable' : 'set', ...about }
}

/** The key as it is stored, sealed, and the model. Throws `AccessDenied` as `settingsOf` does. */
async function storedOf(household: string) {
  await authorize('assistant.settings.view', { household })
  return db
    .selectFrom('assistant_settings')
    .select(['key_sealed', 'model'])
    .where('household_id', '=', household)
    .executeTakeFirst()
}

/**
 * Whether a question can be asked: the key and the model, or what is missing. `key` is the opened key: it never goes into
 * a component, a log, an error or an event. Only an action may wait for this, never a page or a component.
 */
export async function ready(household: string) {
  const row = await storedOf(household)
  if (!row?.key_sealed) return 'noKey'
  const key = opened(row.key_sealed)
  if (key === null) return 'unreadable'
  return row.model === null ? 'noModel' : { key, model: row.model }
}

/** The models to pick from; null without a key that can be opened, or when the list cannot be fetched. */
export async function householdModels(household: string) {
  const row = await storedOf(household)
  const key = row?.key_sealed ? opened(row.key_sealed) : null
  return key === null ? null : modelsFor(key)
}

/**
 * What is missing before a question can be asked, for a page; null when nothing is. The opened key is in no promise here:
 * in development React sends the browser what a server component waited for.
 */
export async function lacking(household: string) {
  const row = await storedOf(household)
  if (!row?.key_sealed) return 'noKey'
  if (opened(row.key_sealed) === null) return 'key.unreadable'
  return row.model === null ? 'model.pick' : null
}

/** Whether the signed-in user can ask a question now. A page that links to the form asks this first. */
export async function canAsk({ householdId: household }: User) {
  // `lacking` throws for a user who may not see the settings.
  for (const action of ['assistant.chat.use', 'assistant.settings.view'])
    if (!(await can(action, { household }))) return false
  return (await lacking(household)) === null
}

// The next three change the user's own household. The action that calls them has asked whether the user may.

export async function storeKey({ id: actor, householdId: household_id }: User, key: string) {
  const values = {
    key_sealed: seal(Buffer.from(key)),
    key_end: key.slice(-4),
    key_set_by: actor,
    key_set_at: sql<Date>`now()`,
  }
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('assistant_settings')
      .values({ household_id, ...values })
      .onConflict((conflict) => conflict.column('household_id').doUpdateSet(values))
      .execute()
    await writeEvent(trx, { kind: 'assistant_key_set', actor, detail: { household: household_id } })
  })
}

export async function dropKey({ id: actor, householdId: household }: User) {
  await db.transaction().execute(async (trx) => {
    const dropped = await trx
      .updateTable('assistant_settings')
      .set({ key_sealed: null, key_end: null, key_set_by: null, key_set_at: null })
      .where('household_id', '=', household)
      .where('key_sealed', 'is not', null)
      .returning('household_id')
      .executeTakeFirst()
    if (dropped) await writeEvent(trx, { kind: 'assistant_key_removed', actor, detail: { household } })
  })
}

export async function storeModel({ id: actor, householdId: household_id }: User, model: string) {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('assistant_settings')
      .values({ household_id, model })
      .onConflict((conflict) => conflict.column('household_id').doUpdateSet({ model }))
      .execute()
    await writeEvent(trx, { kind: 'assistant_model_set', actor, detail: { household: household_id, model } })
  })
}

/** The month of a day and the eleven before it, `YYYY-MM`, oldest first. */
function yearUpTo(day: string) {
  const [year, month] = day.split('-').map(Number)
  return Array.from({ length: 12 }, (_, index) =>
    new Date(Date.UTC(year, month - 12 + index, 1)).toISOString().slice(0, 7)
  )
}

/**
 * What each user of a household spent in the twelve months up to now, in dollars; null when nobody did. The months are
 * those of the zone. A month of a user without a request is absent.
 */
export async function spentIn(household: string, zone: string, now = new Date()) {
  await authorize('assistant.settings.view', { household })
  const months = yearUpTo(today(zone, now))
  // `cube` adds the sums: without a user those of a month, without a month those of a user, without both that of all.
  const { rows } = await sql<{ user: string | null; name: string | null; month: string | null; cost: string }>`
    select user_id as user, display_name as name, month, sum(cost) as cost
    from (
      select user_id, display_name, cost, to_char(at at time zone ${zone}, 'YYYY-MM') as month
      from assistant_usage join users on users.id = user_id
      where assistant_usage.household_id = ${household}
        and at >= ${`${months[0]}-01`}::timestamp at time zone ${zone}
    ) as used
    group by cube ((user_id, display_name), month)
    order by display_name, user_id`.execute(db)

  const lines = [...Map.groupBy(rows, ({ user }) => user)].map(([user, own]) => ({
    user,
    name: own[0].name,
    amounts: months.map((month) => own.find((row) => row.month === month)?.cost),
    total: own.find((row) => row.month === null)!.cost,
  }))
  const total = lines.find(({ user }) => user === null)
  // Without a row the sum of all is missing, or it is there and empty.
  if (!total?.total) return null
  return { months, users: lines.filter(({ user }) => user !== null), total }
}

import { db } from '@/db/client'
import type { DB } from '@/db/types'
import { sql, type Kysely } from 'kysely'
import { revalidatePath } from 'next/cache'
import { DatabaseError } from 'pg'
import 'server-only'
import { AccessDenied, authorize, can, filterAllowed, requireUser } from './check'
import { writeEvent } from './events'
import { mayGive } from './grants'
import { guarded } from './guard'
import { isAble } from './requests'
import type { Role } from './roles'
import { cleanName } from './username'

/** The users of the signed-in user's own household who are switched on; none when they may not see them. */
export async function ownHouseholdUsers() {
  const { householdId } = await requireUser()
  if (!(await can('access.user.view', { household: householdId }))) return []
  return db
    .selectFrom('users')
    .select(['id', 'username', 'display_name as name', sql<Role>`role`.as('role')])
    .where('household_id', '=', householdId)
    .where('switched_off_at', 'is', null)
    .orderBy('display_name')
    .execute()
}

/** The name of a taxpayer; null when the signed-in user may not see it. */
export async function taxpayerName(taxpayer: string) {
  if (!(await can('access.taxpayer.view', { taxpayer }))) return null
  const { name } = await db.selectFrom('taxpayers').select('name').where('id', '=', taxpayer).executeTakeFirstOrThrow()
  return name
}

/** What the household page shows of the signed-in user's own household; null when they may not see it. */
export async function ownHousehold() {
  const user = await requireUser()
  const household = { household: user.householdId }
  if (!(await can('access.household.view', household))) return null

  const { name, country } = await db
    .selectFrom('households')
    .select(['name', 'country'])
    .where('id', '=', user.householdId)
    .executeTakeFirstOrThrow()
  const users = await ownHouseholdUsers()
  const taxpayers = await db
    .selectFrom('taxpayers')
    .select(['id', 'name', 'kind'])
    .where('household_id', '=', user.householdId)
    .orderBy('name')
    .execute()
  const self = await db
    .selectFrom('taxpayers')
    .select('id')
    .where('keeper_user_id', '=', user.id)
    .where('is_self', '=', true)
    .executeTakeFirst()

  const seen = await filterAllowed('access.taxpayer.view', taxpayers, ({ id }) => ({ taxpayer: id }))
  return {
    name,
    country,
    users,
    taxpayers: await Promise.all(
      seen.map(async (taxpayer) => ({
        ...taxpayer,
        mayEdit: await can('access.taxpayer.edit', { taxpayer: taxpayer.id }),
        mayGive: await mayGive(taxpayer.id),
      }))
    ),
    hasSelf: self !== undefined,
    mayAddAny: await can('access.taxpayer.create', household),
  }
}

export type TaxpayerAnswer = { ok: true } | { ok: false; error: 'denied' | 'nameLength' } | null

export async function addTaxpayer(_: TaxpayerAnswer, form: FormData): Promise<TaxpayerAnswer> {
  'use server'
  return guarded(async () => {
    const { id: keeper_user_id, householdId: household_id } = await requireUser()
    const mayAddAny = await can('access.taxpayer.create', { household: household_id })
    const kind = form.get('kind')
    const is_self = kind === 'person' && form.has('isSelf')
    // Everybody may add the one record that is themselves; the database refuses a second one.
    if (!mayAddAny && !is_self) throw new AccessDenied('only an admin adds the record of somebody else')
    if (kind !== 'person' && kind !== 'business') throw new AccessDenied('an unknown kind of taxpayer')
    const name = cleanName(String(form.get('name') ?? ''))
    if (!name) return { ok: false, error: 'nameLength' }

    try {
      await db.transaction().execute(async (trx) => {
        const { id } = await trx
          .insertInto('taxpayers')
          .values({ household_id, keeper_user_id, kind, name, is_self })
          .returning('id')
          .executeTakeFirstOrThrow()
        await writeEvent(trx, { kind: 'taxpayer_created', actor: keeper_user_id, detail: { taxpayer: id } })
      })
    } catch (error) {
      if (error instanceof DatabaseError && error.constraint === 'taxpayers_one_self_per_keeper') {
        throw new AccessDenied('the user keeps a record of their own person already')
      }
      throw error
    }
    revalidatePath('/households')
    return { ok: true }
  })
}

export async function renameTaxpayer(_: TaxpayerAnswer, form: FormData): Promise<TaxpayerAnswer> {
  'use server'
  return guarded(async () => {
    const { id: actor } = await requireUser()
    const taxpayer = String(form.get('taxpayer') ?? '')
    await authorize('access.taxpayer.edit', { taxpayer })
    const name = cleanName(String(form.get('name') ?? ''))
    if (!name) return { ok: false, error: 'nameLength' }

    await db.transaction().execute(async (trx) => {
      const { id } = await trx
        .updateTable('taxpayers')
        .set({ name })
        .where('id', '=', taxpayer)
        .returning('id')
        .executeTakeFirstOrThrow()
      await writeEvent(trx, { kind: 'taxpayer_renamed', actor, detail: { taxpayer: id } })
    })
    revalidatePath('/households')
    return { ok: true }
  })
}

export type Person = { id: string; name: string }
/** Whose agreement combining two sets of books needs. A keeper is null when switched off. */
export type Deciders = { closing: Person | null; staying: Person | null; admins: Person[] }

/**
 * The keepers of two taxpayers of one household and its admins who can sign in; null when it is not one household. A
 * keeper without a password at the moment, because their sign-in was reset, is named too. It asks for no permission and
 * reads through the connection it is given: the caller compares the signed-in user with the answer.
 */
export async function decidersOf(
  on: Pick<Kysely<DB>, 'selectFrom'>,
  from: string,
  to: string
): Promise<Deciders | null> {
  const kept = await on
    .selectFrom('taxpayers')
    .innerJoin('users', 'users.id', 'keeper_user_id')
    .select(['taxpayers.id as taxpayer', 'taxpayers.household_id as household'])
    .select(['users.id', 'display_name as name', 'switched_off_at'])
    .where('taxpayers.id', 'in', [from, to])
    .execute()
  const [closing, staying] = [from, to].map((id) => kept.find(({ taxpayer }) => taxpayer === id))
  if (!closing || !staying || closing.household !== staying.household) return null
  const admins = await on
    .selectFrom('users')
    .select(['id', 'display_name as name'])
    .where('household_id', '=', closing.household)
    .where('role', '=', 'admin')
    .where(isAble)
    .orderBy('display_name')
    .orderBy('id')
    .execute()
  const keeperOf = ({ id, name, switched_off_at }: typeof closing) => (switched_off_at ? null : { id, name })
  return { closing: keeperOf(closing), staying: keeperOf(staying), admins }
}

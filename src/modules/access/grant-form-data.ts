import { db } from '@/db/client'
import { getTranslations } from 'next-intl/server'
import 'server-only'
import { actionTextKey } from './action-text'
import { requireUser } from './check'
import { offeredActions, type RecordRef } from './grants'
import { ownHouseholdUsers } from './households'

/**
 * What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. For a
 * record of a household it suggests nobody: its own users need no access, and those of other households are never listed.
 */
export async function grantFormData(record?: RecordRef) {
  const { id: self } = await requireUser()
  const ofHousehold =
    record &&
    (await db
      .selectFrom('access_actions')
      .select('name')
      .where('name', 'like', `${record.kind}.%`)
      .where('scope', '=', 'household')
      .executeTakeFirst())
  const users = ofHousehold
    ? []
    : (await ownHouseholdUsers())
        .filter(({ id }) => id !== self)
        .map(({ username, name }) => ({ username, displayName: name }))

  // `<part>.<second>.<verb>`: the part's own screen text names the kind and the action.
  const t = await getTranslations()
  const kinds = Map.groupBy(await offeredActions(record), (name) => name.slice(0, name.lastIndexOf('.')))
  const groups = [...kinds].map(([kind, names]) => ({
    heading: t(actionTextKey(`${kind}.title`)),
    boxes: names.map((name) => ({ name, label: t(actionTextKey(name)) })),
  }))
  return { users, groups }
}

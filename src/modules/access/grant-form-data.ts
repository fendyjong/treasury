import { getTranslations } from 'next-intl/server'
import 'server-only'
import { actionTextKey } from './action-text'
import { requireUser } from './check'
import { offeredActions, type Giving, type RecordRef } from './grants'
import { ownHouseholdUsers } from './households'

/**
 * What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. For a
 * record of a household it suggests those who only read there: the others may do everything with it already, and the users
 * of other households are never listed.
 */
export async function grantFormData(of: Giving, record?: RecordRef) {
  const { id: self } = await requireUser()
  const users = (await ownHouseholdUsers())
    .filter(({ id, role }) => id !== self && (typeof of === 'string' || role === 'reader'))
    .map(({ username, name }) => ({ username, displayName: name }))

  // `<part>.<second>.<verb>`: the part's own screen text names the kind and the action.
  const t = await getTranslations()
  const kinds = Map.groupBy(await offeredActions(of, record), (name) => name.slice(0, name.lastIndexOf('.')))
  const groups = [...kinds].map(([kind, names]) => ({
    heading: t(actionTextKey(`${kind}.title`)),
    boxes: names.map((name) => ({ name, label: t(actionTextKey(name)) })),
  }))
  return { users, groups }
}

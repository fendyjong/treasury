import { getTranslations } from 'next-intl/server'
import 'server-only'
import { actionTextKey } from './action-text'
import { requireUser } from './check'
import { offeredActions, type RecordRef } from './grants'
import { ownHouseholdUsers } from './households'

/** What the grant form offers the signed-in user: the others of their household, and the boxes by kind of record. */
export async function grantFormData(record?: RecordRef) {
  const { id: self } = await requireUser()
  const users = (await ownHouseholdUsers())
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

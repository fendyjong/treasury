import { db } from '@/db/client'
import { can } from '@/modules/access/check'
import type { FileOwner } from '@/modules/files/owners'
import 'server-only'

/** Whether the signed-in user may do that to the document; false for one that is not of this kind, and for none. */
async function may(kind: 'personal' | 'household', verb: 'view' | 'edit', id: string) {
  const document = await db
    .selectFrom('documents')
    .select(['taxpayer_id', 'household_id'])
    .where('id', '=', id)
    .executeTakeFirst()
  if (kind === 'personal') {
    const taxpayer = document?.taxpayer_id
    return !!taxpayer && can(`documents.personal.${verb}`, { taxpayer, id })
  }
  const household = document?.household_id
  return !!household && can(`documents.household.${verb}`, { household, id })
}

export const personalDocuments: FileOwner = {
  mayView: (id) => may('personal', 'view', id),
  mayChange: (id) => may('personal', 'edit', id),
}

export const householdDocuments: FileOwner = {
  mayView: (id) => may('household', 'view', id),
  mayChange: (id) => may('household', 'edit', id),
}

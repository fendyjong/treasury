import { db } from '@/db/client'
import { locales } from '@/i18n/locales'
import { loadMessages } from '@/i18n/messages'
import { expect, test } from 'vitest'
import { actionTextKey } from './action-text'

test('every action that can be given has its title and its label in every language', async () => {
  const actions = await db.selectFrom('access_actions').select(['name', 'scope']).execute()
  // Of a household only a record that is there can be given; those of the part `access` are about the household itself.
  const names = actions
    .filter(({ name, scope }) => scope === 'taxpayer' || !(name.startsWith('access.') || name.endsWith('.create')))
    .map(({ name }) => name)
  expect(names).toEqual(expect.arrayContaining(['access.taxpayer.view', 'documents.household.view']))

  const missing = []
  for (const locale of locales) {
    const messages: unknown = await loadMessages(locale)
    const textOf = (key: string) =>
      key.split('.').reduce((inner, part) => (inner as Record<string, unknown> | undefined)?.[part], messages)
    const keys = new Set(names.flatMap((name) => [name, name.replace(/\w+$/, 'title')]).map(actionTextKey))
    for (const key of keys) if (typeof textOf(key) !== 'string') missing.push(`${locale}: ${key}`)
  }
  expect(missing).toEqual([])
})

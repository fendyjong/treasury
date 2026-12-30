import { db } from '@/db/client'
import { locales } from '@/i18n/locales'
import { loadMessages } from '@/i18n/messages'
import { expect, test } from 'vitest'
import { actionTextKey } from './action-text'

test('every action that can be given has its title and its label in every language', async () => {
  const actions = await db.selectFrom('access_actions').select('name').where('scope', '=', 'taxpayer').execute()
  const names = actions.map(({ name }) => name)
  expect(names).toContain('access.taxpayer.view')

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

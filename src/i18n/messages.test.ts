import { expect, test } from 'vitest'
import { locales } from './locales'
import { loadMessages } from './messages'

/** `common`, `common.nav`, `common.nav.home`, … */
function keysOf(value: unknown, prefix: string): string[] {
  if (typeof value !== 'object' || value === null) return []
  return Object.entries(value).flatMap(([key, inner]) => {
    const name = prefix ? `${prefix}.${key}` : key
    return [name, ...keysOf(inner, name)]
  })
}

function missingKeys(messages: Record<string, unknown>) {
  const keys = Object.entries(messages).map(([locale, content]) => [locale, new Set(keysOf(content, ''))] as const)
  const all = new Set(keys.flatMap(([, own]) => [...own]))
  return keys.flatMap(([locale, own]) => [...all].filter((key) => !own.has(key)).map((key) => `${locale}: ${key}`))
}

test('names a key and a namespace that one language lacks', () => {
  const id = { common: { nav: { home: 'a', books: 'b' } }, tax: {} }
  const en = { common: { nav: { home: 'a' } } }
  expect(missingKeys({ id, en })).toEqual(['en: common.nav.books', 'en: tax'])
})

test('the languages hold the same namespaces with the same keys', async () => {
  const messages = await Promise.all(locales.map(async (locale) => [locale, await loadMessages(locale)] as const))
  expect(missingKeys(Object.fromEntries(messages))).toEqual([])
})

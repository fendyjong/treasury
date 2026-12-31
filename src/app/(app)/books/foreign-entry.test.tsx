import { loadMessages } from '@/i18n/messages'
import { addGrant, signInAs } from '@/modules/access/test-support'
import { cancelEntry, saveEntry } from '@/modules/books/entries'
import { addForeignCash, buy, enterForeign, foreignFields, openBooksOfKeeper, out } from '@/modules/books/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import EntryPage from './[taxpayer]/entries/[entry]/page'
import NewEntryPage from './[taxpayer]/entries/new/page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ keeper, other, taxpayer } = await openBooksOfKeeper())
})

afterEach(() => {
  vi.unstubAllEnvs()
})

/** The page as text: some of its components are async, which `renderToStaticMarkup` cannot wait for. */
async function render(page: Promise<ReactNode>) {
  const content = await page
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '').replaceAll('\u00a0', ' ')
}
const newEntry = () => render(NewEntryPage({ params: Promise.resolve({ taxpayer }) }))
const entryPage = (entry: string) => render(EntryPage({ params: Promise.resolve({ taxpayer, entry }) }))
const textOf = (html: string) =>
  html
    .split(/<[^>]*>/)
    .join(' ')
    .replace(/\s+/g, ' ')

test('the page of an entry shows the foreign amount, and of a purchase its rate and day, in every version', async () => {
  await addForeignCash(taxpayer, keeper)
  const bought = await enterForeign(taxpayer, '2026-01-05', [
    buy('1010', '100', '14000.5', '2026-01-02'),
    ['1000', -1400050],
  ])
  await cancelEntry(taxpayer, bought, 1)
  const html = await entryPage(bought)
  // The current version, and both in the history.
  expect(textOf(html).match(/1010 Kas USD \$100\.00 · Rate 14000\.5 · Bought on 2026-01-02/g)).toHaveLength(3)
  expect(html).toContain('value="2026-01-02"')

  const again = await enterForeign(taxpayer, '2026-02-05', [buy('1010', '100', '14000'), ['1000', -1400000]])
  const sold = await enterForeign(taxpayer, '2026-03-05', [out('1010', '40', '560000'), ['5000', 560000]])
  expect(textOf(await entryPage(sold))).toContain('1010 Kas USD $40.00 ')
  expect(textOf(await entryPage(sold))).not.toContain('$40.00 · Rate')
  // Bought on the day of the entry: the field is empty, so that it follows a change of the date.
  const sent = (await entryPage(again)).match(/name="foreign" value="([^"]*)"/)![1].replaceAll('&quot;', '"')
  expect(JSON.parse(sent)).toEqual({ what: 'bought', amount: '100.00', rate: '14000', day: '' })
})

test('the form of a new entry offers the account to whoever may see it', async () => {
  await addForeignCash(taxpayer, keeper)
  expect(await newEntry()).toContain('>1010 Kas USD</option>')
  await addGrant({ to_user_id: other, given_by: keeper, taxpayer_id: taxpayer }, [
    'books.entry.create',
    'books.account.post',
  ])
  await signInAs(other)
  const html = await newEntry()
  expect(html).toContain('>1000 Cash</option>')
  expect(html).not.toContain('>1010 ')
})

test('an entry whose rate has three decimals is opened and saved unchanged', async () => {
  await addForeignCash(taxpayer, keeper)
  const lines = [buy('1010', '100', '1.0850'), ['1000', -108.5]] as Parameters<typeof foreignFields>[2]
  const entry = await enterForeign(taxpayer, '2026-01-05', lines)
  const sent = (await entryPage(entry)).match(/name="foreign" value="([^"]*)"/)![1].replaceAll('&quot;', '"')
  expect(JSON.parse(sent)).toMatchObject({ rate: '1.0850' })
  const fields = await foreignFields(taxpayer, '2026-01-05', lines, { entry, version: 1 })
  const save = (foreign: Record<string, unknown>, version: number) =>
    saveEntry({ ...fields, version, lines: [{ ...fields.lines[0], foreign }, fields.lines[1]] })
  expect(await save(JSON.parse(sent), 1)).toMatchObject({ ok: true })
  expect(await save({ ...JSON.parse(sent), rate: '1.085' }, 2)).toEqual({ ok: false, error: 'entry.foreignInvalid' })
})

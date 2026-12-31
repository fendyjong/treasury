import { db } from '@/db/client'
import { resetDatabase } from '@/db/test-reset'
import { loadMessages } from '@/i18n/messages'
import { seal } from '@/modules/access/secret-box'
import { addHousehold, addUser, newBrowser, signInAs } from '@/modules/access/test-support'
import { append } from '@/modules/assistant/conversations'
import { modelsFor, type Model } from '@/modules/assistant/models'
import { fileInfo } from '@/modules/files/files'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes } from 'node:crypto'
import { renderToReadableStream } from 'react-dom/server'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import AssistantPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
vi.mock('@/modules/assistant/models', () => ({ modelsFor: vi.fn() }))
vi.mock('@/modules/files/files', () => ({ fileInfo: vi.fn() }))

const KEY = 'kunci contoh milik Budi'
const NO_KEY = 'This household has no assistant yet.'
const UNREADABLE = 'The stored key can no longer be read.'
const LOADING = 'Loading the list of models…'
const PICK = 'Pick a model to use the assistant.'
const LIST_FAILED = 'The list of models could not be fetched from OpenRouter.'
const jambu: Model = {
  id: 'contoh/jambu',
  name: 'Jambu',
  tags: ['satu'],
  prompt: '0.0000015',
  completion: '0.00001',
  reads: { image: false, file: false },
}

let household: string
let budi: string

beforeEach(async () => {
  await resetDatabase()
  newBrowser()
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  // Already 2027 in Jakarta, and still 2026 in UTC.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T18:00:00Z') })
  household = await addHousehold()
  budi = await addUser(household, { display_name: 'Budi Contoh' })
  vi.mocked(modelsFor).mockReset().mockResolvedValue([jambu])
  vi.mocked(fileInfo).mockReset().mockResolvedValue(null)
  await signInAs(budi)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

const page = async (address: Record<string, string | string[]> = {}) => (
  <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
    {await AssistantPage({ searchParams: Promise.resolve(address) })}
  </NextIntlClientProvider>
)

async function render(address?: Record<string, string | string[]>) {
  const { prelude } = await prerenderToNodeStream(await page(address))
  let html = ''
  for await (const chunk of prelude) html += chunk
  expect(html).not.toContain(KEY)
  const [stored] = await db.selectFrom('assistant_settings').select('key_sealed').execute()
  for (const encoding of ['hex', 'base64', 'latin1'] as const)
    if (stored) expect(html).not.toContain(stored.key_sealed!.toString(encoding))
  return html.replaceAll('<!-- -->', '')
}

const store = (model: string | null = null) =>
  db
    .insertInto('assistant_settings')
    .values({
      household_id: household,
      key_sealed: seal(Buffer.from(KEY)),
      key_end: 'Budi',
      key_set_by: budi,
      // The day after, where the household is.
      key_set_at: new Date('2026-12-30T20:00:00Z'),
      model,
    })
    .execute()
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)]
    .map(([, inside]) => [...inside.matchAll(/(?:^|>)([^<]+)/g)].map(([, text]) => text).join(''))
    .filter(Boolean)

test('without a key there is the form for one, and nothing about a model', async () => {
  const html = await render()
  for (const text of [NO_KEY, 'Only providers that keep nothing', 'Nothing was spent yet.', 'type="password"'])
    expect(html).toContain(text)
  expect(html).toMatch(/<input[^>]*autoComplete="new-password"/i)
  expect(buttons(html)).toEqual(['Save the key'])
  expect(html).not.toContain(PICK)
  expect(modelsFor).not.toHaveBeenCalled()
})

test('with a key there is its end, who set it and the day, and the models to pick from', async () => {
  await store()
  const html = await render()
  expect(html).toContain('A key ending in Budi was set by Budi Contoh on Dec 31, 2026.')
  expect(html).toContain(PICK)
  expect(buttons(html)).toEqual(['Replace the key', 'Remove the key', 'Save the model'])
  for (const text of [NO_KEY, LOADING]) expect(html).not.toContain(text)
  expect(modelsFor).toHaveBeenCalledWith(KEY)
})

test('the key and what was spent are there before OpenRouter answers', async () => {
  await store()
  const { promise, resolve } = Promise.withResolvers<Model[] | null>()
  vi.mocked(modelsFor).mockReturnValue(promise)
  const parts = (await renderToReadableStream(await page())).pipeThrough(new TextDecoderStream()).getReader()
  let first = ''
  while (!first.includes('Nothing was spent yet.')) {
    const { done, value } = await parts.read()
    expect(done).toBe(false)
    first += value
  }
  expect(buttons(first)).toEqual(['Replace the key', 'Remove the key'])
  expect(first).toMatch(new RegExp(`<div role="status"><p[^>]*>${LOADING}</p></div>`))

  resolve([jambu])
  let rest = ''
  for (let part = await parts.read(); !part.done; part = await parts.read()) rest += part.value
  expect(buttons(rest)).toEqual(['Save the model'])
  expect(rest).not.toContain(LOADING)
})

test('a question can be asked once there is a key and a model', async () => {
  await store()
  expect(await render()).not.toContain('<textarea')
  await db.updateTable('assistant_settings').set({ model: jambu.id }).execute()
  const html = await render()
  expect(html).toMatch(/<textarea[^>]* name="question"/)
  expect(html).not.toContain('name="conversation"')
  expect(buttons(html)).toEqual(['Ask', 'Replace the key', 'Remove the key', 'Save the model'])
  expect(html).toContain('No conversations yet.')
})

const FILE = 'type="file"'
const FILE_NOTICE = 'The file you pick is sent to the model for this one question only. The assistant does not keep it.'

test('a file can be picked for the question, and what happens to it stands beside the field and above the form', async () => {
  await store(jambu.id)
  const html = await render()
  const field = html.match(/<input[^>]*type="file"[^>]*>/)![0]
  expect(field).toContain('name="file"')
  expect(field).toContain('accept="application/pdf,image/jpeg,image/png,image/webp"')
  // Right below the field.
  expect(html.split(field)[1]).toMatch(new RegExp(`^<p[^>]*>${FILE_NOTICE}</p>`))
  expect(html).toContain('File (optional)')
  expect(html).not.toContain('name="kept"')
  expect(html).toContain(
    'the numbers and notes of documents are never sent, unless they stand in a file you pick. A file you pick for a question leaves with that question. Everything else stays here.'
  )
})

test('a kept file that the user may see stands in place of the field, and any other one shows nothing', async () => {
  const id = '0b8f7c1e-1111-4111-8111-111111111111'
  vi.mocked(fileInfo).mockImplementation(async (asked) =>
    asked === id ? { name: 'nota <b>.pdf', type: 'application/pdf' } : null
  )
  // Without a form there is no place for it.
  expect(await render({ file: id })).not.toContain('nota')
  await store(jambu.id)
  const html = await render({ file: id })
  expect(html).toContain(`<input type="hidden" name="kept" value="${id}"/>`)
  expect(html).toMatch(/File: nota &lt;b&gt;.pdf <a [^>]*href="\/assistant"[^>]*>Without this file<\/a>/)
  expect(html).toContain(FILE_NOTICE)
  expect(html).not.toContain(FILE)

  for (const file of ['x', [id, id]]) {
    const plain = await render({ file })
    expect(plain).toContain(FILE)
    expect(plain).not.toContain('name="kept"')
  }
})

test('the conversations of the user are listed, newest first, also without a key', async () => {
  const said = [{ role: 'user', content: 'x' } as const]
  const before = await append(null, 'Dua', said, 0)
  const after = await append(null, 'Satu <b>?', said, 0)
  await signInAs(await addUser(household))
  await append(null, 'Milik orang lain', said, 0)
  await signInAs(budi)
  for (const [id, at] of [
    [before, '2026-12-30T16:59:00Z'],
    [after, '2026-12-30T17:00:00Z'],
  ])
    await db
      .updateTable('assistant_conversations')
      .set({ created_at: new Date(at!) })
      .where('id', '=', id)
      .execute()
  const html = await render()
  expect(
    [...html.matchAll(/href="\/assistant\/([^"]+)">([^<]*)<\/a> · ([^<]*)/g)].map(([, ...found]) => found)
  ).toEqual([
    // The day after, where the household is.
    [after, 'Satu &lt;b&gt;?', 'Dec 31, 2026'],
    [before, 'Dua', 'Dec 30, 2026'],
  ])
  expect(buttons(html)).toEqual(['Delete', 'Delete', 'Save the key'])
  expect(html).toContain('aria-label="Delete: Dua"')
  expect(html).not.toContain('<textarea')
  expect(html).not.toContain('Milik orang lain')

  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  expect((await render()).match(/>A conversation that cannot be opened</g)).toHaveLength(2)
})

test('the stored model is picked, or is said to be gone', async () => {
  await store(jambu.id)
  const html = await render()
  expect(html).toContain('<input type="hidden" name="model" value="contoh/jambu"/>')
  for (const text of [PICK, 'no longer offered']) expect(html).not.toContain(text)

  vi.mocked(modelsFor).mockResolvedValue([])
  const later = await render()
  expect(later).toContain('The model contoh/jambu is no longer offered by a provider that keeps nothing.')
  expect(later).toContain('<input type="hidden" name="model" value=""/>')
})

test('without the list the stored model is named, and none can be picked', async () => {
  await store(jambu.id)
  vi.mocked(modelsFor).mockResolvedValue(null)
  const html = await render()
  for (const text of [LIST_FAILED, jambu.id]) expect(html).toContain(text)
  expect(buttons(html)).toEqual(['Ask', 'Replace the key', 'Remove the key'])
})

test('a key that cannot be opened is entered again or removed, and no model is shown', async () => {
  await store(jambu.id)
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  const html = await render()
  expect(html).toContain(UNREADABLE)
  expect(buttons(html)).toEqual(['Save the key', 'Remove the key'])
  expect(html).not.toContain(jambu.id)
  expect(modelsFor).not.toHaveBeenCalled()
})

test('what was spent is added up by user and month, where the household is', async () => {
  const elsewhere = await addHousehold()
  const ari = await addUser(elsewhere, { display_name: 'Ari Contoh' })
  const cici = await addUser(household, { display_name: 'Cici Contoh' })
  const spend = (user_id: string, at: string, cost: string, household_id = household) =>
    db
      .insertInto('assistant_usage')
      .values({ household_id, user_id, at: new Date(at), cost, model: jambu.id })
      .execute()
  await spend(budi, '2026-11-30T16:59:59Z', '1.25')
  // December in Jakarta.
  await spend(budi, '2026-11-30T23:30:00Z', '0.004')
  await spend(budi, '2026-12-10T00:00:00Z', '1000.004')
  // Ari has moved away, and spends there now.
  await spend(ari, '2026-12-31T17:30:00Z', '3')
  await spend(ari, '2026-12-31T17:30:00Z', '77', elsewhere)
  // The first moment of the twelve months, and the last one before them, which is Cici's only one.
  await spend(budi, '2026-01-31T17:00:00Z', '2')
  await spend(cici, '2026-01-31T16:59:59Z', '55')

  const html = await render()
  const table = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row]) =>
    [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, cell]) => cell)
  )
  const none = (count: number) => Array.from({ length: count }, () => '')
  const months = ['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  expect(table).toEqual([
    ['', ...months.map((month) => `${month} 2026`), 'Jan 2027', 'Total'],
    ['Ari Contoh', ...none(11), '$3.00', '$3.00'],
    ['Budi Contoh', '$2.00', ...none(8), '$1.25', '$1,000.01', '', '$1,003.26'],
    ['Total', '$2.00', ...none(8), '$1.25', '$1,000.01', '$3.00', '$1,006.26'],
  ])
})

import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { seal } from '@/modules/access/secret-box'
import { addGrant, signInAs } from '@/modules/access/test-support'
import { append, type Message } from '@/modules/assistant/conversations'
import type { Proposal } from '@/modules/assistant/proposals'
import type { Read } from '@/modules/assistant/tools'
import { cancelEntry } from '@/modules/books/entries'
import { accountId, addPrivateCash, enter, openBooksOfKeeper } from '@/modules/books/test-support'
import { fileInfo } from '@/modules/files/files'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes, randomUUID } from 'node:crypto'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import ConversationPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/i18n/test-support'))
vi.mock('@/modules/files/files', () => ({ fileInfo: vi.fn() }))

const KEY = 'kunci contoh milik Budi'
const DENIED = 'You do not have access.'

let household: string
let keeper: string
let other: string
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, keeper, other, taxpayer } = await openBooksOfKeeper())
})
afterEach(() => {
  vi.unstubAllEnvs()
})

const store = (model: string | null, key_sealed = seal(Buffer.from(KEY))) =>
  db
    .insertInto('assistant_settings')
    .values({ household_id: household, key_sealed, key_end: 'Budi', key_set_by: keeper, key_set_at: new Date(), model })
    .execute()
const start = async (messages: Message[], title = 'Berapa kasnya?') => (await append(null, title, messages, 0))!
const answered = (content: string, read: Read[] = []): Message[] => [
  { role: 'user', content: 'Berapa\nkasnya?' },
  { role: 'assistant', content, read },
]

async function render(conversation: string, address?: Record<string, string | string[]>) {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {await ConversationPage({
        params: Promise.resolve({ conversation }),
        searchParams: address && Promise.resolve(address),
      })}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  expect(html).not.toContain(KEY)
  return html.replaceAll('<!-- -->', '')
}
const texts = (html: string) => [...html.matchAll(/<p data-slot="text"[^>]*>([^<]*)<\/p>/g)].map(([, text]) => text)

test('a conversation shows what was said as it was written, and takes the next question', async () => {
  await store('contoh/jambu')
  const id = await start(answered('<b>x</b> [y](https://contoh.example)\n![z](https://contoh.example/z.png)'))
  const html = await render(id)
  expect(html).toMatch(/<h1[^>]*>Berapa kasnya\?<\/h1>/)
  expect([...html.matchAll(/<h2><strong[^>]*>([^<]*)</g)].map(([, name]) => name)).toEqual(['You', 'Assistant'])
  expect(texts(html)).toEqual([
    'Berapa\nkasnya?',
    '&lt;b&gt;x&lt;/b&gt; [y](https://contoh.example)\n![z](https://contoh.example/z.png)',
  ])
  expect(html).toContain('whitespace-pre-wrap')
  for (const none of ['<b>', '<img', 'href="https', 'Read:']) expect(html).not.toContain(none)
  expect(html).toContain(`<input type="hidden" name="conversation" value="${id}"/>`)
  expect(html).toMatch(/<textarea[^>]* name="question"/)
})

test('under an answer stands what was read for it, with the names of now', async () => {
  const from = '2026-01-01'
  const to = '2026-03-31'
  const dates = { asOf: '2026-12-30', from, to }
  const account = await accountId(taxpayer, '1000')
  const id = await start(
    answered('Ya.', [
      { tool: 'list_taxpayers', input: {} },
      { tool: 'list_accounts', input: { taxpayer } },
      { tool: 'journal', input: { taxpayer } },
      { tool: 'journal', input: { taxpayer, from, page: 2 } },
      { tool: 'entry', input: { taxpayer, entry: randomUUID() } },
      { tool: 'ledger', input: { taxpayer, account, to } },
      { tool: 'report', input: { taxpayer, report: 'balance-sheet', ...dates } },
      { tool: 'report', input: { taxpayer, report: 'cash-flow', ...dates } },
      { tool: 'asset_list', input: { taxpayer, year: '2025' } },
      { tool: 'list_documents', input: {} },
    ])
  )
  await db.updateTable('taxpayers').set({ name: 'Toko Baru' }).where('id', '=', taxpayer).execute()
  await db.updateTable('books_accounts').set({ name: 'Kas' }).where('id', '=', account).execute()
  expect(texts(await render(id))[2]).toBe(
    'Read: ' +
      [
        'the list of taxpayers',
        'the accounts of Toko Baru',
        'the journal of Toko Baru, all time',
        'the journal of Toko Baru, from 2026-01-01',
        'one journal entry of Toko Baru',
        'the ledger of 1000 Kas of Toko Baru, until 2026-03-31',
        'Balance sheet of Toko Baru, 2026-12-30',
        'Cash flow of Toko Baru, 2026-01-01 – 2026-03-31',
        'the list of assets of Toko Baru, 2025',
        'the list of documents',
      ].join('; ')
  )
})

test('under an answer stands each proposal, with a link to its form', async () => {
  const entry = { form: 'entry' as const, taxpayer, lines: [], empty: false }
  const paper = { form: 'document' as const, number: 'X 123', issuedOn: '', expiresOn: '', notes: '', old: false }
  const proposals: Proposal[] = [
    { ...entry, date: '2026-03-01', description: '<b>Asuransi</b> {date}' },
    { ...entry, date: '', description: '', empty: true },
    { ...paper, taxpayer, kind: 'passport', name: 'Paspor Budi', empty: false },
    { ...paper, household, kind: 'diploma', name: '', empty: false },
  ]
  const [question] = answered('Ya.')
  const id = await start([...answered('Dulu.'), question, { role: 'assistant', content: 'Ya.', read: [], proposals }])
  const html = await render(id)
  // The title and the note stand each in a place of its own, and a long word does not widen the page.
  const lines = [
    ...html.matchAll(
      /<p data-slot="text" class="[^"]*break-words[^"]*">((?:<span class="block">[^<]*<\/span>)+)<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a><\/p>/g
    ),
  ]
  const parts = (spans: string) => [...spans.matchAll(/>([^<]+)</g)].map(([, text]) => text).join(' | ')
  expect(lines.map(([, spans, href, link]) => [parts(spans), href.replaceAll('&amp;', '&'), link])).toEqual([
    [
      'Journal entry of 2026-03-01: &lt;b&gt;Asuransi&lt;/b&gt; {date}',
      `/books/${taxpayer}/entries/new?proposal=${id}.3.0`,
      'Check and save',
    ],
    [
      'Journal entry: without a description | Some fields were left empty.',
      `/books/${taxpayer}/entries/new?proposal=${id}.3.1`,
      'Check and save',
    ],
    ['Document: Paspor Budi', `/documents/new?taxpayer=${taxpayer}&proposal=${id}.3.2`, 'Check and save'],
    ['Document: Diploma', `/documents/new?household=${household}&proposal=${id}.3.3`, 'Check and save'],
  ])
  expect(html).not.toContain('X 123')
})

test('a question with a file names it, and only that question', async () => {
  await store('contoh/jambu')
  const [question, answer] = answered('Ya.')
  const id = await start([{ ...question, file: 'nota <b>.pdf' } as Message, answer, question, answer])
  expect(texts(await render(id)).slice(0, 5)).toEqual([
    'Berapa\nkasnya?',
    'With the file: nota &lt;b&gt;.pdf',
    'Ya.',
    'Berapa\nkasnya?',
    'Ya.',
  ])
})

test('a kept file goes with the next question of a conversation when the user may see it', async () => {
  await store('contoh/jambu')
  const id = await start(answered('Ya.'))
  vi.mocked(fileInfo).mockResolvedValueOnce({ name: 'nota.pdf', type: 'application/pdf' })
  const html = await render(id, { file: 'x' })
  expect(fileInfo).toHaveBeenLastCalledWith('x')
  expect(html).toContain('<input type="hidden" name="kept" value="x"/>')
  expect(html).toMatch(new RegExp(`File: nota.pdf <a [^>]*href="/assistant/${id}"[^>]*>Without this file</a>`))
  expect(html).not.toContain('type="file"')

  vi.mocked(fileInfo).mockResolvedValueOnce(null)
  const plain = await render(id, { file: 'x' })
  expect(plain).toContain('type="file"')
  expect(plain).not.toContain('name="kept"')
})

test('a proposal that looks booked already says so with a link to that entry', async () => {
  const [cash, bank, cost] = await Promise.all(['1000', '1100', '5000'].map((code) => accountId(taxpayer, code)))
  const theirs = await addPrivateCash(taxpayer, other)
  const line = { debit: '', credit: '', memo: '' }
  const paid = { ...line, account: cash, credit: '5.00' }
  const base = {
    form: 'entry' as const,
    taxpayer,
    date: '2026-03-01',
    description: 'Kopi',
    lines: [paid],
    empty: false,
  }
  const proposals: Proposal[] = [
    { ...base, lines: [{ ...line, account: cost, debit: '5.00' }, paid] },
    // An account that was left out, and a cash line without an amount or on an account of somebody else, do not count.
    { ...base, lines: [paid, { ...line, account: '' }, { ...line, account: bank }, { ...paid, account: theirs }] },
    // A move between two of them, another day, no day, another amount and no cash at all are not looked up or not found.
    { ...base, lines: [paid, { ...line, account: bank, debit: '5.00' }] },
    { ...base, date: '2026-03-02' },
    { ...base, date: '' },
    { ...base, lines: [{ ...paid, credit: '5.01' }] },
    { ...base, lines: [{ ...line, account: cost, debit: '5.00' }] },
  ]
  const [question] = answered('')
  const id = await start([question, { role: 'assistant', content: 'Ya.', read: [], proposals }])
  const booked = async () =>
    [...(await render(id)).matchAll(/entries\/(?:new\?proposal=[^"]*\.(\d+)|([0-9a-f-]{36}))"[^>]*>([^<]*)</g)].map(
      ([, index, entry, text]) => index ?? [entry, text]
    )
  const none = ['0', '1', '2', '3', '4', '5', '6']
  expect(await booked()).toEqual(none)
  const entry = await enter(taxpayer, '2026-03-01', [['5000', 5], ['1000', -5]]) // prettier-ignore
  await db.updateTable('books_entries').set({ number: 1234 }).where('id', '=', entry).execute()
  const link = [entry, 'Looks booked already: entry 1234']
  expect(await booked()).toEqual(['0', link, '1', link, ...none.slice(2)])
  await cancelEntry(taxpayer, entry, 1)
  expect(await booked()).toEqual(none)
})

test('what the user can no longer see is not named, and the answer stays', async () => {
  const give = (account: string | null) =>
    addGrant(
      {
        to_user_id: other,
        given_by: keeper,
        taxpayer_id: taxpayer,
        ...(account && { record_kind: 'books.account', record_id: account }),
      },
      account ? ['books.account.view'] : ['books.report.view']
    )
  const account = await accountId(taxpayer, '1000')
  const grants = [await give(account), await give(null)]
  await signInAs(other)
  const id = await start(
    answered('Ada 100.', [
      { tool: 'ledger', input: { taxpayer, account } },
      { tool: 'list_accounts', input: { taxpayer } },
    ])
  )
  const read = async () => texts(await render(id)).slice(1, 3)
  const takeBack = (grant: string) =>
    db.updateTable('access_grants').set({ taken_back_at: new Date() }).where('id', '=', grant).execute()
  const gone = 'a record you can no longer see'
  expect((await read())[1]).toMatch(
    /^Read: the ledger of 1000 .* of Toko Contoh, all time; the accounts of Toko Contoh$/
  )
  await takeBack(grants[0])
  expect(await read()).toEqual(['Ada 100.', `Read: ${gone}; the accounts of Toko Contoh`])
  await takeBack(grants[1])
  expect(await read()).toEqual(['Ada 100.', `Read: ${gone}; ${gone}`])
})

test('a conversation of somebody else and one that is not there are denied', async () => {
  const id = await start(answered('Rahasia'))
  await signInAs(other)
  for (const wrong of [id, randomUUID(), 'x']) {
    const html = await render(wrong)
    expect(html).toContain(DENIED)
    expect(html).not.toMatch(/Rahasia|kasnya|<textarea|<button/)
  }
})

test('without a key, a key that opens or a model it says so, and the conversation can be read and deleted', async () => {
  const id = await start(answered('Ya.'))
  const last = async () => {
    const html = await render(id)
    expect(html).not.toContain('<textarea')
    expect(html).toContain('Delete')
    expect(texts(html).slice(0, 2)).toEqual(['Berapa\nkasnya?', 'Ya.'])
    return texts(html)[2]
  }
  expect(await last()).toMatch(/^This household has no assistant yet\./)
  await store(null)
  expect(await last()).toBe('Pick a model to use the assistant.')
  await db
    .updateTable('assistant_settings')
    .set({ key_sealed: Buffer.alloc(40) })
    .execute()
  expect(await last()).toMatch(/^The stored key can no longer be read\./)
})

test('a conversation sealed with another SECRET_KEY can only be deleted', async () => {
  const id = await start(answered('Ya.'))
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  await store('contoh/jambu')
  const html = await render(id)
  expect(html).toMatch(/<h1[^>]*>A conversation that cannot be opened<\/h1>/)
  expect(texts(html)).toEqual([expect.stringMatching(/^This conversation can no longer be opened/)])
  expect(html).toContain('Delete')
  expect(html).not.toContain('<textarea')
})

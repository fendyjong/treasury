import { Notices } from '@/app/(app)/@notices/notices'
import { db } from '@/db/client'
import { loadMessages } from '@/i18n/messages'
import { addTaxpayerOf, newBrowser, signInAs } from '@/modules/access/test-support'
import { append, type Message } from '@/modules/assistant/conversations'
import type { Proposal } from '@/modules/assistant/proposals'
import { putFileRow, setUpAssistant } from '@/modules/assistant/test-support'
import { booksToEnter } from '@/modules/books/ledger'
import type { Side } from '@/modules/documents/documents'
import { dayFromNow, open, putDocument, twoHouseholds } from '@/modules/documents/test-support'
import { NextIntlClientProvider } from 'next-intl'
import { randomBytes, randomUUID } from 'node:crypto'
import type { ReactNode } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import DocumentPage from './[document]/page'
import NewDocumentPage from './new/page'
import DocumentsPage from './page'

vi.mock('next/headers', () => import('@/modules/access/test-support'))
vi.mock('next/navigation', () => import('@/modules/access/test-support'))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next-intl/server', () => import('@/modules/books/test-support'))

const DENIED = 'You do not have access.'
const NO_RECORD = 'first add yourself as a taxpayer'

let household: string
let elsewhere: string
let users: Awaited<ReturnType<typeof twoHouseholds>>['users']
let taxpayer: string

beforeEach(async () => {
  vi.stubEnv('SECRET_KEY', randomBytes(32).toString('hex'))
  ;({ household, elsewhere, users, taxpayer } = await twoHouseholds())
  await signInAs(users.keeper)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

/** The page as text: some of its components are async, which `renderToStaticMarkup` cannot wait for. */
async function render(content: ReactNode) {
  const { prelude } = await prerenderToNodeStream(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={await loadMessages('en')}>
      {content}
    </NextIntlClientProvider>
  )
  let html = ''
  for await (const chunk of prelude) html += chunk
  return html.replaceAll('<!-- -->', '')
}
const list = async () => render(await DocumentsPage())
const page = async (document: string) => render(await DocumentPage({ params: Promise.resolve({ document }) }))
const adding = async (address: Record<string, string>) =>
  render(await NewDocumentPage({ searchParams: Promise.resolve(address) }))
/** The headings, in their order. */
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map(([, text]) => text)
const ofPerson = (): Side => ({ taxpayer })
const ofHousehold = (): Side => ({ household })

test('the list has the household first, then the taxpayers, those the user keeps before the others', async () => {
  await db.updateTable('users').set({ role: 'manager' }).where('id', '=', users.keeper).execute()
  const theirs = await addTaxpayerOf(users.member, household, 'Ari Contoh')
  const hidden = await addTaxpayerOf(users.member, household, 'Rahasia Contoh')
  await putDocument({ taxpayer: hidden }, users.member, { name: 'Tersembunyi' })
  const shown = await putDocument({ taxpayer: theirs }, users.member, { name: 'Terbuka' })
  await putDocument({ taxpayer: theirs }, users.member, { name: 'Tertutup' })
  await open({ taxpayer: theirs }, shown, users.member, users.keeper, ['documents.personal.view'])
  const passport = { number: 'X 123', issued_on: '2020-01-02', expires_on: '2999-01-02' }
  const own = await putDocument(ofPerson(), users.keeper, passport)

  const html = await list()
  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Ari Contoh'])
  expect(html).toContain(`href="/documents/${own}">Passport</a>`)
  for (const text of ['X 123', '2020-01-02', '2999-01-02', 'No documents yet.']) expect(html).toContain(text)
  expect(html).toContain(`href="/documents/${shown}">Passport · Terbuka</a>`)
  for (const text of ['Tertutup', 'Tersembunyi', 'Rahasia', NO_RECORD]) expect(html).not.toContain(text)
  // Only where the user may add.
  expect(html.match(/href="\/documents\/new[^"]*"/g)).toEqual([
    `href="/documents/new?household=${household}"`,
    `href="/documents/new?taxpayer=${taxpayer}"`,
  ])
})

test('what another household opened stands apart, with its name', async () => {
  const theirs: Side = { household: elsewhere }
  const shown = await putDocument(theirs, users.stranger, { kind: 'household_register' })
  await putDocument(theirs, users.stranger, { name: 'Tertutup' })
  expect(await list()).not.toContain('Given to you')
  await open(theirs, shown, users.stranger, users.keeper, ['documents.household.view'])
  const html = await list()
  expect(headings(html)).toEqual(['Documents of the household', 'Budi Contoh', 'Given to you'])
  expect(html).toMatch(/<h3[^>]*>Rumah Jauh<\/h3>/)
  expect(html).toContain(`href="/documents/${shown}">Household register</a>`)
  expect(html).not.toContain('Tertutup')
  expect(html).not.toContain(`household=${elsewhere}`)
  // The page of the books reads the same grants and leaves this one out.
  expect((await booksToEnter()).map(({ id }) => id)).toEqual([taxpayer])
})

test('a document given to somebody who then moved into its household is listed once', async () => {
  const id = await putDocument(ofHousehold(), users.keeper)
  await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
  await db.updateTable('users').set({ household_id: household }).where('id', '=', users.stranger).execute()
  await signInAs(users.stranger)
  const html = await list()
  expect(html.split(`href="/documents/${id}"`)).toHaveLength(2)
  expect(html).not.toContain('Given to you')
})

test('a user without a record of their own reads where to add it', async () => {
  await signInAs(users.member)
  // One they keep for somebody else does not count.
  await addTaxpayerOf(users.member, household, 'Ari Contoh')
  const html = await list()
  expect(html).toContain(NO_RECORD)
  expect(html).toContain('href="/households"')
})

test('marks what runs out soon, what has run out and what is old', async () => {
  const [soon, over] = [dayFromNow(60), dayFromNow(-1)]
  const ids = [
    await putDocument(ofPerson(), users.keeper, { expires_on: soon }),
    await putDocument(ofPerson(), users.keeper, { expires_on: over }),
    await putDocument(ofPerson(), users.keeper, { expires_on: over, is_old: true }),
    await putDocument(ofPerson(), users.keeper, { expires_on: dayFromNow(61) }),
  ]
  const html = await list()
  expect(html.match(/Runs out on [\d-]+/g)).toEqual([`Runs out on ${soon}`])
  expect(html.match(/Ran out on [\d-]+/g)).toEqual([`Ran out on ${over}`])
  expect(html.match(/>Old</g)).toHaveLength(1)
  const marks = ['Runs out on', 'Ran out on', '>Old<']
  const pages = await Promise.all(ids.map(page))
  expect(pages.map((html) => marks.filter((mark) => html.includes(mark)))).toEqual([
    ['Runs out on'],
    ['Ran out on'],
    ['>Old<'],
    [],
  ])
})

test('the page to add one is there for whoever may add, and for nobody else', async () => {
  const html = await adding({ taxpayer })
  expect(html).toContain('Add a document: Budi Contoh')
  expect(html).toContain(`name="taxpayer" value="${taxpayer}"`)
  expect(html.match(/<option/g)).toHaveLength(11)
  expect(await adding({ household })).toContain('Add a document: Rumah Contoh')
  const refused: Record<string, string>[] = [
    {},
    { taxpayer: 'x' },
    { household: elsewhere },
    { taxpayer: randomUUID() },
  ]
  for (const address of refused) expect(await adding(address)).toContain(DENIED)
  await open(ofPerson(), null, users.keeper, users.member, ['documents.personal.create', 'documents.personal.view'])
  await signInAs(users.member)
  expect(await adding({ taxpayer })).toContain(DENIED)
  expect(await list()).not.toContain('new?taxpayer=')
})

test('the page of a document shows what is known, and offers what the user may do', async () => {
  const known = { number: 'X 123', issued_on: '2020-01-02', notes: 'Di lemari' }
  const id = await putDocument(ofPerson(), users.keeper, known)
  const own = await page(id)
  for (const text of ['Passport: Budi Contoh', 'X 123', '2020-01-02', 'Di lemari', 'No files yet.', 'Give access'])
    expect(own).toContain(text)
  for (const control of ['type="file"', 'name="issuedOn"', 'Remove the document']) expect(own).toContain(control)
  expect(own).toContain('<option value="siti">Siti Contoh</option>')
  // The files are a form of their own, below the one of the document.
  expect(own.indexOf('type="file"')).toBeGreaterThan(own.indexOf('</form>'))

  await open(ofPerson(), id, users.keeper, users.stranger, ['documents.personal.view'])
  await signInAs(users.stranger)
  const seen = await page(id)
  expect(seen).toContain('X 123')
  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(seen).not.toContain(absent)
})

test('a file of a document links to a question about it once one can be asked', async () => {
  const id = await putDocument(ofPerson(), users.keeper)
  const file = await putFileRow('documents.personal', id, users.keeper)
  expect(await page(id)).not.toContain('/assistant')
  await setUpAssistant(household, users.keeper)
  expect(await page(id)).toContain(`href="/assistant?file=${file}"`)
})

test('an admin sees the documents of another member, with no form', async () => {
  const id = await putDocument(ofPerson(), users.keeper, { number: 'X 123' })
  await signInAs(users.admin)
  const all = await list()
  expect(headings(all)).toEqual(['Documents of the household', 'Budi Contoh'])
  expect(all).not.toContain('new?taxpayer=')
  const html = await page(id)
  expect(html).toContain('X 123')
  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(html).not.toContain(absent)
})

test('a member who only reads sees the documents of the household, with no form', async () => {
  await putDocument(ofPerson(), users.keeper, { name: 'Tersembunyi' })
  const id = await putDocument(ofHousehold(), users.keeper, { number: 'X 123' })
  await signInAs(users.reader)
  const all = await list()
  expect(all).toContain(`href="/documents/${id}"`)
  for (const absent of ['Tersembunyi', 'href="/documents/new']) expect(all).not.toContain(absent)
  expect(await adding({ household })).toContain(DENIED)
  const html = await page(id)
  expect(html).toContain('X 123')
  for (const absent of ['type="file"', '<form', '<button', 'Give access']) expect(html).not.toContain(absent)
})

test('an admin gives access to a document of the household, and those who only read are suggested', async () => {
  const id = await putDocument(ofHousehold(), users.keeper)
  await signInAs(users.member)
  const managed = await page(id)
  expect(managed).toContain('name="issuedOn"')
  expect(managed).not.toContain('Give access')
  await signInAs(users.admin)
  const html = await page(id)
  expect(html).toContain('<option value="tono">Tono Contoh</option>')
  expect(html).toContain('Passport: Rumah Contoh')
  expect(html).toContain('No access given yet.')
  expect(html).not.toContain('<option value="budi"')
  await open(ofHousehold(), id, users.keeper, users.stranger, ['documents.household.view'])
  expect(await page(id)).toContain('Joko Contoh')
})

test('what the user may not see, a malformed id and one that matches nothing are the same refusal', async () => {
  const id = await putDocument(ofPerson(), users.keeper)
  await signInAs(users.member)
  for (const document of [id, 'x', randomUUID()]) {
    const html = await page(document)
    expect(html).toContain(DENIED)
    expect(html).not.toContain('Budi')
  }
  newBrowser()
  for (const open of [list, () => page(id), () => adding({ household })])
    await expect(open()).rejects.toThrow('redirect to /sign-in')
})

test('the bar says how many run out, and stands after the others', async () => {
  const bars = async () => render(await Notices())
  expect(await bars()).not.toContain('/documents')
  await putDocument(ofPerson(), users.keeper, { expires_on: dayFromNow(30) })
  const html = await bars()
  expect(html).toContain('1 document is running out or out of date.')
  expect(html.match(/href="[^"]*"/g)).toEqual(['href="/households/people"', 'href="/documents"'])

  // Also when there is nothing else to tell.
  await db.updateTable('users').set({ password_hash: 'set' }).where('id', '=', users.member).execute()
  await db.updateTable('users').set({ successor_user_id: users.member }).where('id', '=', users.keeper).execute()
  expect((await bars()).match(/href="[^"]*"/g)).toEqual(['href="/documents"'])
})

const NOTICE = 'Filled in by the assistant.'
const FILE_NOTICE = 'The assistant did not keep the file. After saving, add it on the page that opens.'
/** The word of a proposal in a conversation of the signed-in user, for a question with the file or without one. */
async function proposedFor(side: Side, file?: string) {
  const days = { issuedOn: '2020-01-02', expiresOn: '2030-01-02' }
  const texts = { name: 'Paspor Budi', number: 'X 123', notes: 'Di lemari' }
  const proposal: Proposal = { form: 'document', ...side, kind: 'diploma', ...texts, ...days, old: true, empty: false }
  const question: Message = { role: 'user', content: 'Catat', ...(file && { file }) }
  const said: Message = { role: 'assistant', content: 'Ya.', read: [], proposals: [proposal] }
  return `${await append(null, 'Catat', [question, said], 0)}.1.0`
}

test('a proposal fills in the form of a new document, for its own side alone', async () => {
  const proposal = await proposedFor(ofPerson())
  const html = await adding({ taxpayer, proposal })
  const values = ['Paspor Budi', 'X 123', '2020-01-02', '2030-01-02'].map((value) => `value="${value}"`)
  for (const text of [NOTICE, ...values, '>Di lemari</textarea>', '<option value="diploma" selected=""'])
    expect(html).toContain(text)
  expect(html).toContain('aria-checked="true"')
  expect(html).not.toContain('name="document"')

  const empty = await adding({ taxpayer })
  expect(empty).not.toContain(NOTICE)
  expect(empty).not.toContain('aria-checked="true"')
  expect(await adding({ household, proposal })).toBe(await adding({ household }))
  const shared = await proposedFor(ofHousehold())
  expect(await adding({ household, proposal: shared })).toContain('value="Paspor Budi"')
  expect(await adding({ taxpayer, proposal: shared })).toBe(empty)
})

test('a proposal of a document from a file says where to add the file afterwards', async () => {
  expect(await adding({ taxpayer, proposal: await proposedFor(ofPerson()) })).not.toContain(FILE_NOTICE)
  const html = await adding({ taxpayer, proposal: await proposedFor(ofPerson(), 'paspor.png') })
  expect(html.indexOf(FILE_NOTICE)).toBeGreaterThan(html.indexOf(NOTICE))
  expect(html).toContain('value="Paspor Budi"')
})

test('whoever may only read the documents of the household is refused at a proposal of their own', async () => {
  await signInAs(users.reader)
  const html = await adding({ household, proposal: await proposedFor(ofHousehold()) })
  expect(html).toContain(DENIED)
  expect(html).not.toContain('Paspor Budi')
})

test('the form of a new document starts anew with each proposal', async () => {
  const pageAt = async (address: Record<string, string>) =>
    JSON.stringify(await NewDocumentPage({ searchParams: Promise.resolve(address) }))
  const proposal = await proposedFor(ofPerson())
  expect(await pageAt({ taxpayer, proposal })).toContain(`"key":"${proposal}"`)
  expect(await pageAt({ taxpayer })).toContain('"key":""')
})

test('an address fills no document in by itself, and nothing for somebody else', async () => {
  const proposal = await proposedFor(ofHousehold())
  const empty = await adding({ household })
  const typed = { name: 'Paspor Budi', number: 'X 123' }
  expect(await adding({ household, ...typed })).toBe(empty)
  for (const wrong of ['x', `${randomUUID()}.0.0`]) expect(await adding({ household, proposal: wrong })).toBe(empty)
  await signInAs(users.admin)
  expect(await adding({ household, proposal })).toBe(empty)
})
